/**
 * Board — presentational chessboard driven by the MCS server.
 *
 * The server is authoritative for legality: this component receives the
 * current FEN and a list of UCI moves the server considers legal, then
 * renders them with react-chessboard.  It never validates moves itself,
 * so it works equally for standard chess, Chess960, and partial-visibility
 * RBC positions.
 *
 * Hand variants (Crazyhouse, Loop, Chessgi, Bughouse, Shogi & friends) carry a
 * pocket in the FEN's trailing `[...]`.  We render a reserve UI beside the board
 * for each side and let the side to move drop a held piece — by drag or by
 * click — onto any square the server lists as a legal drop.  All drop and
 * promotion choices are gated on `legalMoves`, so the board only ever emits a
 * UCI the server already offered.
 *
 * TODO: a future "sense" overlay for Reconnaissance Blind Chess will extend
 * this component by adding a fog-of-war layer on top of the squares.
 */

import { useCallback, useMemo, useState } from 'react'
import { Chessboard, ChessboardProvider, SparePiece } from 'react-chessboard'
import {
  boardPieceLetters,
  boardPlacementForRender,
  deriveBoardDimensions,
  dropBaseRole,
  hasHand,
  hasNonPromotingMove,
  isPromotion,
  parsePocket,
  parseUci,
  promotionOptions,
  sideToMoveFromFen,
  type PieceColor,
  type PocketPiece,
} from './boardGeometry'
import { buildPieceRenderers, pieceTypeOf } from './pieceSet'

// ── Types ────────────────────────────────────────────────────────────────────

export type Orientation = 'white' | 'black'

/** A promotion token as it appears in a legal UCI (e.g. `"q"`, `"+p"`). */
export type PromotionToken = string

// ── Helpers ──────────────────────────────────────────────────────────────────

// Highlight colours (semi-transparent, so they sit on top of the board colours)
const LAST_MOVE_STYLE: React.CSSProperties = { backgroundColor: 'rgba(255, 214, 10, 0.4)' }
const SELECTED_STYLE: React.CSSProperties = { backgroundColor: 'rgba(20, 85, 255, 0.3)' }
const LEGAL_TARGET_STYLE: React.CSSProperties = { backgroundColor: 'rgba(0, 200, 100, 0.4)' }

// Unicode chess symbols for the standard promotion pieces, keyed by lower-case
// role letter.  Non-standard promotion tokens fall back to their upper-cased
// text (see PromotionPicker).
const WHITE_SYMBOLS: Record<string, string> = { q: '♛', r: '♜', b: '♝', n: '♞' }
const BLACK_SYMBOLS: Record<string, string> = { q: '♕', r: '♖', b: '♗', n: '♘' }

export interface BoardProps {
  /** Current position in FEN notation supplied by the server. */
  fen: string
  /** Which colour is rendered at the bottom of the board. */
  orientation: Orientation
  /**
   * UCI strings the server says are legal in the current position,
   * e.g. `["e2e4", "g1f3", "e7e8q", "P@e4", ...]`.
   */
  legalMoves: string[]
  /**
   * Called with the UCI string of the move the user chose, including a
   * promotion piece suffix (`"e7e8q"`) or drop (`"P@e4"`) when applicable.
   */
  onMove: (uci: string) => void
  /**
   * UCI of the last move played (e.g. `"e2e4"`).  The from/to squares are
   * highlighted to give visual context.
   */
  lastMove?: string
  /**
   * When `false` the board is read-only (spectator or finished game).
   * Defaults to `true`.
   */
  interactive?: boolean
  /**
   * The variant's coarse piece-set family (`VariantDto.family`, e.g.
   * `"xiangqi"`, `"shogi"`), used to pick recognizable glyphs.  When omitted the
   * board falls back to Staunton + generic lettered tokens.
   */
  family?: string | null
}

// ── Promotion picker ──────────────────────────────────────────────────────────

/**
 * Inline promotion picker displayed when a move reaches a promoting square.
 * The options are derived from the server's legal moves (not hard-coded), so a
 * variant that promotes to a different set of pieces — or offers a single
 * shogi-style yes/no promotion — is handled correctly.
 */
function PromotionPicker({
  from,
  to,
  orientation,
  options,
  canDecline,
  onChoose,
  onDecline,
  onCancel,
}: {
  from: string
  to: string
  orientation: Orientation
  options: PromotionToken[]
  canDecline: boolean
  onChoose: (token: PromotionToken) => void
  onDecline: () => void
  onCancel: () => void
}) {
  const symbols = orientation === 'white' ? WHITE_SYMBOLS : BLACK_SYMBOLS
  return (
    <div
      data-testid="promotion-picker"
      style={{
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        zIndex: 100,
        background: '#fff',
        border: '2px solid #333',
        borderRadius: 6,
        padding: '8px 12px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 6,
        boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
      }}
    >
      <span style={{ fontSize: 12, color: '#555' }}>
        Promote on {from} → {to}
      </span>
      <div style={{ display: 'flex', gap: 8 }}>
        {options.map((token) => {
          const symbol = symbols[token] ?? token.toUpperCase()
          return (
            <button
              key={token}
              data-testid={`promote-${token}`}
              onClick={() => onChoose(token)}
              style={{
                fontSize: 32,
                cursor: 'pointer',
                background: 'none',
                border: 'none',
                padding: 4,
                borderRadius: 4,
              }}
              title={token.toUpperCase()}
            >
              {symbol}
            </button>
          )
        })}
        {canDecline && (
          <button
            data-testid="promote-none"
            onClick={onDecline}
            style={{
              fontSize: 14,
              cursor: 'pointer',
              padding: '4px 8px',
              borderRadius: 4,
            }}
            title="Do not promote"
          >
            No
          </button>
        )}
      </div>
      <button
        data-testid="promote-cancel"
        onClick={onCancel}
        style={{ fontSize: 11, cursor: 'pointer', marginTop: 2 }}
      >
        Cancel
      </button>
    </div>
  )
}

// ── Pocket (hand / reserve) UI ─────────────────────────────────────────────────

/**
 * A side's reserve.  Each held piece is a draggable react-chessboard
 * {@link SparePiece} (so the shared drag context can drop it onto the board)
 * that also selects on click for a click-to-drop flow.  A piece is interactive
 * only when it is the side to move's turn and the server lists a legal drop for
 * that role.
 */
function Pocket({
  color,
  pieces,
  isMover,
  droppableRoles,
  selectedRole,
  onSelect,
}: {
  color: PieceColor
  pieces: PocketPiece[]
  isMover: boolean
  droppableRoles: Set<string>
  selectedRole: string | null
  onSelect: (role: string) => void
}) {
  return (
    <div
      data-testid={`pocket-${color}`}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        minHeight: 44,
        padding: '2px 4px',
        flexWrap: 'wrap',
      }}
    >
      {pieces.length === 0 ? (
        <span style={{ fontSize: 12, color: '#888' }}>—</span>
      ) : (
        pieces.map(({ role, count }) => {
          const droppable = isMover && droppableRoles.has(role)
          const selected = droppable && selectedRole === role
          return (
            <button
              key={role}
              type="button"
              data-testid={`pocket-${color}-${role}`}
              aria-pressed={selected}
              disabled={!droppable}
              onClick={() => droppable && onSelect(role)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 2,
                padding: 2,
                border: selected ? '2px solid rgba(20, 85, 255, 0.8)' : '2px solid transparent',
                borderRadius: 6,
                background: selected ? 'rgba(20, 85, 255, 0.12)' : 'transparent',
                cursor: droppable ? 'grab' : 'default',
              }}
              title={`${color === 'white' ? 'White' : 'Black'} ${role} ×${count}`}
            >
              <span style={{ width: 34, height: 34, display: 'inline-block' }}>
                <SparePiece pieceType={pieceTypeOf(color, role)} />
              </span>
              <span style={{ fontSize: 13, fontWeight: 600 }}>×{count}</span>
            </button>
          )
        })
      )}
    </div>
  )
}

// ── Main export ───────────────────────────────────────────────────────────────

export function Board({
  fen,
  orientation,
  legalMoves,
  onMove,
  lastMove,
  interactive = true,
  family,
}: BoardProps) {
  // The square the user clicked first (click-to-move flow)
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null)

  // The pocket role the user selected for a click-to-drop flow.
  const [selectedDropRole, setSelectedDropRole] = useState<string | null>(null)

  // Pending promotion: the from/to pair waiting for the user to pick a piece
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: string
    to: string
  } | null>(null)

  // ── Derived data ───────────────────────────────────────────────────────────

  /**
   * Build a Set of legal from-squares and a lookup from from-square to legal
   * to-squares, plus a lookup of legal drops keyed by base role → square → the
   * exact legal UCI.  Re-computed only when legalMoves changes.
   */
  const { legalFromSquares, legalTargetsFrom, dropTargetsFrom } = useMemo(() => {
    const targetsFrom = new Map<string, Set<string>>()
    const drops = new Map<string, Map<string, string>>()
    for (const move of legalMoves) {
      const parsed = parseUci(move)
      if (!parsed) continue
      if (parsed.drop !== null) {
        const role = dropBaseRole(parsed.drop)
        if (!drops.has(role)) drops.set(role, new Map())
        drops.get(role)!.set(parsed.to, move)
        continue
      }
      const { from, to } = parsed
      if (!targetsFrom.has(from)) targetsFrom.set(from, new Set())
      targetsFrom.get(from)!.add(to)
    }
    return {
      legalFromSquares: new Set(targetsFrom.keys()),
      legalTargetsFrom: targetsFrom,
      dropTargetsFrom: drops,
    }
  }, [legalMoves])

  const droppableRoles = useMemo(() => new Set(dropTargetsFrom.keys()), [dropTargetsFrom])

  // Board geometry derived from the FEN, so non-8×8 variants (Shogi, Xiangqi,
  // large-board fairy variants) render with the correct number of squares.
  const { rows, cols } = useMemo(() => deriveBoardDimensions(fen), [fen])

  // Position handed to the renderer: pocket stripped; promotion markers stripped
  // (or, for shogi, folded onto a distinct promoted-piece letter — see family).
  const boardPosition = useMemo(() => boardPlacementForRender(fen, family), [fen, family])

  // Hand contents and whose turn it is (both from the FEN).
  const showPockets = useMemo(() => hasHand(fen), [fen])
  const pocket = useMemo(() => parsePocket(fen), [fen])
  const sideToMove = useMemo(() => sideToMoveFromFen(fen), [fen])

  // Piece renderers keyed by the variant family: Staunton for standard chess
  // (undefined → library default), family glyphs for xiangqi / shogi, and a
  // generic lettered token for any other non-standard piece so the board never
  // crashes on an unknown letter.
  const pieces = useMemo(() => {
    const letters = new Set(boardPieceLetters(fen, family))
    for (const p of pocket.white) letters.add(p.role)
    for (const p of pocket.black) letters.add(p.role)
    return buildPieceRenderers(letters, family)
  }, [fen, pocket, family])

  // ── Square highlight styles ────────────────────────────────────────────────

  const squareStyles = useMemo<Record<string, React.CSSProperties>>(() => {
    const styles: Record<string, React.CSSProperties> = {}

    // Last-move highlights
    const lastParsed = lastMove ? parseUci(lastMove) : null
    if (lastParsed) {
      styles[lastParsed.from] = { ...LAST_MOVE_STYLE }
      styles[lastParsed.to] = { ...LAST_MOVE_STYLE }
    }

    // Selected board square and its legal targets
    if (selectedSquare) {
      styles[selectedSquare] = { ...SELECTED_STYLE }
      const targets = legalTargetsFrom.get(selectedSquare)
      if (targets) {
        for (const sq of targets) styles[sq] = { ...LEGAL_TARGET_STYLE }
      }
    }

    // Selected pocket role and its legal drop squares
    if (selectedDropRole) {
      const targets = dropTargetsFrom.get(selectedDropRole)
      if (targets) {
        for (const sq of targets.keys()) styles[sq] = { ...LEGAL_TARGET_STYLE }
      }
    }

    return styles
  }, [lastMove, selectedSquare, selectedDropRole, legalTargetsFrom, dropTargetsFrom])

  // ── Interaction callbacks ──────────────────────────────────────────────────

  /** Attempt to complete a move from `from` to `to`. Returns true if it was legal. */
  const tryMove = useCallback(
    (from: string, to: string): boolean => {
      const targets = legalTargetsFrom.get(from)
      if (!targets || !targets.has(to)) return false

      if (isPromotion(from, to, legalMoves)) {
        // Defer until the user picks a promotion piece
        setPendingPromotion({ from, to })
        setSelectedSquare(null)
        setSelectedDropRole(null)
        return true
      }

      onMove(from + to)
      setSelectedSquare(null)
      return true
    },
    [legalMoves, legalTargetsFrom, onMove],
  )

  /** Attempt to drop a held `role` onto `square`. Returns true if it was legal. */
  const tryDrop = useCallback(
    (role: string, square: string): boolean => {
      const uci = dropTargetsFrom.get(role)?.get(square)
      if (!uci) return false
      onMove(uci)
      setSelectedDropRole(null)
      return true
    },
    [dropTargetsFrom, onMove],
  )

  /** Click-to-move / click-to-drop handler wired to onSquareClick. */
  const handleSquareClick = useCallback(
    ({ square }: { square: string }) => {
      if (!interactive) return

      // A pocket piece is armed: try to drop it on the clicked square.
      if (selectedDropRole) {
        if (tryDrop(selectedDropRole, square)) return
        // Not a legal drop square — cancel the drop and fall through to normal
        // square handling (e.g. selecting one of your own pieces).
        setSelectedDropRole(null)
      }

      if (selectedSquare) {
        if (square === selectedSquare) {
          setSelectedSquare(null)
          return
        }
        const moved = tryMove(selectedSquare, square)
        if (!moved) {
          if (legalFromSquares.has(square)) setSelectedSquare(square)
          else setSelectedSquare(null)
        }
      } else if (legalFromSquares.has(square)) {
        setSelectedSquare(square)
      }
    },
    [interactive, selectedDropRole, selectedSquare, tryDrop, tryMove, legalFromSquares],
  )

  /** Drag-and-drop handler — returns true to accept the drop, false to snap back. */
  const handlePieceDrop = useCallback(
    ({
      piece,
      sourceSquare,
      targetSquare,
    }: {
      piece: { isSparePiece: boolean; position: string; pieceType: string }
      sourceSquare: string
      targetSquare: string | null
    }): boolean => {
      if (!interactive || !targetSquare) return false

      // A dragged reserve piece: its "source" is the pieceType, not a square.
      if (piece.isSparePiece) {
        const color: PieceColor = piece.pieceType[0] === 'w' ? 'white' : 'black'
        if (color !== sideToMove) return false
        return tryDrop(dropBaseRole(piece.pieceType.slice(1)), targetSquare)
      }

      setSelectedSquare(null)
      setSelectedDropRole(null)
      return tryMove(sourceSquare, targetSquare)
    },
    [interactive, sideToMove, tryDrop, tryMove],
  )

  /** Gate dragging: board pieces need legal moves; spare pieces need a legal drop. */
  const canDragPiece = useCallback(
    ({
      isSparePiece,
      piece,
      square,
    }: {
      isSparePiece: boolean
      piece: { pieceType: string }
      square: string | null
    }) => {
      if (!interactive) return false
      if (isSparePiece) {
        const color: PieceColor = piece.pieceType[0] === 'w' ? 'white' : 'black'
        return color === sideToMove && droppableRoles.has(dropBaseRole(piece.pieceType.slice(1)))
      }
      return square !== null && legalFromSquares.has(square)
    },
    [interactive, sideToMove, droppableRoles, legalFromSquares],
  )

  /** Arm / disarm a pocket role for the click-to-drop flow. */
  const handlePocketSelect = useCallback((role: string) => {
    setSelectedSquare(null)
    setSelectedDropRole((prev) => (prev === role ? null : role))
  }, [])

  // ── Promotion resolution ───────────────────────────────────────────────────

  const promoOptions = useMemo(
    () =>
      pendingPromotion
        ? promotionOptions(pendingPromotion.from, pendingPromotion.to, legalMoves)
        : [],
    [pendingPromotion, legalMoves],
  )

  const canDeclinePromotion = useMemo(
    () =>
      pendingPromotion
        ? hasNonPromotingMove(pendingPromotion.from, pendingPromotion.to, legalMoves)
        : false,
    [pendingPromotion, legalMoves],
  )

  const handlePromotionChoice = useCallback(
    (token: PromotionToken) => {
      if (!pendingPromotion) return
      onMove(pendingPromotion.from + pendingPromotion.to + token)
      setPendingPromotion(null)
    },
    [pendingPromotion, onMove],
  )

  const handlePromotionDecline = useCallback(() => {
    if (!pendingPromotion) return
    onMove(pendingPromotion.from + pendingPromotion.to)
    setPendingPromotion(null)
  }, [pendingPromotion, onMove])

  const handlePromotionCancel = useCallback(() => {
    setPendingPromotion(null)
  }, [])

  // ── Render ─────────────────────────────────────────────────────────────────

  // Opponent's reserve sits on top, the player's own on the bottom, matching the
  // board orientation.
  const topColor: PieceColor = orientation === 'white' ? 'black' : 'white'
  const bottomColor: PieceColor = orientation

  const renderPocket = (color: PieceColor) => (
    <Pocket
      color={color}
      pieces={color === 'white' ? pocket.white : pocket.black}
      isMover={interactive && color === sideToMove}
      droppableRoles={droppableRoles}
      selectedRole={selectedDropRole}
      onSelect={handlePocketSelect}
    />
  )

  return (
    <div
      data-testid="board-container"
      style={{ position: 'relative', display: 'inline-flex', flexDirection: 'column', gap: 4 }}
    >
      <ChessboardProvider
        options={{
          position: boardPosition,
          boardOrientation: orientation,
          chessboardRows: rows,
          chessboardColumns: cols,
          squareStyles: squareStyles,
          allowDragging: interactive,
          allowDrawingArrows: false,
          canDragPiece: canDragPiece,
          onPieceDrop: handlePieceDrop,
          onSquareClick: handleSquareClick,
          ...(pieces ? { pieces } : {}),
        }}
      >
        {showPockets && renderPocket(topColor)}

        <div style={{ position: 'relative' }}>
          <Chessboard />

          {pendingPromotion && (
            <PromotionPicker
              from={pendingPromotion.from}
              to={pendingPromotion.to}
              orientation={orientation}
              options={promoOptions}
              canDecline={canDeclinePromotion}
              onChoose={handlePromotionChoice}
              onDecline={handlePromotionDecline}
              onCancel={handlePromotionCancel}
            />
          )}
        </div>

        {showPockets && renderPocket(bottomColor)}
      </ChessboardProvider>
    </div>
  )
}

export default Board
