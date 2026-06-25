import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GameSocket, type WebSocketLike } from './GameSocket'
import type {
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
// Mock WebSocket
// ---------------------------------------------------------------------------

const OPEN = 1
const CLOSED = 3

/** A controllable in-memory WebSocket double honouring {@link WebSocketLike}. */
class MockWebSocket implements WebSocketLike {
  static instances: MockWebSocket[] = []

  readonly url: string
  readonly protocols: string[]
  readyState = 0
  readonly sent: string[] = []

  onopen: ((this: WebSocketLike, ev: unknown) => void) | null = null
  onclose: ((this: WebSocketLike, ev: { code: number; reason: string }) => void) | null = null
  onerror: ((this: WebSocketLike, ev: unknown) => void) | null = null
  onmessage: ((this: WebSocketLike, ev: { data: unknown }) => void) | null = null

  constructor(url: string, protocols: string[] = []) {
    this.url = url
    this.protocols = protocols
    MockWebSocket.instances.push(this)
  }

  send(data: string): void {
    this.sent.push(data)
  }

  close(): void {
    this.readyState = CLOSED
  }

  // --- test driving helpers ---

  open(): void {
    this.readyState = OPEN
    this.onopen?.call(this, {})
  }

  /** Delivers a raw frame as the server would (a string by default). */
  deliver(data: unknown): void {
    this.onmessage?.call(this, { data })
  }

  /** Delivers a typed {@link ServerMessage} as a JSON text frame. */
  deliverMessage(message: ServerMessage): void {
    this.deliver(JSON.stringify(message))
  }

  /** Simulates a remote/unexpected close. */
  drop(code = 1006, reason = ''): void {
    this.readyState = CLOSED
    this.onclose?.call(this, { code, reason })
  }

  get lastSent(): ClientMessage {
    return JSON.parse(this.sent[this.sent.length - 1]) as ClientMessage
  }
}

const factory = (url: string, protocols: string[]): WebSocketLike =>
  new MockWebSocket(url, protocols)

function newSocket(handlers = {}, reconnect = {}) {
  return new GameSocket(
    {
      gameId: 'game-1',
      token: 'jwt-abc',
      baseUrl: 'ws://example.test',
      webSocketFactory: factory,
      reconnect,
    },
    handlers,
  )
}

function latest(): MockWebSocket {
  return MockWebSocket.instances[MockWebSocket.instances.length - 1]
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  MockWebSocket.instances = []
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('connect URL and subprotocols', () => {
  it('connects to /ws/game/{id} with no token in the URL on first connect', () => {
    const sock = newSocket()
    sock.connect()
    expect(latest().url).toBe('ws://example.test/ws/game/game-1')
  })

  it('passes the JWT via the mcs.token subprotocol, not the URL', () => {
    const sock = newSocket()
    sock.connect()
    expect(latest().protocols).toEqual(['mcs.v1', 'mcs.token.jwt-abc'])
  })

  it('omits the trailing slash from the base URL', () => {
    const sock = new GameSocket({
      gameId: 'g',
      token: 't',
      baseUrl: 'ws://example.test/',
      webSocketFactory: factory,
    })
    sock.connect()
    expect(latest().url).toBe('ws://example.test/ws/game/g')
    expect(latest().protocols).toEqual(['mcs.v1', 'mcs.token.t'])
  })
})

describe('parsing server messages', () => {
  it('routes each ServerMessage type to its typed callback', () => {
    const onSnapshot = vi.fn<(m: SnapshotMessage) => void>()
    const onUpdate = vi.fn<(m: UpdateMessage) => void>()
    const onReplay = vi.fn<(m: ReplayMessage) => void>()
    const onError = vi.fn<(m: ErrorMessage) => void>()
    const onRematchOffered = vi.fn<(m: RematchOfferedMessage) => void>()
    const onRematchAccepted = vi.fn<(m: RematchAcceptedMessage) => void>()
    const onRematchDeclined = vi.fn<(m: RematchDeclinedMessage) => void>()
    const onOpen = vi.fn()

    const sock = newSocket({
      onOpen,
      onSnapshot,
      onUpdate,
      onReplay,
      onError,
      onRematchOffered,
      onRematchAccepted,
      onRematchDeclined,
    })
    sock.connect()
    const ws = latest()
    ws.open()
    expect(onOpen).toHaveBeenCalledOnce()

    const snapshot: SnapshotMessage = {
      type: 'snapshot',
      protocol_version: 3,
      view: { fen: 'startpos' },
      status: 'ongoing',
      your_color: 'white',
      clock: { white_ms: 60000, black_ms: 60000 },
      ply: 0,
      side_to_move: 'white',
    }
    ws.deliverMessage(snapshot)
    expect(onSnapshot).toHaveBeenCalledWith(snapshot)

    const update: UpdateMessage = {
      type: 'update',
      view: { fen: 'after e4' },
      event: { events: [{ move_played: 'e2e4' }], status: 'ongoing' },
    }
    ws.deliverMessage(update)
    expect(onUpdate).toHaveBeenCalledWith(update)

    const replay: ReplayMessage = {
      type: 'replay',
      ply: 3,
      player: 'black',
      action: { type: 'move', uci: 'e7e5' },
    }
    ws.deliverMessage(replay)
    expect(onReplay).toHaveBeenCalledWith(replay)

    const error: ErrorMessage = { type: 'error', message: 'illegal move' }
    ws.deliverMessage(error)
    expect(onError).toHaveBeenCalledWith(error)

    const offered: RematchOfferedMessage = { type: 'rematch_offered', by: 'white' }
    ws.deliverMessage(offered)
    expect(onRematchOffered).toHaveBeenCalledWith(offered)

    const accepted: RematchAcceptedMessage = { type: 'rematch_accepted', game_id: 'game-2' }
    ws.deliverMessage(accepted)
    expect(onRematchAccepted).toHaveBeenCalledWith(accepted)

    const declined: RematchDeclinedMessage = { type: 'rematch_declined', by: 'black' }
    ws.deliverMessage(declined)
    expect(onRematchDeclined).toHaveBeenCalledWith(declined)
  })

  it('parses a finished-game status shape on a snapshot', () => {
    const onSnapshot = vi.fn<(m: SnapshotMessage) => void>()
    const sock = newSocket({ onSnapshot })
    sock.connect()
    latest().open()

    const snapshot: SnapshotMessage = {
      type: 'snapshot',
      protocol_version: 3,
      view: null,
      status: { finished: { winner: 'white', reason: 'checkmate' } },
      your_color: 'black',
      ply: 42,
    }
    latest().deliverMessage(snapshot)
    expect(onSnapshot).toHaveBeenCalledWith(snapshot)
    const received = onSnapshot.mock.calls[0][0]
    expect(received.status).toEqual({ finished: { winner: 'white', reason: 'checkmate' } })
    expect(received.side_to_move).toBeUndefined()
  })
})

describe('malformed frames', () => {
  it('surfaces unparsable JSON via onError without throwing', () => {
    const onError = vi.fn<(m: ErrorMessage) => void>()
    const sock = newSocket({ onError })
    sock.connect()
    latest().open()
    latest().deliver('not json {{{')
    expect(onError).toHaveBeenCalledOnce()
    expect(onError.mock.calls[0][0].type).toBe('error')
  })

  it('surfaces a non-string frame via onError', () => {
    const onError = vi.fn<(m: ErrorMessage) => void>()
    const sock = newSocket({ onError })
    sock.connect()
    latest().open()
    latest().deliver(new ArrayBuffer(4))
    expect(onError).toHaveBeenCalledOnce()
  })

  it('surfaces a frame missing the type discriminant via onError', () => {
    const onError = vi.fn<(m: ErrorMessage) => void>()
    const sock = newSocket({ onError })
    sock.connect()
    latest().open()
    latest().deliver(JSON.stringify({ ply: 1 }))
    expect(onError).toHaveBeenCalledOnce()
  })

  it('surfaces an unknown message type via onError', () => {
    const onError = vi.fn<(m: ErrorMessage) => void>()
    const sock = newSocket({ onError })
    sock.connect()
    latest().open()
    latest().deliver(JSON.stringify({ type: 'made_up' }))
    expect(onError).toHaveBeenCalledOnce()
    expect(onError.mock.calls[0][0].message).toContain('made_up')
  })
})

describe('serializing client messages', () => {
  it('serializes each client message correctly', () => {
    const sock = newSocket()
    sock.connect()
    const ws = latest()
    ws.open()

    sock.submit({ type: 'move', uci: 'e2e4' })
    expect(ws.lastSent).toEqual({ type: 'submit', action: { type: 'move', uci: 'e2e4' } })

    sock.chat('good luck!')
    expect(ws.lastSent).toEqual({ type: 'chat', text: 'good luck!' })

    sock.rematchOffer()
    expect(ws.lastSent).toEqual({ type: 'rematch_offer' })

    sock.rematchAccept()
    expect(ws.lastSent).toEqual({ type: 'rematch_accept' })

    sock.rematchDecline()
    expect(ws.lastSent).toEqual({ type: 'rematch_decline' })
  })

  it('does not send while the socket is not open', () => {
    const sock = newSocket()
    sock.connect()
    // Not opened yet.
    sock.submit({ type: 'move', uci: 'e2e4' })
    expect(latest().sent).toHaveLength(0)
  })
})

describe('reconnect with since_ply', () => {
  it('reconnects after an unexpected drop with the last seen ply', () => {
    const onClose = vi.fn()
    const sock = newSocket({ onClose }, { initialDelayMs: 100 })
    sock.connect()
    const first = latest()
    first.open()

    // Snapshot at ply 0 (nothing rendered yet) then two live updates.
    first.deliverMessage({
      type: 'snapshot',
      protocol_version: 3,
      view: null,
      status: 'ongoing',
      your_color: 'white',
      ply: 0,
    })
    first.deliverMessage({
      type: 'update',
      view: null,
      event: { events: [], status: 'ongoing' },
    })
    first.deliverMessage({
      type: 'update',
      view: null,
      event: { events: [], status: 'ongoing' },
    })
    // Two updates => last seen recorded index is 1.
    expect(sock.lastSeenPly).toBe(1)

    first.drop()
    expect(onClose).toHaveBeenCalledWith(expect.objectContaining({ willReconnect: true }))

    // Reconnect happens after the backoff delay.
    expect(MockWebSocket.instances).toHaveLength(1)
    vi.advanceTimersByTime(100)
    expect(MockWebSocket.instances).toHaveLength(2)
    expect(latest().url).toBe('ws://example.test/ws/game/game-1?since_ply=1')
    expect(latest().protocols).toEqual(['mcs.v1', 'mcs.token.jwt-abc'])
  })

  it('uses snapshot ply - 1 as the resync cursor', () => {
    const sock = newSocket({}, { initialDelayMs: 10 })
    sock.connect()
    const first = latest()
    first.open()
    // Reconnect into a game already 7 half-moves deep.
    first.deliverMessage({
      type: 'snapshot',
      protocol_version: 3,
      view: null,
      status: 'ongoing',
      your_color: 'white',
      ply: 7,
    })
    expect(sock.lastSeenPly).toBe(6)

    first.drop()
    vi.advanceTimersByTime(10)
    expect(latest().url).toContain('since_ply=6')
  })

  it('tracks replay frames as the resync cursor', () => {
    const sock = newSocket({}, { initialDelayMs: 10 })
    sock.connect()
    const first = latest()
    first.open()
    first.deliverMessage({
      type: 'snapshot',
      protocol_version: 3,
      view: null,
      status: 'ongoing',
      your_color: 'white',
      ply: 2,
    })
    first.deliverMessage({ type: 'replay', ply: 2, player: 'white', action: {} })
    first.deliverMessage({ type: 'replay', ply: 3, player: 'black', action: {} })
    expect(sock.lastSeenPly).toBe(3)

    first.drop()
    vi.advanceTimersByTime(10)
    expect(latest().url).toContain('since_ply=3')
  })

  it('applies exponential backoff across repeated failures', () => {
    const sock = newSocket({}, { initialDelayMs: 100, factor: 2, maxDelayMs: 10_000 })
    sock.connect()
    latest().open()
    latest().drop()

    // First retry after 100ms.
    vi.advanceTimersByTime(99)
    expect(MockWebSocket.instances).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(MockWebSocket.instances).toHaveLength(2)

    // It drops again before opening; next retry after 200ms.
    latest().drop()
    vi.advanceTimersByTime(199)
    expect(MockWebSocket.instances).toHaveLength(2)
    vi.advanceTimersByTime(1)
    expect(MockWebSocket.instances).toHaveLength(3)
  })

  it('stops retrying after maxRetries and reports willReconnect=false', () => {
    const onClose = vi.fn()
    const sock = newSocket({ onClose }, { initialDelayMs: 10, maxRetries: 1 })
    sock.connect()
    latest().open()

    latest().drop() // retry 1 scheduled (retries 0 < 1)
    expect(onClose).toHaveBeenLastCalledWith(expect.objectContaining({ willReconnect: true }))
    vi.advanceTimersByTime(10)
    expect(MockWebSocket.instances).toHaveLength(2)

    latest().drop() // retries now 1, not < 1 => no reconnect
    expect(onClose).toHaveBeenLastCalledWith(expect.objectContaining({ willReconnect: false }))
    vi.advanceTimersByTime(10_000)
    expect(MockWebSocket.instances).toHaveLength(2)
  })

  it('resets the backoff after a successful open', () => {
    const sock = newSocket({}, { initialDelayMs: 100 })
    sock.connect()
    latest().open()
    latest().drop()
    vi.advanceTimersByTime(100)
    // The reconnect opens successfully, resetting the retry counter.
    latest().open()
    latest().drop()
    // Next retry is back to the initial 100ms, not 200ms.
    vi.advanceTimersByTime(100)
    expect(MockWebSocket.instances).toHaveLength(3)
  })
})

describe('close()', () => {
  it('does not reconnect after a deliberate close', () => {
    const onClose = vi.fn()
    const sock = newSocket({ onClose }, { initialDelayMs: 10 })
    sock.connect()
    latest().open()
    sock.close()
    // A deliberate close must not schedule a reconnect.
    vi.advanceTimersByTime(10_000)
    expect(MockWebSocket.instances).toHaveLength(1)
  })

  it('cancels a pending reconnect timer', () => {
    const sock = newSocket({}, { initialDelayMs: 100 })
    sock.connect()
    latest().open()
    latest().drop() // schedules a reconnect
    sock.close() // should cancel it
    vi.advanceTimersByTime(10_000)
    expect(MockWebSocket.instances).toHaveLength(1)
  })
})
