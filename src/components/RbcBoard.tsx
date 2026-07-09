/**
 * RbcBoard — the fog-of-war board for Reconnaissance Blind Chess (RBC).
 *
 * RBC is an imperfect-information variant, so this board is deliberately *not*
 * the standard {@link Board}: the server never sends legal moves (that would
 * leak the opponent's position), and a turn is two phases by the same player —
 * a private 3×3 **sense**, then a **move**. This component drives both phases
 * off the redacted `RbcView`:
 *
 * - it renders the player's own one-sided FEN, overlays the few enemy pieces
 *   their latest sense revealed, and lays a **fog** over every square they do
 *   not know;
 * - in the **sense** phase, hovering a square previews the 3×3 window and a
 *   click submits `{ type: "sense", square }`;
 * - in the **move** phase, a from→to selection submits `{ type: "move", uci }`
 *   (free-form — the engine may silently revise it, so the caller trusts the
 *   next view, not the submitted UCI).
 *
 * The standard {@link Board} is untouched; this is a separate mode selected by
 * the Game page for the `rbc` variant.
 */

import { useCallback, useMemo, useState } from 'react'
import { Chessboard, ChessboardProvider } from 'react-chessboard'
import { boardPieceLetters, deriveBoardDimensions } from './boardGeometry'
import { buildPieceRenderers } from './pieceSet'
import type { Orientation } from './Board'
import {
  allSquares,
  buildRbcPlacement,
  knownSquares,
  moveUci,
  placementPieceMap,
  senseWindow,
  type RbcPhase,
  type RbcSenseSnapshot,
} from './rbcBoard'

// Fog over an unknown square: a heavy, semi-transparent veil that still lets the
// square colour show faintly so the grid stays legible.
const FOG_STYLE: React.CSSProperties = { backgroundColor: 'rgba(24, 26, 34, 0.72)' }
// The 3×3 window revealed by the player's latest sense.
const SENSE_RESULT_STYLE: React.CSSProperties = {
  boxShadow: 'inset 0 0 0 3px rgba(255, 196, 0, 0.9)',
}
// Live preview of the window that a click would sense (hover, sense phase).
const SENSE_HOVER_STYLE: React.CSSProperties = { backgroundColor: 'rgba(0, 160, 255, 0.35)' }
// Where the opponent captured one of our pieces last turn.
const CAPTURE_STYLE: React.CSSProperties = { boxShadow: 'inset 0 0 0 3px rgba(220, 48, 48, 0.95)' }
// The own piece selected as the origin of a move (move phase).
const SELECTED_STYLE: React.CSSProperties = { backgroundColor: 'rgba(20, 85, 255, 0.35)' }

export interface RbcBoardProps {
  /** The player's one-sided FEN (piece-placement of their own pieces only). */
  ownFen: string
  /** Which colour is rendered at the bottom (the player's own colour). */
  orientation: Orientation
  /** The current phase, or `null` when it is not this player's turn / game over. */
  phase: RbcPhase | null
  /** The player's most recent sense result, or `null`. */
  lastSense: RbcSenseSnapshot | null
  /** Where the opponent captured one of our pieces last turn, or `null`. */
  lastCaptureSquare: string | null
  /** True only when it is this player's turn and the game is live. */
  interactive: boolean
  /** Submit a sense centred on `square` → `{ type: "sense", square }`. */
  onSense: (square: string) => void
  /** Submit a move → `{ type: "move", uci }`. */
  onMove: (uci: string) => void
}

/** Merge a style fragment onto a square, preserving any already-set properties. */
function addStyle(
  styles: Record<string, React.CSSProperties>,
  square: string,
  style: React.CSSProperties,
): void {
  styles[square] = { ...styles[square], ...style }
}

export function RbcBoard({
  ownFen,
  orientation,
  phase,
  lastSense,
  lastCaptureSquare,
  interactive,
  onSense,
  onMove,
}: RbcBoardProps) {
  // The own piece selected as a move origin (move phase, click-to-move).
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null)
  // The square currently hovered while sensing (drives the 3×3 preview).
  const [hoverCenter, setHoverCenter] = useState<string | null>(null)

  const { rows, cols } = useMemo(() => deriveBoardDimensions(ownFen), [ownFen])

  // Placement handed to the renderer: own pieces + sense-revealed enemy pieces.
  const placement = useMemo(() => buildRbcPlacement(ownFen, lastSense), [ownFen, lastSense])

  // Squares the player actually knows; everything else is fogged.
  const known = useMemo(() => knownSquares(ownFen, lastSense), [ownFen, lastSense])

  // The player's own pieces (from the one-sided FEN) — the only movable origins.
  const ownSquares = useMemo(() => placementPieceMap(ownFen), [ownFen])

  const canSense = interactive && phase === 'sense'
  const canMove = interactive && phase === 'move'

  // Piece renderers for every letter on the merged board (own + revealed).
  const pieces = useMemo(() => buildPieceRenderers(boardPieceLetters(placement)), [placement])

  // ── Square styles ──────────────────────────────────────────────────────────
  const squareStyles = useMemo<Record<string, React.CSSProperties>>(() => {
    const styles: Record<string, React.CSSProperties> = {}

    // Fog over every square the player does not know.
    for (const sq of allSquares(rows, cols)) {
      if (!known.has(sq)) addStyle(styles, sq, FOG_STYLE)
    }
    // Outline the latest sense window.
    if (lastSense) {
      for (const s of lastSense.squares) addStyle(styles, s.square, SENSE_RESULT_STYLE)
    }
    // Mark where we were captured last turn.
    if (lastCaptureSquare) addStyle(styles, lastCaptureSquare, CAPTURE_STYLE)
    // Live sense-window preview under the cursor.
    if (canSense && hoverCenter) {
      for (const sq of senseWindow(hoverCenter, rows, cols)) addStyle(styles, sq, SENSE_HOVER_STYLE)
    }
    // Selected move origin.
    if (canMove && selectedSquare) addStyle(styles, selectedSquare, SELECTED_STYLE)

    return styles
  }, [
    rows,
    cols,
    known,
    lastSense,
    lastCaptureSquare,
    canSense,
    hoverCenter,
    canMove,
    selectedSquare,
  ])

  // ── Interaction ──────────────────────────────────────────────────────────
  const submitMove = useCallback(
    (from: string, to: string) => {
      onMove(moveUci(ownFen, from, to))
      setSelectedSquare(null)
    },
    [ownFen, onMove],
  )

  const handleSquareClick = useCallback(
    ({ square }: { square: string }) => {
      if (canSense) {
        onSense(square)
        return
      }
      if (!canMove) return
      if (selectedSquare) {
        if (square === selectedSquare) {
          setSelectedSquare(null)
          return
        }
        // Re-selecting another of our own pieces retargets the origin.
        if (ownSquares.has(square)) {
          setSelectedSquare(square)
          return
        }
        submitMove(selectedSquare, square)
      } else if (ownSquares.has(square)) {
        setSelectedSquare(square)
      }
    },
    [canSense, canMove, selectedSquare, ownSquares, onSense, submitMove],
  )

  const handleMouseOver = useCallback(
    ({ square }: { square: string }) => {
      if (canSense) setHoverCenter(square)
    },
    [canSense],
  )

  const handleMouseOut = useCallback(() => {
    if (canSense) setHoverCenter(null)
  }, [canSense])

  const canDragPiece = useCallback(
    ({ square }: { square: string | null }) => canMove && square !== null && ownSquares.has(square),
    [canMove, ownSquares],
  )

  const handlePieceDrop = useCallback(
    ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => {
      if (!canMove || !targetSquare || !ownSquares.has(sourceSquare)) return false
      submitMove(sourceSquare, targetSquare)
      return true
    },
    [canMove, ownSquares, submitMove],
  )

  return (
    <div
      data-testid="rbc-board"
      data-phase={phase ?? 'none'}
      style={{ position: 'relative', display: 'inline-flex', flexDirection: 'column', gap: 4 }}
    >
      <ChessboardProvider
        options={{
          position: placement,
          boardOrientation: orientation,
          chessboardRows: rows,
          chessboardColumns: cols,
          squareStyles,
          allowDragging: canMove,
          allowDrawingArrows: false,
          canDragPiece,
          onPieceDrop: handlePieceDrop,
          onSquareClick: handleSquareClick,
          onMouseOverSquare: handleMouseOver,
          onMouseOutSquare: handleMouseOut,
          ...(pieces ? { pieces } : {}),
        }}
      >
        <Chessboard />
      </ChessboardProvider>
    </div>
  )
}

export default RbcBoard
