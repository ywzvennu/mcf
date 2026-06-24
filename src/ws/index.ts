// Public surface of the WebSocket game client.

export * from './protocol'
export {
  GameSocket,
  type GameSocketHandlers,
  type GameSocketOptions,
  type ReconnectOptions,
  type WebSocketFactory,
  type WebSocketLike,
} from './GameSocket'
export {
  useGameSocket,
  type ConnectionState,
  type UseGameSocket,
  type UseGameSocketOptions,
} from './useGameSocket'
