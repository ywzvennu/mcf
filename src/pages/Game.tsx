/**
 * Live game page (`/game/:id`) — issue #9.
 *
 * Connects to the MCS game WebSocket for the game in the route and renders an
 * interactive board, both players' clocks, the move list, chat, and the
 * resign / draw / rematch controls. The server is authoritative: the board is
 * driven entirely by the latest per-player `view` (FEN + legal moves) carried
 * in the snapshot/update frames, so this page works unchanged for any variant
 * that serialises a {@link StandardView}-shaped view.
 */
import { useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { getGame, getGameMoves, getVariants } from '../api/client'
import type { Color, MoveEntry } from '../api/types'
import { Board } from '../components/Board'
import { RbcBoard } from '../components/RbcBoard'
import type { RbcPhase, RbcSenseSnapshot } from '../components/rbcBoard'
import { useAuth } from '../auth'
import { useGameSocket } from '../ws/useGameSocket'
import type { ClockView, GameStatus, PlayerView } from '../ws/protocol'
import './Game.css'

// ---------------------------------------------------------------------------
// View parsing — defensive, since `view` is type-erased JSON on the wire.
// ---------------------------------------------------------------------------

/** The subset of the standard/Chess960 `StandardView` this page needs. */
interface ParsedView {
  fen: string
  legalMovesUci: string[]
  sideToMove: Color | null
  drawOffer: Color | null
  canClaimDraw: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/**
 * Extract the fields needed to drive the {@link Board} from a type-erased
 * `view`. Returns `null` if the view is absent or not shaped like a standard
 * chess view (e.g. a future hidden-information variant we cannot render here).
 */
function parseView(view: PlayerView): ParsedView | null {
  if (!isRecord(view)) return null
  const fen = view.fen
  if (typeof fen !== 'string') return null
  const legal = view.legal_moves_uci
  const legalMovesUci = Array.isArray(legal)
    ? legal.filter((m): m is string => typeof m === 'string')
    : []
  const sideToMove =
    view.side_to_move === 'white' || view.side_to_move === 'black' ? view.side_to_move : null
  const drawOffer =
    view.draw_offer === 'white' || view.draw_offer === 'black' ? view.draw_offer : null
  const canClaimDraw = view.can_claim_draw === true
  return { fen, legalMovesUci, sideToMove, drawOffer, canClaimDraw }
}

// ---------------------------------------------------------------------------
// RBC view parsing — the hidden-information variant has its own redacted shape
// (`own_fen` + own latest sense + phase) rather than a standard `fen`.
// ---------------------------------------------------------------------------

/** The fields the RBC fog board needs, extracted from a type-erased `RbcView`. */
interface ParsedRbcView {
  ownFen: string
  sideToMove: Color | null
  yourColor: Color | null
  phase: RbcPhase | null
  lastSense: RbcSenseSnapshot | null
  lastCaptureSquare: string | null
}

function asColor(value: unknown): Color | null {
  return value === 'white' || value === 'black' ? value : null
}

/** Parse `RbcView.last_sense` (`{ center, squares: [{ square, piece }] }`). */
function parseSenseSnapshot(value: unknown): RbcSenseSnapshot | null {
  if (!isRecord(value) || typeof value.center !== 'string') return null
  const raw = Array.isArray(value.squares) ? value.squares : []
  const squares = raw.flatMap((s) => {
    if (!isRecord(s) || typeof s.square !== 'string') return []
    return [{ square: s.square, piece: typeof s.piece === 'string' ? s.piece : null }]
  })
  return { center: value.center, squares }
}

/**
 * Extract the RBC fog-board fields from a type-erased `view`. Returns `null`
 * when the view is not RBC-shaped (no `own_fen`), so the standard path handles
 * every other variant.
 */
function parseRbcView(view: PlayerView): ParsedRbcView | null {
  if (!isRecord(view) || typeof view.own_fen !== 'string') return null
  const phase: RbcPhase | null = view.phase === 'sense' || view.phase === 'move' ? view.phase : null
  return {
    ownFen: view.own_fen,
    sideToMove: asColor(view.side_to_move),
    yourColor: asColor(view.your_color),
    phase,
    lastSense: parseSenseSnapshot(view.last_sense),
    lastCaptureSquare:
      typeof view.last_capture_square === 'string' ? view.last_capture_square : null,
  }
}

/** True once a game's status is `finished`. */
function isFinished(status: GameStatus | undefined): boolean {
  return typeof status === 'object' && status !== null && 'finished' in status
}

/** A short, human-readable result line for a finished game. */
function describeResult(status: GameStatus | undefined): string | null {
  if (!status || typeof status !== 'object' || !('finished' in status)) return null
  const { winner, reason } = status.finished
  const reasonText = typeof reason === 'string' ? reason.replace(/_/g, ' ') : reason.other
  if (winner === null) return `Draw — ${reasonText}`
  return `${winner === 'white' ? 'White' : 'Black'} wins — ${reasonText}`
}

// ---------------------------------------------------------------------------
// Move list
// ---------------------------------------------------------------------------

/** Pull a UCI string out of a recorded move action (or a played-move event). */
function uciOf(payload: Record<string, unknown> | undefined): string | null {
  if (!payload) return null
  return typeof payload.uci === 'string' ? payload.uci : null
}

interface RenderedMove {
  ply: number
  player: Color
  uci: string
}

function toRenderedMoves(entries: MoveEntry[]): RenderedMove[] {
  const out: RenderedMove[] = []
  for (const entry of entries) {
    const uci = uciOf(entry.action)
    if (uci) out.push({ ply: entry.ply, player: entry.player, uci })
  }
  return out
}

// ---------------------------------------------------------------------------
// Clock formatting
// ---------------------------------------------------------------------------

function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function Game() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { session } = useAuth()
  const token = session?.token ?? null

  const gameQuery = useQuery({
    queryKey: ['game', id],
    queryFn: () => getGame(id as string),
    enabled: Boolean(id),
  })

  const movesQuery = useQuery({
    queryKey: ['game-moves', id],
    queryFn: () => getGameMoves(id as string),
    enabled: Boolean(id),
  })

  // Variant catalog — used only to map this game's `variant_id` to its piece-set
  // `family`, so the board can render recognizable xiangqi / shogi glyphs.
  const variantsQuery = useQuery({ queryKey: ['variants'], queryFn: getVariants })

  const {
    snapshot,
    lastUpdate,
    lastError,
    rematchAccepted,
    state,
    submit,
    chat,
    rematchOffer,
    rematchAccept,
    rematchDecline,
  } = useGameSocket(id, token)

  // --- Navigate to the rematch when one is accepted ------------------------
  useEffect(() => {
    if (rematchAccepted?.game_id) {
      navigate(`/game/${rematchAccepted.game_id}`)
    }
  }, [rematchAccepted, navigate])

  // --- Current view: prefer the latest live update, else the snapshot ------
  const view = useMemo(
    () => parseView(lastUpdate?.view ?? snapshot?.view ?? null),
    [lastUpdate, snapshot],
  )

  // RBC carries a redacted, RBC-shaped view instead of a standard `fen` one.
  const rbcView = useMemo(
    () => parseRbcView(lastUpdate?.view ?? snapshot?.view ?? null),
    [lastUpdate, snapshot],
  )

  const status = lastUpdate?.event.status ?? snapshot?.status
  const finished = isFinished(status)
  const yourColor = snapshot?.your_color ?? rbcView?.yourColor ?? null
  const orientation = yourColor === 'black' ? 'black' : 'white'
  const sideToMove = view?.sideToMove ?? rbcView?.sideToMove ?? snapshot?.side_to_move ?? null
  const yourTurn = yourColor !== null && sideToMove === yourColor
  const interactive = Boolean(view) && !finished && yourTurn

  // Drive the RBC fog board when this is the `rbc` variant (or a view arrives in
  // its shape before the REST metadata resolves). The standard path is untouched.
  const isRbc = gameQuery.data?.variant_id === 'rbc' || (view === null && rbcView !== null)

  // This game's piece-set family, resolved from the variant catalog.
  const family = useMemo(() => {
    const variantId = gameQuery.data?.variant_id
    if (!variantId) return undefined
    return variantsQuery.data?.variants.find((v) => v.id === variantId)?.family ?? undefined
  }, [gameQuery.data, variantsQuery.data])
  const rbcInteractive = Boolean(rbcView) && !finished && yourTurn
  const rbcPhaseLabel =
    rbcView?.phase === 'sense' ? 'sense' : rbcView?.phase === 'move' ? 'move' : null

  // --- Moves: REST history merged with live update events ------------------
  const movesFromHistory = useMemo(
    () => toRenderedMoves(movesQuery.data?.moves ?? []),
    [movesQuery.data],
  )

  // Live moves appended from update events, keyed by ply so reconnects dedupe.
  const [liveMoves, setLiveMoves] = useState<Map<number, RenderedMove>>(new Map())
  const nextLivePly = useRef<number>(0)

  useEffect(() => {
    if (!lastUpdate) return
    const events = Array.isArray(lastUpdate.event.events) ? lastUpdate.event.events : []
    for (const ev of events) {
      if (!isRecord(ev) || ev.type !== 'move_played') continue
      const uci = typeof ev.uci === 'string' ? ev.uci : null
      if (!uci) continue
      // After an applied move the new view's side_to_move is the *next* mover,
      // so the player who just moved is its opposite.
      const player: Color = sideToMove === 'white' ? 'black' : 'white'
      setLiveMoves((prev) => {
        const ply = nextLivePly.current++
        const next = new Map(prev)
        next.set(ply, { ply, player, uci })
        return next
      })
    }
    // `sideToMove` is read at event time; the effect is keyed on `lastUpdate`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastUpdate])

  const moves = useMemo(() => {
    const merged = new Map<number, RenderedMove>()
    for (const m of movesFromHistory) merged.set(m.ply, m)
    for (const [, m] of liveMoves) merged.set(m.ply, m)
    return [...merged.values()].sort((a, b) => a.ply - b.ply)
  }, [movesFromHistory, liveMoves])

  const lastMove = moves.length > 0 ? moves[moves.length - 1].uci : undefined

  // --- Clocks: re-sync from server frames, tick client-side between them ----
  const serverClock: ClockView | undefined = snapshot?.clock
  const [clock, setClock] = useState<ClockView | null>(null)
  const tickAnchor = useRef<number>(Date.now())

  useEffect(() => {
    if (serverClock) {
      setClock(serverClock)
      tickAnchor.current = Date.now()
    }
  }, [serverClock, lastUpdate])

  useEffect(() => {
    if (!clock || finished || sideToMove === null) return
    const interval = setInterval(() => {
      const now = Date.now()
      const elapsed = now - tickAnchor.current
      tickAnchor.current = now
      setClock((prev) => {
        if (!prev) return prev
        return sideToMove === 'white'
          ? { ...prev, white_ms: Math.max(0, prev.white_ms - elapsed) }
          : { ...prev, black_ms: Math.max(0, prev.black_ms - elapsed) }
      })
    }, 200)
    return () => clearInterval(interval)
  }, [clock, finished, sideToMove])

  // --- Chat (send-only on this protocol; echo our own sent lines) ----------
  const [chatLog, setChatLog] = useState<string[]>([])
  const [draft, setDraft] = useState('')

  const sendChat = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault()
      const text = draft.trim()
      if (!text) return
      chat(text)
      setChatLog((prev) => [...prev, text])
      setDraft('')
    },
    [draft, chat],
  )

  const onMove = useCallback((uci: string) => submit({ type: 'move', uci }), [submit])
  const onSense = useCallback((square: string) => submit({ type: 'sense', square }), [submit])

  const game = gameQuery.data
  const result = describeResult(status)
  const offer = view?.drawOffer ?? null
  const drawOfferedToYou = offer !== null && offer !== yourColor
  const youOfferedDraw = offer !== null && offer === yourColor
  // can_claim_draw is available only when it's your turn in a player's game.
  const canClaimDraw = Boolean(view?.canClaimDraw) && yourColor !== null && yourTurn && !finished

  // --- Logged-out: prompt to connect ---------------------------------------
  if (!token) {
    return (
      <section className="game__connect" data-testid="game-connect-prompt">
        <h1>Game</h1>
        <p>Connect your wallet to join this game.</p>
      </section>
    )
  }

  return (
    <section className="game">
      <div className="game__board-col">
        <PlayerBar
          label="Opponent"
          color={orientation === 'white' ? 'black' : 'white'}
          clock={clock}
          active={sideToMove !== null && sideToMove !== yourColor && !finished}
        />
        <div className="game__board" data-testid="game-board">
          {isRbc && rbcView ? (
            <RbcBoard
              ownFen={rbcView.ownFen}
              orientation={orientation}
              phase={rbcView.phase}
              lastSense={rbcView.lastSense}
              lastCaptureSquare={rbcView.lastCaptureSquare}
              interactive={rbcInteractive}
              onSense={onSense}
              onMove={onMove}
            />
          ) : view ? (
            <Board
              fen={view.fen}
              orientation={orientation}
              legalMoves={view.legalMovesUci}
              onMove={onMove}
              lastMove={lastMove}
              interactive={interactive}
              family={family}
            />
          ) : (
            <p>Connecting to game…</p>
          )}
        </div>
        <PlayerBar label="You" color={orientation} clock={clock} active={yourTurn && !finished} />
      </div>

      <aside className="game__side">
        <div className="game__panel">
          <p className="game__status" data-testid="game-status">
            {result ??
              (finished
                ? 'Game over'
                : yourTurn
                  ? isRbc && rbcPhaseLabel
                    ? `Your turn — ${rbcPhaseLabel}`
                    : 'Your move'
                  : 'Waiting for opponent')}
          </p>
          {game && (
            <p className="game__conn">
              {game.variant_id} · {game.rated ? 'rated' : 'casual'}
            </p>
          )}
          <p
            className={`game__conn ${state === 'open' ? 'game__conn--open' : ''}`}
            data-testid="game-connection"
          >
            {state === 'open'
              ? 'Connected'
              : state === 'connecting'
                ? 'Connecting…'
                : 'Disconnected'}
          </p>
          {lastError && (
            <p role="alert" data-testid="game-error">
              {lastError.message}
            </p>
          )}
        </div>

        <div className="game__panel">
          <h2>Controls</h2>
          <div className="game__controls">
            {!finished && isRbc && (
              <>
                <button
                  type="button"
                  onClick={() => submit({ type: 'resign' })}
                  data-testid="btn-resign"
                >
                  Resign
                </button>
                <button
                  type="button"
                  onClick={() => submit({ type: 'pass' })}
                  disabled={!(yourTurn && rbcView?.phase === 'move')}
                  data-testid="btn-pass"
                >
                  Pass
                </button>
              </>
            )}
            {!finished && !isRbc && (
              <>
                <button
                  type="button"
                  onClick={() => submit({ type: 'resign' })}
                  data-testid="btn-resign"
                >
                  Resign
                </button>
                {drawOfferedToYou ? (
                  <>
                    <button
                      type="button"
                      onClick={() => submit({ type: 'accept_draw' })}
                      data-testid="btn-accept-draw"
                    >
                      Accept draw
                    </button>
                    <button
                      type="button"
                      onClick={() => submit({ type: 'decline_draw' })}
                      data-testid="btn-decline-draw"
                    >
                      Decline draw
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => submit({ type: 'offer_draw' })}
                    disabled={youOfferedDraw}
                    data-testid="btn-offer-draw"
                  >
                    {youOfferedDraw ? 'Draw offered' : 'Offer draw'}
                  </button>
                )}
                {canClaimDraw && (
                  <button
                    type="button"
                    onClick={() => submit({ type: 'claim_draw' })}
                    data-testid="btn-claim-draw"
                  >
                    Claim draw
                  </button>
                )}
              </>
            )}
            {finished && (
              <>
                <button type="button" onClick={() => rematchOffer()} data-testid="btn-rematch">
                  Offer rematch
                </button>
                <button
                  type="button"
                  onClick={() => rematchAccept()}
                  data-testid="btn-rematch-accept"
                >
                  Accept rematch
                </button>
                <button
                  type="button"
                  onClick={() => rematchDecline()}
                  data-testid="btn-rematch-decline"
                >
                  Decline rematch
                </button>
              </>
            )}
          </div>
        </div>

        {isRbc ? (
          <div className="game__panel">
            <h2>Sense</h2>
            <div data-testid="rbc-sense-panel">
              {rbcView?.lastCaptureSquare && (
                <p data-testid="rbc-last-capture">Piece captured on {rbcView.lastCaptureSquare}</p>
              )}
              {rbcView?.lastSense ? (
                <>
                  <p>Last sensed around {rbcView.lastSense.center}:</p>
                  <ul className="game__sense-list" data-testid="rbc-sense-list">
                    {rbcView.lastSense.squares
                      .filter((s) => s.piece)
                      .map((s) => (
                        <li key={s.square}>
                          {s.square}: {s.piece}
                        </li>
                      ))}
                    {rbcView.lastSense.squares.every((s) => !s.piece) && <li>all empty</li>}
                  </ul>
                </>
              ) : (
                <p>No sense yet this turn.</p>
              )}
            </div>
          </div>
        ) : (
          <div className="game__panel">
            <h2>Moves</h2>
            {moves.length === 0 ? (
              <p>No moves yet.</p>
            ) : (
              <ol className="game__moves" data-testid="game-moves">
                {pairMoves(moves).map((pair) => (
                  <li key={pair.number} style={{ display: 'contents' }}>
                    <span className="game__moves-num">{pair.number}.</span>
                    <span>{pair.white ?? ''}</span>
                    <span>{pair.black ?? ''}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

        <div className="game__panel">
          <h2>Chat</h2>
          <ul className="game__chat-log" data-testid="game-chat-log">
            {chatLog.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
          <form className="game__chat-form" onSubmit={sendChat}>
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Say something…"
              aria-label="Chat message"
              data-testid="chat-input"
            />
            <button type="submit" data-testid="chat-send">
              Send
            </button>
          </form>
        </div>
      </aside>
    </section>
  )
}

// ---------------------------------------------------------------------------
// Small presentational helpers
// ---------------------------------------------------------------------------

function PlayerBar({
  label,
  color,
  clock,
  active,
}: {
  label: string
  color: Color
  clock: ClockView | null
  active: boolean
}) {
  const ms = clock ? (color === 'white' ? clock.white_ms : clock.black_ms) : null
  const low = ms !== null && ms < 10_000
  return (
    <div
      className={`game__player ${active ? 'game__player--active' : ''}`}
      data-testid={`player-${label.toLowerCase()}`}
    >
      <span className="game__player-name">
        {label} ({color})
      </span>
      {ms !== null && (
        <span
          className={`game__clock ${low ? 'game__clock--low' : ''}`}
          data-testid={`clock-${color}`}
        >
          {formatClock(ms)}
        </span>
      )}
    </div>
  )
}

interface MovePair {
  number: number
  white?: string
  black?: string
}

/** Group a flat ply-ordered move list into numbered white/black pairs. */
function pairMoves(moves: RenderedMove[]): MovePair[] {
  const pairs: MovePair[] = []
  moves.forEach((move, index) => {
    const number = Math.floor(index / 2) + 1
    if (index % 2 === 0) {
      pairs.push({ number, white: move.uci })
    } else {
      pairs[pairs.length - 1].black = move.uci
    }
  })
  return pairs
}
