/**
 * Piece-set resolution for the Board.
 *
 * react-chessboard ships Staunton glyphs for the twelve standard pieces only
 * (`wP`…`bK`).  A variant FEN can contain any letter (xiangqi cannon `C`, shogi
 * lance `L`, fairy chancellor `C`, …); handing such a `pieceType` to
 * react-chessboard with no renderer would crash, so we must always supply a
 * renderer for every letter the position uses.
 *
 * mcs now surfaces a coarse `family` taxonomy on `GET /variants`
 * (`VariantDto.family`, sourced from mcr#611), so the Board can pick a
 * recognizable piece set per family:
 *
 * - `"xiangqi"` → coloured discs carrying the correct Chinese character per role
 *   (red pieces red, black pieces black).
 * - `"shogi"`   → kanji tiles (pentagons) oriented by side, with distinct
 *   crimson glyphs for the promoted (`+`-prefixed) forms.
 * - everything else (`"chess"`, `"capablanca"`, `"makruk"`, `"fairy"`, `null`) →
 *   Staunton for the standard six and a generic, always-correct lettered token
 *   for every other piece.  Bespoke glyphs for Capablanca / fairy / makruk
 *   pieces are out of scope, and `"janggi"` stays on the generic fallback too:
 *   its roles match xiangqi but its generals differ (楚 / 漢, not 帥 / 將), so
 *   reusing the xiangqi characters would ship a wrong glyph for the key piece.
 *
 * The role → FEN-letter mappings below are taken from mcr's **own** FEN dialect
 * (which avoids `a n b p`, already taken elsewhere) — verified against the
 * confirmed starting placements in `mcr/src/geometry/variants/{xiangqi,shogi}.rs`.
 */

// This module builds react-chessboard piece renderers (factory functions), not
// component exports, so the fast-refresh "only export components" rule does not
// apply here.
/* eslint-disable react/only-export-components */
import type { JSX } from 'react'
import { defaultPieces } from 'react-chessboard'
import { SHOGI_PROMOTED_LETTERS, type PieceColor } from './boardGeometry'

/** react-chessboard's PieceRenderObject shape (kept local to avoid deep imports). */
export type PieceRenderers = Record<
  string,
  (props?: { fill?: string; square?: string; svgStyle?: React.CSSProperties }) => JSX.Element
>

/** The six roles react-chessboard already renders as Staunton glyphs. */
const STANDARD_ROLES = new Set(['P', 'N', 'B', 'R', 'Q', 'K'])

/** A serif stack with common CJK faces, so the glyph characters render cleanly. */
const CJK_FONT =
  "'Hiragino Mincho ProN', 'Yu Mincho', 'Noto Serif CJK JP', 'Noto Serif CJK SC', 'MS Mincho', 'SimSun', serif"

/** A react-chessboard `pieceType` (e.g. `"wP"`, `"bC"`) for a colour + role. */
export function pieceTypeOf(color: PieceColor, role: string): string {
  return (color === 'white' ? 'w' : 'b') + role.toUpperCase()
}

// ── Generic fallback ──────────────────────────────────────────────────────────

/**
 * A generic, colour-coded lettered token for a non-standard piece.  Reads
 * clearly for any fairy/large-board piece and is never "wrong" — the fallback
 * for families (and roles) that carry no bespoke glyph set.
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

// ── Xiangqi ────────────────────────────────────────────────────────────────────

/**
 * mcr's Xiangqi FEN letters → the standard Chinese-chess characters, red (White,
 * upper-case) vs black (lower-case).  Letters are mcr's dialect (advisor `u`,
 * horse `j`, elephant `o`, soldier `z`; general `k`, chariot `r`, cannon `c`),
 * verified against `XIANGQI_START_PLACEMENT` in mcr.
 */
const XIANGQI_CHARS: Record<string, { red: string; black: string }> = {
  K: { red: '帥', black: '將' }, // General
  U: { red: '仕', black: '士' }, // Advisor
  O: { red: '相', black: '象' }, // Elephant
  J: { red: '傌', black: '馬' }, // Horse
  R: { red: '俥', black: '車' }, // Chariot
  C: { red: '炮', black: '砲' }, // Cannon
  Z: { red: '兵', black: '卒' }, // Soldier
}

/** A xiangqi disc: an ivory circle with a coloured ring and the role's character. */
function xiangqiGlyph(color: PieceColor, char: string): PieceRenderers[string] {
  const ink = color === 'white' ? '#b02a1e' : '#20242b'
  const XiangqiPiece = () => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45" width="100%" height="100%">
      <circle cx={22.5} cy={22.5} r={19} fill="#f3e7c4" stroke={ink} strokeWidth={1.5} />
      <circle cx={22.5} cy={22.5} r={15.5} fill="none" stroke={ink} strokeWidth={1} />
      <text
        x={22.5}
        y={23.5}
        fill={ink}
        fontSize={23}
        fontFamily={CJK_FONT}
        textAnchor="middle"
        dominantBaseline="central"
      >
        {char}
      </text>
    </svg>
  )
  return XiangqiPiece
}

/** Build the full xiangqi renderer map for every role the position needs. */
function buildXiangqiRenderers(roles: Set<string>): PieceRenderers {
  const pieces: PieceRenderers = {}
  const colors: PieceColor[] = ['white', 'black']
  for (const role of roles) {
    const entry = XIANGQI_CHARS[role]
    for (const color of colors) {
      const key = pieceTypeOf(color, role)
      pieces[key] = entry
        ? xiangqiGlyph(color, color === 'white' ? entry.red : entry.black)
        : genericGlyph(color, role)
    }
  }
  return pieces
}

// ── Shogi ───────────────────────────────────────────────────────────────────

/**
 * mcr's Shogi FEN letters → kanji.  Standard six/eight roles plus the promoted
 * forms, keyed by the *base* role letter (mcr marks a promoted piece with a `+`
 * prefix, which {@link SHOGI_PROMOTED_LETTERS} folds onto a spare render letter).
 * Verified against `SHOGI_PLACEMENT` and the piece table in mcr's shogi module.
 */
const SHOGI_BASE_CHARS: Record<string, string> = {
  R: '飛', // Rook
  B: '角', // Bishop
  G: '金', // Gold general
  S: '銀', // Silver general
  N: '桂', // Knight
  L: '香', // Lance
  P: '歩', // Pawn
}
const SHOGI_PROMOTED_CHARS: Record<string, string> = {
  R: '龍', // Dragon King (+R)
  B: '馬', // Dragon Horse (+B)
  S: '全', // promoted Silver (+S)
  N: '圭', // promoted Knight (+N)
  L: '杏', // promoted Lance (+L)
  P: 'と', // Tokin (+P)
}

/** Spare render letter → base role, the inverse of {@link SHOGI_PROMOTED_LETTERS}. */
const SHOGI_SPARE_TO_ROLE: Record<string, string> = Object.fromEntries(
  Object.entries(SHOGI_PROMOTED_LETTERS).map(([role, spare]) => [spare, role]),
)

/**
 * A shogi tile: a pentagon (point toward the far side) carrying the piece's
 * kanji.  Black's tiles are rotated 180° (a simple by-side orientation — the
 * two players' pieces face each other), and promoted glyphs are crimson.
 */
function shogiGlyph(color: PieceColor, char: string, promoted: boolean): PieceRenderers[string] {
  const ink = promoted ? '#b02a1e' : '#2a1d0a'
  const transform = color === 'black' ? 'rotate(180 22.5 22.5)' : undefined
  const ShogiPiece = () => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45" width="100%" height="100%">
      <g transform={transform}>
        <polygon
          points="22.5,4 34,11 33,41 12,41 11,11"
          fill="#f0d9a8"
          stroke="#5a4325"
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
        <text
          x={22.5}
          y={25}
          fill={ink}
          fontSize={19}
          fontFamily={CJK_FONT}
          textAnchor="middle"
          dominantBaseline="central"
        >
          {char}
        </text>
      </g>
    </svg>
  )
  return ShogiPiece
}

/** The kanji for a shogi King, distinguished by side (王 White / 玉 Black). */
function shogiKing(color: PieceColor): string {
  return color === 'white' ? '王' : '玉'
}

/** Build the full shogi renderer map for every role the position needs. */
function buildShogiRenderers(roles: Set<string>): PieceRenderers {
  const pieces: PieceRenderers = {}
  const colors: PieceColor[] = ['white', 'black']
  for (const role of roles) {
    const promotedRole = SHOGI_SPARE_TO_ROLE[role]
    for (const color of colors) {
      const key = pieceTypeOf(color, role)
      if (role === 'K') {
        pieces[key] = shogiGlyph(color, shogiKing(color), false)
      } else if (SHOGI_BASE_CHARS[role]) {
        pieces[key] = shogiGlyph(color, SHOGI_BASE_CHARS[role], false)
      } else if (promotedRole) {
        pieces[key] = shogiGlyph(color, SHOGI_PROMOTED_CHARS[promotedRole], true)
      } else {
        pieces[key] = genericGlyph(color, role)
      }
    }
  }
  return pieces
}

// ── Entry point ───────────────────────────────────────────────────────────────

/**
 * Build the renderer map for every piece the position needs — the board letters
 * plus any held (pocket) letters — keyed by the variant's `family`.
 *
 * - `"xiangqi"` and `"shogi"` always return a full map with the family's bespoke
 *   glyphs (unknown letters fall back to the generic lettered token).
 * - Every other family (including `undefined` / `null`) keeps the original
 *   behaviour: `undefined` when the set is entirely standard (so ordinary chess
 *   uses react-chessboard's own default pieces), otherwise Staunton for the
 *   standard six and the generic lettered token for everything else.
 */
export function buildPieceRenderers(
  letters: Iterable<string>,
  family?: string | null,
): PieceRenderers | undefined {
  const roles = new Set<string>()
  for (const l of letters) roles.add(l.toUpperCase())

  if (family === 'xiangqi') return buildXiangqiRenderers(roles)
  if (family === 'shogi') return buildShogiRenderers(roles)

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
