// A typed WebSocket client for one live MCS game.
//
// Opens a single socket to `GET {wsBaseUrl}/ws/game/{id}` and exposes the
// server protocol (see `protocol.ts`) as typed callbacks, plus methods to send
// each client message. The session JWT is passed via the WebSocket subprotocol
// list (`mcs.v1` + `mcs.token.<jwt>`) so it never appears in the URL.
// On an unexpected close it reconnects with exponential backoff, replaying the
// catch-up cursor as `?since_ply=<last ply seen>` so the server resends the
// moves missed while the socket was down; a fresh {@link SnapshotMessage}
// arrives on reconnect.

import { wsBaseUrl } from '../config'
import type {
  Action,
  ClientMessage,
  ErrorMessage,
  RematchAcceptedMessage,
  RematchDeclinedMessage,
  RematchOfferedMessage,
  ReplayMessage,
  ServerMessage,
  SnapshotMessage,
  UpdateMessage,
} from './protocol'

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/**
 * A WebSocket constructor, injectable so tests can supply a mock. Defaults to
 * the platform `WebSocket`. Only the members this client uses are required.
 *
 * Receives both the URL and the subprotocol list so the factory can forward
 * them to the real `WebSocket(url, protocols)` constructor or capture them in
 * tests.
 */
export type WebSocketFactory = (url: string, protocols: string[]) => WebSocketLike

/** The minimal subset of the DOM `WebSocket` API that {@link GameSocket} uses. */
export interface WebSocketLike {
  readonly readyState: number
  send(data: string): void
  close(code?: number, reason?: string): void
  onopen: ((this: WebSocketLike, ev: unknown) => void) | null
  onclose: ((this: WebSocketLike, ev: { code: number; reason: string }) => void) | null
  onerror: ((this: WebSocketLike, ev: unknown) => void) | null
  onmessage: ((this: WebSocketLike, ev: { data: unknown }) => void) | null
}

/** The `WebSocket.OPEN` ready-state constant (1), independent of any instance. */
const WS_OPEN = 1

/** Tuning for the reconnect backoff. */
export interface ReconnectOptions {
  /** Delay before the first reconnect attempt, in ms. Default 500. */
  initialDelayMs?: number
  /** Cap on the backoff delay, in ms. Default 10000. */
  maxDelayMs?: number
  /** Multiplier applied to the delay after each failed attempt. Default 2. */
  factor?: number
  /** Max attempts before giving up; `Infinity` to retry forever. Default Infinity. */
  maxRetries?: number
}

/** Options for constructing a {@link GameSocket}. */
export interface GameSocketOptions {
  /** The game id to connect to (`/ws/game/{gameId}`). */
  gameId: string
  /**
   * The session JWT. Sent via the `Sec-WebSocket-Protocol` header as
   * `mcs.token.<jwt>` — never as a query parameter — so it does not appear
   * in server access logs.
   */
  token: string
  /**
   * Override the WebSocket base URL (e.g. `ws://localhost:8080`). Defaults to
   * the app's {@link wsBaseUrl} derived from the HTTP API base.
   */
  baseUrl?: string
  /** Inject a WebSocket constructor (for tests). Defaults to `globalThis.WebSocket`. */
  webSocketFactory?: WebSocketFactory
  /** Reconnect backoff tuning. */
  reconnect?: ReconnectOptions
}

// ---------------------------------------------------------------------------
// Event handler surface
// ---------------------------------------------------------------------------

/**
 * The typed callbacks a consumer may register. Every handler is optional; each
 * fires for its corresponding server frame (or socket lifecycle transition).
 */
export interface GameSocketHandlers {
  /** The underlying socket opened (initial connect or a reconnect). */
  onOpen?: () => void
  /**
   * The socket closed. `willReconnect` is true when {@link GameSocket} intends
   * to reconnect (an unexpected drop), false on a deliberate {@link GameSocket.close}
   * or after retries are exhausted.
   */
  onClose?: (event: { code: number; reason: string; willReconnect: boolean }) => void
  /** The opening (or lag-resync) snapshot for this connection. */
  onSnapshot?: (snapshot: SnapshotMessage) => void
  /** A live update produced by an applied action. */
  onUpdate?: (update: UpdateMessage) => void
  /** A `?since_ply` catch-up replay frame. */
  onReplay?: (replay: ReplayMessage) => void
  /** A recoverable server-side error, or a malformed/unknown frame locally. */
  onError?: (error: ErrorMessage) => void
  /** The opponent offered a rematch. */
  onRematchOffered?: (event: RematchOfferedMessage) => void
  /** A rematch was accepted; `event.game_id` is the new game. */
  onRematchAccepted?: (event: RematchAcceptedMessage) => void
  /** The pending rematch offer was declined. */
  onRematchDeclined?: (event: RematchDeclinedMessage) => void
}

// ---------------------------------------------------------------------------
// GameSocket
// ---------------------------------------------------------------------------

const DEFAULT_RECONNECT: Required<ReconnectOptions> = {
  initialDelayMs: 500,
  maxDelayMs: 10_000,
  factor: 2,
  maxRetries: Number.POSITIVE_INFINITY,
}

/**
 * A typed, reconnecting client for one live game socket.
 *
 * Construct it, register handlers (constructor arg or {@link GameSocket.on}),
 * then {@link GameSocket.connect}. Track is automatic: every {@link SnapshotMessage},
 * {@link UpdateMessage}, and {@link ReplayMessage} advances the last-seen ply, so a
 * reconnect resyncs with the right `?since_ply`. Call {@link GameSocket.close} to
 * tear down cleanly (no further reconnect).
 */
export class GameSocket {
  private readonly gameId: string
  private readonly token: string
  private readonly baseUrl: string
  private readonly factory: WebSocketFactory
  private readonly reconnectOpts: Required<ReconnectOptions>
  private handlers: GameSocketHandlers

  private ws: WebSocketLike | null = null
  /**
   * The highest recorded half-move *index* this client has fully rendered, used
   * as the `?since_ply` resync cursor. `null` means nothing rendered yet (a
   * first connection). The server replays actions whose recorded ply is strictly
   * greater than this, so it is the last index seen, not the count.
   */
  private lastPly: number | null = null
  private retries = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  /** True once {@link close} is called; suppresses any further reconnect. */
  private closed = false

  constructor(options: GameSocketOptions, handlers: GameSocketHandlers = {}) {
    this.gameId = options.gameId
    this.token = options.token
    this.baseUrl = options.baseUrl ?? wsBaseUrl
    this.factory =
      options.webSocketFactory ??
      ((url: string, protocols: string[]) =>
        new WebSocket(url, protocols) as unknown as WebSocketLike)
    this.reconnectOpts = { ...DEFAULT_RECONNECT, ...options.reconnect }
    this.handlers = handlers
  }

  /**
   * The last recorded half-move index this client has seen (the `?since_ply`
   * cursor), or `null` if nothing has been rendered yet.
   */
  get lastSeenPly(): number | null {
    return this.lastPly
  }

  /** Replaces or extends the registered handlers (shallow-merged). */
  on(handlers: GameSocketHandlers): void {
    this.handlers = { ...this.handlers, ...handlers }
  }

  /** True when the underlying socket is open and ready to send. */
  get isOpen(): boolean {
    return this.ws !== null && this.ws.readyState === WS_OPEN
  }

  /** Opens the socket. Safe to call once; reconnection is handled internally. */
  connect(): void {
    this.closed = false
    this.open()
  }

  // -------------------------------------------------------------------------
  // Sending client messages
  // -------------------------------------------------------------------------

  /** Submit a variant-defined action (move, resign, draw offer/answer, ...). */
  submit(action: Action): void {
    this.send({ type: 'submit', action })
  }

  /** Send a free-text chat line. */
  chat(text: string): void {
    this.send({ type: 'chat', text })
  }

  /** Offer the opponent a rematch of the just-finished game. */
  rematchOffer(): void {
    this.send({ type: 'rematch_offer' })
  }

  /** Accept the opponent's pending rematch offer. */
  rematchAccept(): void {
    this.send({ type: 'rematch_accept' })
  }

  /** Decline the pending rematch offer. */
  rematchDecline(): void {
    this.send({ type: 'rematch_decline' })
  }

  /** Serialize and send a {@link ClientMessage}. No-op if the socket is closed. */
  send(message: ClientMessage): void {
    if (this.ws === null || this.ws.readyState !== WS_OPEN) return
    this.ws.send(JSON.stringify(message))
  }

  /**
   * Closes the socket and cancels any pending reconnect. After `close()` the
   * instance will not reconnect; create a new one to reopen.
   */
  close(code?: number, reason?: string): void {
    this.closed = true
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.ws !== null) {
      const ws = this.ws
      // Detach handlers first so the deliberate close does not trigger reconnect.
      this.detach(ws)
      this.ws = null
      ws.close(code, reason)
    }
  }

  // -------------------------------------------------------------------------
  // Connection lifecycle
  // -------------------------------------------------------------------------

  /**
   * Builds the connect URL. The token is NOT included here; it travels via the
   * subprotocol list. Only `?since_ply=N` is added when reconnecting.
   */
  private url(): string {
    const base = this.baseUrl.replace(/\/$/, '')
    const path = `${base}/ws/game/${encodeURIComponent(this.gameId)}`
    if (this.lastPly !== null) {
      return `${path}?since_ply=${this.lastPly}`
    }
    return path
  }

  /**
   * The WebSocket subprotocol list for the handshake.
   *
   * The server expects `["mcs.v1", "mcs.token.<jwt>"]` in decreasing
   * preference order and echoes back only `mcs.v1` (never the token).
   */
  private protocols(): string[] {
    return ['mcs.v1', `mcs.token.${this.token}`]
  }

  private open(): void {
    const ws = this.factory(this.url(), this.protocols())
    this.ws = ws

    ws.onopen = () => {
      this.retries = 0
      this.handlers.onOpen?.()
    }
    ws.onmessage = (ev) => {
      this.handleFrame(ev.data)
    }
    ws.onerror = () => {
      // Errors are surfaced via the subsequent `onclose`; nothing to do here.
    }
    ws.onclose = (ev) => {
      this.detach(ws)
      this.ws = null
      const willReconnect = !this.closed && this.retries < this.reconnectOpts.maxRetries
      this.handlers.onClose?.({ code: ev.code, reason: ev.reason, willReconnect })
      if (willReconnect) {
        this.scheduleReconnect()
      }
    }
  }

  /** Detaches every handler from `ws` so a stale socket cannot call back in. */
  private detach(ws: WebSocketLike): void {
    ws.onopen = null
    ws.onmessage = null
    ws.onerror = null
    ws.onclose = null
  }

  private scheduleReconnect(): void {
    const { initialDelayMs, maxDelayMs, factor } = this.reconnectOpts
    const delay = Math.min(initialDelayMs * factor ** this.retries, maxDelayMs)
    this.retries += 1
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (!this.closed) this.open()
    }, delay)
  }

  // -------------------------------------------------------------------------
  // Inbound frames
  // -------------------------------------------------------------------------

  private handleFrame(data: unknown): void {
    if (typeof data !== 'string') {
      this.emitLocalError('received a non-text frame')
      return
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(data)
    } catch (err) {
      this.emitLocalError(`failed to parse frame: ${String(err)}`)
      return
    }

    if (typeof parsed !== 'object' || parsed === null || !('type' in parsed)) {
      this.emitLocalError('frame is missing a "type" discriminant')
      return
    }

    this.dispatch(parsed as ServerMessage)
  }

  private dispatch(message: ServerMessage): void {
    switch (message.type) {
      case 'snapshot':
        // `ply` is the count of recorded half-moves (the next index to record),
        // so the last index already rendered is `ply - 1` (or none at ply 0).
        this.trackPly(message.ply - 1)
        this.handlers.onSnapshot?.(message)
        break
      case 'update':
        // An Update is one newly recorded action; advance the cursor by one.
        this.bumpPly()
        this.handlers.onUpdate?.(message)
        break
      case 'replay':
        // A Replay frame carries the recorded index of the action it replays.
        this.trackPly(message.ply)
        this.handlers.onReplay?.(message)
        break
      case 'error':
        this.handlers.onError?.(message)
        break
      case 'rematch_offered':
        this.handlers.onRematchOffered?.(message)
        break
      case 'rematch_accepted':
        this.handlers.onRematchAccepted?.(message)
        break
      case 'rematch_declined':
        this.handlers.onRematchDeclined?.(message)
        break
      default:
        this.emitLocalError(
          `unknown server message type: ${String((message as { type: unknown }).type)}`,
        )
    }
  }

  /**
   * Records `ply` as the last seen recorded index when it advances the cursor.
   * A negative index (an empty snapshot at ply 0) leaves the cursor `null`, so a
   * reconnect with nothing yet rendered omits `since_ply` entirely.
   */
  private trackPly(ply: number): void {
    if (ply < 0) return
    if (this.lastPly === null || ply > this.lastPly) {
      this.lastPly = ply
    }
  }

  /**
   * Advances the cursor by one for a live Update.
   *
   * Each Update is one newly recorded action whose index is the previous count.
   * If a snapshot was already applied the cursor holds the prior last index, so
   * +1 lands on the new one; with no snapshot yet (`null`) the first Update is
   * recorded index 0.
   */
  private bumpPly(): void {
    this.lastPly = this.lastPly === null ? 0 : this.lastPly + 1
  }

  private emitLocalError(message: string): void {
    this.handlers.onError?.({ type: 'error', message })
  }
}
