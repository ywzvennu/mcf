/**
 * Piece-set resolution for the Board.
 *
 * react-chessboard ships Staunton glyphs for the twelve standard pieces only
 * (`wP`…`bK`).  A variant FEN can contain any letter (xiangqi cannon `C`, shogi
 * lance `L`, fairy chancellor `C`, …); handing such a `pieceType` to
 * react-chessboard with no renderer would crash, so we must always supply a
 * renderer for every letter the position uses.
 *
 * mcr's `/variants` does **not** expose a piece-set / family taxonomy yet
 * (`VariantDto.family` is always `null` — a known mcr seam gap tracked
 * separately), so there is no reliable, API-driven way to pick bespoke xiangqi
 * discs or shogi kanji per variant.  Rather than risk shipping *wrong* glyphs,
 * we keep the standard six on their Staunton glyphs and render every other
 * piece with a generic, always-correct lettered token (a colour-coded disc
 * carrying the piece's letter).  When the mcr taxonomy lands, family-specific
 * renderers can be slotted in here without touching the Board.
 */

// This module builds react-chessboard piece renderers (factory functions), not
// component exports, so the fast-refresh "only export components" rule does not
// apply here.
/* eslint-disable react/only-export-components */
import type { JSX } from 'react'
import { defaultPieces } from 'react-chessboard'
import type { PieceColor } from './boardGeometry'

/** react-chessboard's PieceRenderObject shape (kept local to avoid deep imports). */
export type PieceRenderers = Record<
  string,
  (props?: { fill?: string; square?: string; svgStyle?: React.CSSProperties }) => JSX.Element
>

/** The six roles react-chessboard already renders as Staunton glyphs. */
const STANDARD_ROLES = new Set(['P', 'N', 'B', 'R', 'Q', 'K'])

/** A react-chessboard `pieceType` (e.g. `"wP"`, `"bC"`) for a colour + role. */
export function pieceTypeOf(color: PieceColor, role: string): string {
  return (color === 'white' ? 'w' : 'b') + role.toUpperCase()
}

/**
 * A generic, colour-coded lettered token for a non-standard piece.  Reads
 * clearly for any fairy/large-board piece and is never "wrong" — the deliberate
 * Staunton-fallback choice while mcr carries no piece-set taxonomy.
 */
function genericGlyph(color: PieceColor, role: string): PieceRenderers[string] {
  const isWhite = color === 'white'
  const disc = isWhite ? '#f4f4f5' : '#2b2b31'
  const ink = isWhite ? '#2b2b31' : '#f4f4f5'
  const letter = role.toUpperCase().slice(0, 2)
  const GenericPiece = () => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45" width="100%" height="100%">
      <circle cx={22.5} cy={22.5} r={17} fill={disc} stroke={ink} strokeWidth={2} />
      <text
        x={22.5}
        y={22.5}
        fill={ink}
        fontSize={letter.length > 1 ? 16 : 22}
        fontWeight={700}
        fontFamily="system-ui, sans-serif"
        textAnchor="middle"
        dominantBaseline="central"
      >
        {letter}
      </text>
    </svg>
  )
  return GenericPiece
}

/**
 * Build the renderer map for every piece the position needs — the board letters
 * plus any held (pocket) letters.  Returns `undefined` when the set is entirely
 * standard, so ordinary chess falls through to react-chessboard's own default
 * pieces unchanged.  Otherwise the standard six keep their Staunton glyphs and
 * every other letter gets the generic lettered token, in both colours.
 */
export function buildPieceRenderers(letters: Iterable<string>): PieceRenderers | undefined {
  const roles = new Set<string>()
  for (const l of letters) roles.add(l.toUpperCase())

  const hasNonStandard = [...roles].some((r) => !STANDARD_ROLES.has(r))
  if (!hasNonStandard) return undefined

  const pieces: PieceRenderers = {}
  const colors: PieceColor[] = ['white', 'black']
  for (const role of roles) {
    for (const color of colors) {
      const key = pieceTypeOf(color, role)
      if (STANDARD_ROLES.has(role)) {
        // Reuse react-chessboard's own Staunton glyph for standard pieces.
        pieces[key] = (defaultPieces as PieceRenderers)[key]
      } else {
        pieces[key] = genericGlyph(color, role)
      }
    }
  }
  return pieces
}
