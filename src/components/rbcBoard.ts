/**
 * Pure helpers for the Reconnaissance Blind Chess (RBC) fog board.
 *
 * RBC is an imperfect-information variant: the server sends each player a
 * redacted `RbcView` carrying only a one-sided FEN (their own pieces), their own
 * latest 3×3 sense result, and turn/phase metadata — never the opponent's
 * positions. These helpers turn that redacted data into what the presentational
 * {@link RbcBoard} needs: the piece placement to render (own pieces plus the few
 * enemy pieces a sense revealed), the set of squares the player actually knows
 * (everything else is fog), and the 3×3 window geometry for sensing.
 *
 * They are kept here (no React) so they can be unit-tested and imported freely.
 */

import { deriveBoardDimensions } from './boardGeometry'

/** The phase a player's turn is in: sense first, then move. Mirrors `TurnPhase`. */
export type RbcPhase = 'sense' | 'move'

/** One square of a sense result: a square and the FEN piece letter on it (or null). */
export interface RbcSensedSquare {
  square: string
  /** FEN piece char (e.g. `"P"`, `"n"`), or `null` for an empty square. */
  piece: string | null
}

/** The result of a player's most recent sense, as carried in `RbcView.last_sense`. */
export interface RbcSenseSnapshot {
  center: string
  squares: RbcSensedSquare[]
}

/** Build an algebraic square name from a 0-based file index and 1-based rank. */
function squareName(fileIndex: number, rank: number): string {
  return String.fromCharCode(97 + fileIndex) + rank
}

/**
 * Parse an algebraic square into a 0-based file index and 1-based rank, or
 * `null` if it is not a single-letter-file square (RBC boards are 8×8, so files
 * are `a`–`h`).
 */
export function parseSquare(square: string): { file: number; rank: number } | null {
  const m = /^([a-z])([0-9]+)$/.exec(square)
  if (!m) return null
  return { file: m[1].charCodeAt(0) - 97, rank: Number.parseInt(m[2], 10) }
}

/**
 * Map a FEN piece-placement field (the one-sided `own_fen`, whose leading field
 * is all that is used) to a lookup of square → FEN piece letter. Empty-run
 * digits and modifier characters are handled so only occupied squares appear.
 */
export function placementPieceMap(fen: string): Map<string, string> {
  const placement = fen.split(/\s+/)[0] ?? ''
  const ranks = placement.split('/').filter((r) => r.length > 0)
  const rows = ranks.length
  const map = new Map<string, string>()
  ranks.forEach((rankStr, rowIndex) => {
    const rank = rows - rowIndex
    let file = 0
    for (let i = 0; i < rankStr.length; ) {
      const ch = rankStr[i]
      if (ch >= '0' && ch <= '9') {
        let num = ''
        while (i < rankStr.length && rankStr[i] >= '0' && rankStr[i] <= '9') num += rankStr[i++]
        file += Number.parseInt(num, 10)
      } else if (/[a-zA-Z]/.test(ch)) {
        map.set(squareName(file, rank), ch)
        file += 1
        i += 1
      } else {
        // Modifier marker (+, *, =, ~) — does not occupy a square.
        i += 1
      }
    }
  })
  return map
}

/** Every square of a `rows` × `cols` board, in file-ascending, rank-ascending order. */
export function allSquares(rows: number, cols: number): string[] {
  const out: string[] = []
  for (let rank = 1; rank <= rows; rank += 1) {
    for (let file = 0; file < cols; file += 1) out.push(squareName(file, rank))
  }
  return out
}

/**
 * The squares of the 3×3 sense window centred on `center`, clamped to the board.
 * The centre square is what the player submits; the window is only for display.
 */
export function senseWindow(center: string, rows: number, cols: number): string[] {
  const p = parseSquare(center)
  if (!p) return []
  const out: string[] = []
  for (let df = -1; df <= 1; df += 1) {
    for (let dr = -1; dr <= 1; dr += 1) {
      const file = p.file + df
      const rank = p.rank + dr
      if (file >= 0 && file < cols && rank >= 1 && rank <= rows) out.push(squareName(file, rank))
    }
  }
  return out
}

/**
 * The squares the requesting player actually knows about: those holding one of
 * their own pieces, plus every square inside their latest sense window (whether
 * or not it revealed a piece). Everything else on the board is fog.
 */
export function knownSquares(ownFen: string, sense: RbcSenseSnapshot | null): Set<string> {
  const set = new Set<string>(placementPieceMap(ownFen).keys())
  if (sense) for (const s of sense.squares) set.add(s.square)
  return set
}

/**
 * Merge the player's own one-sided placement with the pieces their latest sense
 * revealed, producing a FEN piece-placement string to hand to the renderer. A
 * sensed empty square clears whatever the one-sided FEN showed there (it never
 * does — the one-sided FEN only holds own pieces — but the overlay is applied
 * uniformly). The board is rendered from this proven placement-string path, the
 * same one the standard {@link Board} uses.
 */
export function buildRbcPlacement(ownFen: string, sense: RbcSenseSnapshot | null): string {
  const placement = ownFen.split(/\s+/)[0] ?? ''
  const { rows, cols } = deriveBoardDimensions(ownFen)
  const ranks = placement.split('/').filter((r) => r.length > 0)

  const grid: (string | null)[][] = ranks.map((rankStr) => {
    const row: (string | null)[] = []
    for (let i = 0; i < rankStr.length; ) {
      const ch = rankStr[i]
      if (ch >= '0' && ch <= '9') {
        let num = ''
        while (i < rankStr.length && rankStr[i] >= '0' && rankStr[i] <= '9') num += rankStr[i++]
        for (let k = 0; k < Number.parseInt(num, 10); k += 1) row.push(null)
      } else if (/[a-zA-Z]/.test(ch)) {
        row.push(ch)
        i += 1
      } else {
        i += 1
      }
    }
    while (row.length < cols) row.push(null)
    return row
  })

  if (sense) {
    for (const s of sense.squares) {
      const p = parseSquare(s.square)
      if (!p) continue
      const rowIndex = rows - p.rank
      if (rowIndex < 0 || rowIndex >= grid.length || p.file < 0 || p.file >= cols) continue
      grid[rowIndex][p.file] = s.piece ?? null
    }
  }

  return grid
    .map((row) => {
      let out = ''
      let empty = 0
      for (const cell of row) {
        if (cell === null) {
          empty += 1
        } else {
          if (empty > 0) {
            out += empty
            empty = 0
          }
          out += cell
        }
      }
      if (empty > 0) out += empty
      return out
    })
    .join('/')
}

/**
 * The UCI a from→to move should submit, appending a queen-promotion suffix when
 * one of the player's own pawns reaches the far rank. RBC carries no legal-move
 * list (it would leak hidden information), so the client cannot offer a
 * server-derived promotion menu; queen is the near-universal RBC choice and is
 * always a legal promotion target.
 */
export function moveUci(ownFen: string, from: string, to: string): string {
  const letter = placementPieceMap(ownFen).get(from)
  const target = parseSquare(to)
  if (!letter || !target || letter.toUpperCase() !== 'P') return from + to
  const { rows } = deriveBoardDimensions(ownFen)
  const isWhite = letter === letter.toUpperCase()
  const promotesOn = isWhite ? rows : 1
  return target.rank === promotesOn ? `${from}${to}q` : from + to
}
