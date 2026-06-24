// TypeScript types mirroring the MCS WebSocket game protocol (Rust serde).
//
// The server's `ClientMessage` and `ServerMessage` are internally tagged on a
// `"type"` field and use snake_case variant names. See
// `crates/mcs-api/src/ws.rs` and `crates/mcs-api/src/table.rs` in the MCS repo.
//
// Variant payloads (`Action`, `PlayerView`, the variant `Event`s) are
// `#[serde(transparent)]` newtypes over `serde_json::Value`, so they are
// arbitrary JSON whose structure depends on the variant. They are typed loosely
// here (`Action` / `PlayerView` / `unknown`) so this client works unchanged for
// standard chess, RBC (partial views), and any future variant.

import type { Color, GameId } from '../api/types'

// ---------------------------------------------------------------------------
// Protocol version
// ---------------------------------------------------------------------------

/**
 * The WebSocket game-protocol version this client targets, echoed in the
 * opening {@link Snapshot}. Mirrors `PROTOCOL_VERSION` in the server's `ws.rs`.
 * A client can compare `snapshot.protocol_version` against this to detect a
 * server it does not understand.
 */
export const PROTOCOL_VERSION = 3

// ---------------------------------------------------------------------------
// Variant-defined payloads (type-erased JSON on the wire)
// ---------------------------------------------------------------------------

/**
 * A variant-defined action (e.g. `{ type: 'move', uci: 'e2e4' }` for standard
 * chess). On the wire it is arbitrary JSON; its shape depends on the variant.
 */
export type Action = Record<string, unknown>

/**
 * A player's (or spectator's) view of a position. Arbitrary, variant-defined
 * JSON — for standard chess a full board, for a hidden-information variant only
 * what the recipient is allowed to see.
 */
export type PlayerView = unknown

// ---------------------------------------------------------------------------
// Outcome / status (mcs-core)
// ---------------------------------------------------------------------------

/** Why a game ended. Externally tagged: a string, or `{ other: string }`. */
export type EndReason =
  | 'checkmate'
  | 'stalemate'
  | 'resignation'
  | 'timeout'
  | 'draw_agreement'
  | 'insufficient_material'
  | 'fifty_move_rule'
  | 'repetition'
  | { other: string }

/** The result of a finished game; a `null` winner denotes a draw. */
export interface Outcome {
  winner: Color | null
  reason: EndReason
}

/**
 * Where a game is in its lifecycle. Externally tagged: the string `'ongoing'`,
 * or `{ finished: Outcome }`.
 */
export type GameStatus = 'ongoing' | { finished: Outcome }

// ---------------------------------------------------------------------------
// Clock
// ---------------------------------------------------------------------------

/**
 * A domain clock snapshot as it appears inside a {@link GameEvent}. Remaining
 * times are whole seconds (the server serializes `Duration::as_secs`).
 */
export interface Clock {
  white_remaining: number
  black_remaining: number
  /** RFC 3339 instant the current turn began, if known. */
  turn_started_at?: string
}

/**
 * Both sides' remaining time in whole milliseconds, as carried in a
 * {@link Snapshot}. Absent for an unlimited game.
 */
export interface ClockView {
  white_ms: number
  black_ms: number
}

// ---------------------------------------------------------------------------
// GameEvent (mcs-game) — the payload of a live Update
// ---------------------------------------------------------------------------

/**
 * The broadcast update produced by one applied action: the variant-defined
 * events it emitted, the game status afterwards, and (for timed games) the
 * post-action clock.
 */
export interface GameEvent {
  /** Variant-defined events, in order, for the client to render. */
  events: unknown[]
  status: GameStatus
  /** Present only for real-time games; absent otherwise. */
  clock?: Clock
}

// ---------------------------------------------------------------------------
// ServerMessage (server -> client), tagged on `type`
// ---------------------------------------------------------------------------

/**
 * The opening (and lag-resync) frame: the full current state from this
 * connection's perspective, sufficient on its own to (re)synchronise.
 */
export interface SnapshotMessage {
  type: 'snapshot'
  protocol_version: number
  view: PlayerView
  status: GameStatus
  /** The color this connection plays, or `null` for a spectator. */
  your_color: Color | null
  /** Both clocks as of the snapshot; absent for an unlimited game. */
  clock?: ClockView
  /** Half-moves played so far (the next ply to be recorded). */
  ply: number
  /** Whose turn it is, or absent once the game has finished. */
  side_to_move?: Color
}

/** A historical action replayed during `?since_ply` catch-up. */
export interface ReplayMessage {
  type: 'replay'
  ply: number
  player: Color
  action: Action
}

/** A live update produced by an applied action, rendered for this connection. */
export interface UpdateMessage {
  type: 'update'
  view: PlayerView
  event: GameEvent
}

/** A player offered a rematch of the finished game (table side-channel). */
export interface RematchOfferedMessage {
  type: 'rematch_offered'
  by: Color
}

/** The pending rematch offer was accepted; a new game now exists. */
export interface RematchAcceptedMessage {
  type: 'rematch_accepted'
  game_id: GameId
}

/** The pending rematch offer was declined; the table is clear again. */
export interface RematchDeclinedMessage {
  type: 'rematch_declined'
  by: Color
}

/** A recoverable error: the socket stays open and the client may retry. */
export interface ErrorMessage {
  type: 'error'
  message: string
}

/** Any frame the server may send over the game socket. */
export type ServerMessage =
  | SnapshotMessage
  | ReplayMessage
  | UpdateMessage
  | RematchOfferedMessage
  | RematchAcceptedMessage
  | RematchDeclinedMessage
  | ErrorMessage

// ---------------------------------------------------------------------------
// ClientMessage (client -> server), tagged on `type`
// ---------------------------------------------------------------------------

/** Submit a variant-defined action (move, resign, draw offer/answer, ...). */
export interface SubmitMessage {
  type: 'submit'
  action: Action
}

/** A free-text chat line. Accepted and acknowledged by the server. */
export interface ChatMessage {
  type: 'chat'
  text: string
}

/** Offer the opponent a rematch of the just-finished game. */
export interface RematchOfferMessage {
  type: 'rematch_offer'
}

/** Accept the opponent's pending rematch offer. */
export interface RematchAcceptMessage {
  type: 'rematch_accept'
}

/** Decline the pending rematch offer. */
export interface RematchDeclineMessage {
  type: 'rematch_decline'
}

/** Any frame the client may send over the game socket. */
export type ClientMessage =
  | SubmitMessage
  | ChatMessage
  | RematchOfferMessage
  | RematchAcceptMessage
  | RematchDeclineMessage
