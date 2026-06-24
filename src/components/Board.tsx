/**
 * Board — presentational chessboard driven by the MCS server.
 *
 * The server is authoritative for legality: this component receives the
 * current FEN and a list of UCI moves the server considers legal, then
 * renders them with react-chessboard.  It never validates moves itself,
 * so it works equally for standard chess, Chess960, and partial-visibility
 * RBC positions.
 *
 * TODO: a future "sense" overlay for Reconnaissance Blind Chess will extend
 * this component by adding a fog-of-war layer on top of the squares.
 */

import { useCallback, useMemo, useState } from 'react'
import { Chessboard } from 'react-chessboard'

// ── Types ────────────────────────────────────────────────────────────────────

export type Orientation = 'white' | 'black'

/** The four pieces a pawn can promote to (lower-case, as in UCI notation). */
export type PromotionPiece = 'q' | 'r' | 'b' | 'n'

export interface BoardProps {
  /** Current position in FEN notation supplied by the server. */
  fen: string
  /** Which colour is rendered at the bottom of the board. */
  orientation: Orientation
  /**
   * UCI strings the server says are legal in the current position,
   * e.g. `["e2e4", "g1f3", "e7e8q", ...]`.
   */
  legalMoves: string[]
  /**
   * Called with the UCI string of the move the user chose, including a
   * promotion piece suffix when applicable (e.g. `"e7e8q"`).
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
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Parse a UCI string into its from/to squares and optional promotion piece. */
function parseUci(uci: string): { from: string; to: string; promo: string | null } {
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promo: uci.length === 5 ? uci[4] : null,
  }
}

/**
 * Return true when moving a piece from `from` to `to` is a pawn promotion
 * according to the legal-move list.  We detect it by the presence of a
 * promotion suffix in any legal move that shares the same from/to pair.
 */
function isPromotion(from: string, to: string, legalMoves: string[]): boolean {
  return legalMoves.some((m) => m.length === 5 && m.startsWith(from + to))
}

// Highlight colours (semi-transparent, so they sit on top of the board colours)
const LAST_MOVE_STYLE: React.CSSProperties = { backgroundColor: 'rgba(255, 214, 10, 0.4)' }
const SELECTED_STYLE: React.CSSProperties = { backgroundColor: 'rgba(20, 85, 255, 0.3)' }
const LEGAL_TARGET_STYLE: React.CSSProperties = { backgroundColor: 'rgba(0, 200, 100, 0.4)' }

// ── Promotion picker ──────────────────────────────────────────────────────────

/**
 * Inline promotion picker displayed when a pawn reaches the back rank.
 * The parent passes the pending from/to pair; this component calls back with
 * the chosen piece so the parent can emit the full UCI.
 */
function PromotionPicker({
  from,
  to,
  orientation,
  onChoose,
  onCancel,
}: {
  from: string
  to: string
  orientation: Orientation
  onChoose: (piece: PromotionPiece) => void
  onCancel: () => void
}) {
  const pieces: PromotionPiece[] = ['q', 'r', 'b', 'n']
  // Unicode chess symbols: show the promoting side's piece colour
  const symbols: Record<PromotionPiece, string> = {
    q: orientation === 'white' ? '♛' : '♕',
    r: orientation === 'white' ? '♜' : '♖',
    b: orientation === 'white' ? '♝' : '♗',
    n: orientation === 'white' ? '♞' : '♘',
  }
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
        Promote pawn on {from} → {to}
      </span>
      <div style={{ display: 'flex', gap: 8 }}>
        {pieces.map((p) => (
          <button
            key={p}
            data-testid={`promote-${p}`}
            onClick={() => onChoose(p)}
            style={{
              fontSize: 32,
              cursor: 'pointer',
              background: 'none',
              border: 'none',
              padding: 4,
              borderRadius: 4,
            }}
            title={p.toUpperCase()}
          >
            {symbols[p]}
          </button>
        ))}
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

// ── Main export ───────────────────────────────────────────────────────────────

export function Board({
  fen,
  orientation,
  legalMoves,
  onMove,
  lastMove,
  interactive = true,
}: BoardProps) {
  // The square the user clicked first (click-to-move flow)
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null)

  // Pending promotion: the from/to pair waiting for the user to pick a piece
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: string
    to: string
  } | null>(null)

  // ── Derived data ───────────────────────────────────────────────────────────

  /**
   * Build a Set of legal from-squares and a lookup from from-square to legal
   * to-squares.  Re-computed only when legalMoves changes.
   */
  const { legalFromSquares, legalTargetsFrom } = useMemo(() => {
    const targetsFrom = new Map<string, Set<string>>()
    for (const move of legalMoves) {
      const { from, to } = parseUci(move)
      if (!targetsFrom.has(from)) targetsFrom.set(from, new Set())
      targetsFrom.get(from)!.add(to)
    }
    return { legalFromSquares: new Set(targetsFrom.keys()), legalTargetsFrom: targetsFrom }
  }, [legalMoves])

  // ── Square highlight styles ────────────────────────────────────────────────

  const squareStyles = useMemo<Record<string, React.CSSProperties>>(() => {
    const styles: Record<string, React.CSSProperties> = {}

    // Last-move highlights
    if (lastMove && lastMove.length >= 4) {
      const { from, to } = parseUci(lastMove)
      styles[from] = { ...LAST_MOVE_STYLE }
      styles[to] = { ...LAST_MOVE_STYLE }
    }

    // Selected square and its legal targets
    if (selectedSquare) {
      styles[selectedSquare] = { ...SELECTED_STYLE }
      const targets = legalTargetsFrom.get(selectedSquare)
      if (targets) {
        for (const sq of targets) {
          styles[sq] = { ...LEGAL_TARGET_STYLE }
        }
      }
    }

    return styles
  }, [lastMove, selectedSquare, legalTargetsFrom])

  // ── Interaction callbacks ──────────────────────────────────────────────────

  /** Attempt to complete a move from `from` to `to`. Returns true if the move was legal. */
  const tryMove = useCallback(
    (from: string, to: string): boolean => {
      const targets = legalTargetsFrom.get(from)
      if (!targets || !targets.has(to)) return false

      if (isPromotion(from, to, legalMoves)) {
        // Defer until the user picks a promotion piece
        setPendingPromotion({ from, to })
        setSelectedSquare(null)
        return true
      }

      onMove(from + to)
      setSelectedSquare(null)
      return true
    },
    [legalMoves, legalTargetsFrom, onMove],
  )

  /** Click-to-move handler wired to react-chessboard's onSquareClick. */
  const handleSquareClick = useCallback(
    ({ square }: { square: string }) => {
      if (!interactive) return

      if (selectedSquare) {
        if (square === selectedSquare) {
          // Deselect on second click of same square
          setSelectedSquare(null)
          return
        }
        // Try to complete the move
        const moved = tryMove(selectedSquare, square)
        if (!moved) {
          // Re-select if the new square has legal moves of its own
          if (legalFromSquares.has(square)) {
            setSelectedSquare(square)
          } else {
            setSelectedSquare(null)
          }
        }
      } else {
        // First click: select the square if pieces there have legal moves
        if (legalFromSquares.has(square)) {
          setSelectedSquare(square)
        }
      }
    },
    [interactive, selectedSquare, tryMove, legalFromSquares],
  )

  /** Drag-and-drop handler — returns true to accept the drop, false to animate back. */
  const handlePieceDrop = useCallback(
    ({
      sourceSquare,
      targetSquare,
    }: {
      piece: { isSparePiece: boolean; position: string; pieceType: string }
      sourceSquare: string
      targetSquare: string | null
    }): boolean => {
      if (!interactive || !targetSquare) return false
      setSelectedSquare(null)
      return tryMove(sourceSquare, targetSquare)
    },
    [interactive, tryMove],
  )

  /** Prevent dragging pieces that have no legal moves, or when non-interactive. */
  const canDragPiece = useCallback(
    ({
      square,
    }: {
      isSparePiece: boolean
      piece: { pieceType: string }
      square: string | null
    }) => {
      if (!interactive || !square) return false
      return legalFromSquares.has(square)
    },
    [interactive, legalFromSquares],
  )

  // ── Promotion resolution ───────────────────────────────────────────────────

  const handlePromotionChoice = useCallback(
    (piece: PromotionPiece) => {
      if (!pendingPromotion) return
      onMove(pendingPromotion.from + pendingPromotion.to + piece)
      setPendingPromotion(null)
    },
    [pendingPromotion, onMove],
  )

  const handlePromotionCancel = useCallback(() => {
    setPendingPromotion(null)
  }, [])

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div data-testid="board-container" style={{ position: 'relative', display: 'inline-block' }}>
      <Chessboard
        options={{
          position: fen,
          boardOrientation: orientation,
          squareStyles: squareStyles,
          allowDragging: interactive,
          allowDrawingArrows: false,
          canDragPiece: canDragPiece,
          onPieceDrop: handlePieceDrop,
          onSquareClick: handleSquareClick,
        }}
      />

      {pendingPromotion && (
        <PromotionPicker
          from={pendingPromotion.from}
          to={pendingPromotion.to}
          orientation={orientation}
          onChoose={handlePromotionChoice}
          onCancel={handlePromotionCancel}
        />
      )}
    </div>
  )
}

export default Board
