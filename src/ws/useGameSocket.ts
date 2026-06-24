// A thin React hook wrapping {@link GameSocket}.
//
// It owns the socket's lifecycle (connect on mount, close on unmount or when
// the game/token changes) and exposes the latest snapshot, the most recent
// update/replay/error, the connection state, and the send functions. The game
// page wires the richer rendering on top; this hook deliberately stays small.

import { useEffect, useMemo, useRef, useState } from 'react'
import { GameSocket, type GameSocketOptions, type WebSocketFactory } from './GameSocket'
import type {
  Action,
  ErrorMessage,
  RematchAcceptedMessage,
  ReplayMessage,
  SnapshotMessage,
  UpdateMessage,
} from './protocol'

/** Whether the underlying socket is connecting, open, or closed. */
export type ConnectionState = 'connecting' | 'open' | 'closed'

/** What {@link useGameSocket} returns. */
export interface UseGameSocket {
  /** The most recent snapshot (opening frame or a lag/reconnect resync). */
  snapshot: SnapshotMessage | null
  /** The most recent live update, if any. */
  lastUpdate: UpdateMessage | null
  /** The most recent catch-up replay frame, if any. */
  lastReplay: ReplayMessage | null
  /** The most recent error frame, if any. */
  lastError: ErrorMessage | null
  /** The most recent rematch-accepted event (carries the new `game_id`). */
  rematchAccepted: RematchAcceptedMessage | null
  /** The current connection state. */
  state: ConnectionState
  /** Submit a variant-defined action. */
  submit: (action: Action) => void
  /** Send a chat line. */
  chat: (text: string) => void
  /** Offer a rematch. */
  rematchOffer: () => void
  /** Accept the pending rematch offer. */
  rematchAccept: () => void
  /** Decline the pending rematch offer. */
  rematchDecline: () => void
}

/** Optional extras for the hook (mainly for tests). */
export interface UseGameSocketOptions {
  baseUrl?: string
  webSocketFactory?: WebSocketFactory
  reconnect?: GameSocketOptions['reconnect']
}

/**
 * Connects to `/ws/game/{gameId}` for the lifetime of the component.
 *
 * Pass a falsy `gameId` or `token` to stay disconnected (e.g. before auth).
 * The socket is recreated whenever `gameId`, `token`, or `baseUrl` change.
 */
export function useGameSocket(
  gameId: string | null | undefined,
  token: string | null | undefined,
  options: UseGameSocketOptions = {},
): UseGameSocket {
  const [snapshot, setSnapshot] = useState<SnapshotMessage | null>(null)
  const [lastUpdate, setLastUpdate] = useState<UpdateMessage | null>(null)
  const [lastReplay, setLastReplay] = useState<ReplayMessage | null>(null)
  const [lastError, setLastError] = useState<ErrorMessage | null>(null)
  const [rematchAccepted, setRematchAccepted] = useState<RematchAcceptedMessage | null>(null)
  const [state, setState] = useState<ConnectionState>('closed')

  const socketRef = useRef<GameSocket | null>(null)

  const { baseUrl, webSocketFactory, reconnect } = options

  useEffect(() => {
    if (!gameId || !token) {
      setState('closed')
      return
    }

    // Reset per-connection state so a new game does not show the old one's data.
    setSnapshot(null)
    setLastUpdate(null)
    setLastReplay(null)
    setLastError(null)
    setRematchAccepted(null)
    setState('connecting')

    const socket = new GameSocket(
      { gameId, token, baseUrl, webSocketFactory, reconnect },
      {
        onOpen: () => setState('open'),
        onClose: ({ willReconnect }) => setState(willReconnect ? 'connecting' : 'closed'),
        onSnapshot: setSnapshot,
        onUpdate: setLastUpdate,
        onReplay: setLastReplay,
        onError: setLastError,
        onRematchAccepted: setRematchAccepted,
      },
    )
    socketRef.current = socket
    socket.connect()

    return () => {
      socket.close()
      socketRef.current = null
    }
  }, [gameId, token, baseUrl, webSocketFactory, reconnect])

  return useMemo<UseGameSocket>(
    () => ({
      snapshot,
      lastUpdate,
      lastReplay,
      lastError,
      rematchAccepted,
      state,
      submit: (action) => socketRef.current?.submit(action),
      chat: (text) => socketRef.current?.chat(text),
      rematchOffer: () => socketRef.current?.rematchOffer(),
      rematchAccept: () => socketRef.current?.rematchAccept(),
      rematchDecline: () => socketRef.current?.rematchDecline(),
    }),
    [snapshot, lastUpdate, lastReplay, lastError, rematchAccepted, state],
  )
}
