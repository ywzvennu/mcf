/**
 * Pure helpers for the presentational Board: parsing server UCI moves and
 * deriving board geometry / hand (pocket) contents from a FEN.  Kept in a
 * standalone module (no React component exports) so they can be unit-tested and
 * imported freely.
 */

/**
 * A parsed UCI move.  For an ordinary board move `from`/`to` are algebraic
 * squares (file letters + rank digits, e.g. `"e2"`, `"a10"`, `"i9"`) and `promo`
 * is the promotion piece token when present.  For a hand **drop** (`"P@e4"`,
 * `"+S@b1"`) `from` and `to` are both the target square and `drop` is the role
 * token being dropped; `promo` is `null`.
 */
export interface ParsedUci {
  from: string
  to: string
  promo: string | null
  /** Role token for a drop move (e.g. `"P"`, `"+S"`); `null` for board moves. */
  drop: string | null
}

// A normal board move: from-file(s) + from-rank + to-file(s) + to-rank +
// optional promotion token.  Files are lower-case letters and ranks are digits,
// so multi-letter files and multi-digit ranks (rank 10+) parse correctly.  The
// promotion token allows the `+`/`*`/`=` prefixes mcr uses for shogi/fairy
// promotions (e.g. `"7g7f+p"`), not just the chess `q`/`r`/`b`/`n`.
const UCI_RE = /^([a-z]+)([0-9]+)([a-z]+)([0-9]+)([+*=]*[a-z])?$/

// A hand drop: `{ROLE}@{square}`, e.g. `"P@e4"`, `"N@f3"`, or a promoted-form
// shogi drop `"+S@b1"`.  The role token is everything before the `@`.
const DROP_RE = /^([^@]+)@([a-z]+[0-9]+)$/

/**
 * Parse a UCI string into its from/to squares and optional promotion/drop.
 *
 * Returns `null` for inputs that are neither ordinary board moves nor drops,
 * so callers can skip them without crashing and still render the position.
 */
export function parseUci(uci: string): ParsedUci | null {
  const drop = DROP_RE.exec(uci)
  if (drop) {
    const square = drop[2]
    return { from: square, to: square, promo: null, drop: drop[1] }
  }
  const m = UCI_RE.exec(uci)
  if (!m) return null
  return {
    from: m[1] + m[2],
    to: m[3] + m[4],
    promo: m[5] ?? null,
    drop: null,
  }
}

/**
 * The distinct promotion tokens available for a `from`→`to` move, in the order
 * they first appear in `legalMoves`.  Derived from the server's legal moves
 * rather than hard-coded, so a variant that promotes to a different set of
 * pieces (or offers a single shogi-style promotion) is handled correctly.
 */
export function promotionOptions(from: string, to: string, legalMoves: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const uci of legalMoves) {
    const parsed = parseUci(uci)
    if (
      parsed !== null &&
      parsed.drop === null &&
      parsed.promo !== null &&
      parsed.from === from &&
      parsed.to === to &&
      !seen.has(parsed.promo)
    ) {
      seen.add(parsed.promo)
      out.push(parsed.promo)
    }
  }
  return out
}

/**
 * True when a plain, non-promoting move for `from`→`to` is legal.  Used to offer
 * a "don't promote" choice for variants (e.g. shogi) where promotion is
 * optional; in chess a pawn reaching the last rank has no such move.
 */
export function hasNonPromotingMove(from: string, to: string, legalMoves: string[]): boolean {
  return legalMoves.some((uci) => {
    const parsed = parseUci(uci)
    return (
      parsed !== null &&
      parsed.drop === null &&
      parsed.promo === null &&
      parsed.from === from &&
      parsed.to === to
    )
  })
}

/**
 * Return true when moving from `from` to `to` requires choosing a promotion,
 * i.e. at least one legal move for that pair carries a promotion token.
 */
export function isPromotion(from: string, to: string, legalMoves: string[]): boolean {
  return promotionOptions(from, to, legalMoves).length > 0
}

// ── Hand / pocket ──────────────────────────────────────────────────────────

/** One kind of held piece and how many of it are in hand. */
export interface PocketPiece {
  /** Upper-case role letter (e.g. `"P"`, `"N"`), colour-independent. */
  role: string
  count: number
}

/** The pieces each side holds in hand, in FEN (role) order. */
export interface PocketContents {
  white: PocketPiece[]
  black: PocketPiece[]
}

/** The colour prefix mcr uses for `board_width`/hand pieces of each side. */
export type PieceColor = 'white' | 'black'

/**
 * mcr marks a promoted shogi piece with a `+` prefix on its FEN letter (e.g.
 * `"+R"` for a Dragon King), but react-chessboard keys every piece by a single
 * character.  We fold each promoted role onto a spare letter — one unused by
 * shogi's own placement (`P L N S G K R B`) — so the renderer can key a distinct
 * promoted glyph off it.  Base role letter → spare render letter.
 */
export const SHOGI_PROMOTED_LETTERS: Record<string, string> = {
  R: 'D', // Dragon King (+R)
  B: 'H', // Dragon Horse (+B)
  S: 'E', // promoted Silver (+S)
  N: 'Y', // promoted Knight (+N)
  L: 'T', // promoted Lance (+L)
  P: 'Z', // Tokin (+P)
}

/**
 * Reduce a drop role token to its base upper-case letter, dropping any
 * `+`/`*`/`=`/`~` modifier prefix (e.g. `"+S"` → `"S"`).  This is the key both
 * the pocket UI and the legal-drop map share, so a held piece lines up with the
 * legal drops the server lists for it.
 */
export function dropBaseRole(token: string): string {
  const letter = token.replace(/[^A-Za-z]/g, '')
  return letter.toUpperCase()
}

/**
 * Parse the hand (pocket) from a FEN's trailing `[...]` placement suffix.
 *
 * Upper-case letters are White's held pieces, lower-case are Black's, each
 * repeated by count (e.g. `"[PPNbn]"` → White holds 2 pawns + 1 knight, Black a
 * bishop + a knight).  Modifier characters (`+`/`*`/`=`/`~`) are ignored so the
 * base role is counted.  Returns empty hands when the FEN has no pocket.
 */
export function parsePocket(fen: string): PocketContents {
  const placement = fen.split(/\s+/)[0] ?? ''
  const match = placement.match(/\[([^\]]*)\]/)
  if (!match) return { white: [], black: [] }

  const order: Record<PieceColor, string[]> = { white: [], black: [] }
  const counts: Record<PieceColor, Map<string, number>> = { white: new Map(), black: new Map() }

  for (const ch of match[1]) {
    if (!/[A-Za-z]/.test(ch)) continue // skip modifier markers (+, *, =, ~)
    const color: PieceColor = ch === ch.toLowerCase() ? 'black' : 'white'
    const role = ch.toUpperCase()
    const map = counts[color]
    if (!map.has(role)) order[color].push(role)
    map.set(role, (map.get(role) ?? 0) + 1)
  }

  const toList = (color: PieceColor): PocketPiece[] =>
    order[color].map((role) => ({ role, count: counts[color].get(role) ?? 0 }))

  return { white: toList('white'), black: toList('black') }
}

/** True when the position is a hand variant (its FEN carries a `[...]` pocket). */
export function hasHand(fen: string): boolean {
  const placement = fen.split(/\s+/)[0] ?? ''
  return placement.includes('[')
}

/** Side to move from a FEN's active-colour field, or `null` if absent. */
export function sideToMoveFromFen(fen: string): PieceColor | null {
  const field = fen.split(/\s+/)[1]
  if (field === 'w') return 'white'
  if (field === 'b') return 'black'
  return null
}

/**
 * The board placement to hand to react-chessboard's renderer: the FEN's
 * piece-placement field with the `[...]` pocket and the promotion markers
 * (`+`/`*`/`=`/`~`) stripped, so its char-by-char parser sees one clean letter
 * per square.
 *
 * For the `"shogi"` family a promoted piece (`+X`) is instead rewritten to its
 * spare render letter (see {@link SHOGI_PROMOTED_LETTERS}), case-preserved, so
 * the board can show a distinct promoted glyph rather than the base one.  Every
 * other family (and any unrecognised promotion) falls back to the base letter.
 */
export function boardPlacementForRender(fen: string, family?: string | null): string {
  const placement = (fen.split(/\s+/)[0] ?? '').replace(/\[[^\]]*\]/g, '')
  if (family === 'shogi') {
    const substituted = placement.replace(/\+([A-Za-z])/g, (_match, ch: string) => {
      const spare = SHOGI_PROMOTED_LETTERS[ch.toUpperCase()]
      if (!spare) return ch
      return ch === ch.toLowerCase() ? spare.toLowerCase() : spare
    })
    return substituted.replace(/[+*=~]/g, '')
  }
  return placement.replace(/[+*=~]/g, '')
}

/** The distinct upper-case piece letters present in a rendered board placement. */
export function boardPieceLetters(fen: string, family?: string | null): string[] {
  const placement = boardPlacementForRender(fen, family)
  const out = new Set<string>()
  for (const ch of placement) {
    if (/[A-Za-z]/.test(ch)) out.add(ch.toUpperCase())
  }
  return [...out]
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
