/**
 * Pure helpers for the presentational Board: parsing server UCI moves and
 * deriving board geometry from a FEN.  Kept in a standalone module (no React
 * component exports) so they can be unit-tested and imported freely.
 */

/**
 * A parsed board move: `from`/`to` are algebraic squares (file letters + rank
 * digits, e.g. `"e2"`, `"a10"`, `"i9"`) and `promo` is the promotion piece when
 * present.
 */
export interface ParsedUci {
  from: string
  to: string
  promo: string | null
}

// A normal board move: from-file(s) + from-rank + to-file(s) + to-rank +
// optional promotion piece.  Files are lower-case letters and ranks are digits,
// so multi-letter files and multi-digit ranks (rank 10+) parse correctly.
const UCI_RE = /^([a-z]+)([0-9]+)([a-z]+)([0-9]+)([a-z])?$/

/**
 * Parse a UCI string into its from/to squares and optional promotion piece.
 *
 * Returns `null` for inputs that are not ordinary board moves — notably drop
 * moves such as `"P@e4"` (handled in a later milestone) — so callers can skip
 * them without crashing and still render the position.
 */
export function parseUci(uci: string): ParsedUci | null {
  const m = UCI_RE.exec(uci)
  if (!m) return null
  return {
    from: m[1] + m[2],
    to: m[3] + m[4],
    promo: m[5] ?? null,
  }
}

/**
 * Return true when moving a piece from `from` to `to` is a pawn promotion
 * according to the legal-move list.  We detect it by the presence of a
 * promotion suffix in any legal move that shares the same from/to pair.
 */
export function isPromotion(from: string, to: string, legalMoves: string[]): boolean {
  return legalMoves.some((m) => {
    const parsed = parseUci(m)
    return parsed !== null && parsed.promo !== null && parsed.from === from && parsed.to === to
  })
}

/**
 * Derive the board geometry (rows × columns) from a FEN's piece-placement
 * field.  This is self-contained and always matches what is actually on the
 * board: the number of `/`-separated ranks is the height, and expanding the
 * first rank's run-length digits gives the width.
 *
 * Handles multi-digit empty runs (e.g. `"10"` on a 10-wide board), pocket
 * suffixes (`[...]`, Crazyhouse) and piece modifiers (`+`/`~`, shogi/Crazyhouse
 * promotions), none of which occupy a square.  Falls back to 8×8 for an empty
 * or unparseable FEN.
 */
export function deriveBoardDimensions(fen: string): { rows: number; cols: number } {
  const placement = (fen.split(/\s+/)[0] ?? '').replace(/\[.*?\]/g, '')
  const ranks = placement.split('/').filter((r) => r.length > 0)
  const rows = ranks.length

  let cols = 0
  const first = ranks[0] ?? ''
  for (let i = 0; i < first.length; ) {
    const ch = first[i]
    if (ch >= '0' && ch <= '9') {
      let num = ''
      while (i < first.length && first[i] >= '0' && first[i] <= '9') num += first[i++]
      cols += Number.parseInt(num, 10)
    } else if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) {
      cols += 1
      i++
    } else {
      // Modifiers such as '+' (shogi promotion) or '~' (Crazyhouse) prefix or
      // suffix a piece and do not occupy a square of their own.
      i++
    }
  }

  if (rows <= 0 || cols <= 0) return { rows: 8, cols: 8 }
  return { rows, cols }
}
