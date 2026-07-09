/**
 * Unit tests for the board move/geometry helpers.
 *
 * These cover the generalized UCI parser (multi-character files, multi-digit
 * ranks, drops, fairy promotion tokens), the FEN-derived board dimensions used
 * to render non-8×8 variants, and the hand (pocket) parsing/derivation used by
 * the drop UI.
 */

import { describe, expect, it } from 'vitest'
import {
  boardPlacementForRender,
  deriveBoardDimensions,
  dropBaseRole,
  hasHand,
  hasNonPromotingMove,
  parsePocket,
  parseUci,
  promotionOptions,
  sideToMoveFromFen,
} from './boardGeometry'

describe('parseUci', () => {
  it('parses an ordinary two-character-square move', () => {
    expect(parseUci('e2e4')).toEqual({ from: 'e2', to: 'e4', promo: null, drop: null })
  })

  it('parses a promotion move', () => {
    expect(parseUci('e7e8q')).toEqual({ from: 'e7', to: 'e8', promo: 'q', drop: null })
  })

  it('parses a move onto rank 10 (multi-digit rank)', () => {
    expect(parseUci('e10e9')).toEqual({ from: 'e10', to: 'e9', promo: null, drop: null })
    expect(parseUci('a9a10')).toEqual({ from: 'a9', to: 'a10', promo: null, drop: null })
  })

  it('parses a promotion onto a multi-digit rank', () => {
    expect(parseUci('a9a10q')).toEqual({ from: 'a9', to: 'a10', promo: 'q', drop: null })
  })

  it('parses files past h (wide boards)', () => {
    expect(parseUci('i1i9')).toEqual({ from: 'i1', to: 'i9', promo: null, drop: null })
  })

  it('parses a fairy/shogi promotion token with a prefix', () => {
    // mcr renders squares as file-letter + rank-digit even for shogi, and a
    // fairy promotion carries a `+`/`*`/`=` prefix on its role letter.
    expect(parseUci('c7c8+q')).toEqual({ from: 'c7', to: 'c8', promo: '+q', drop: null })
  })

  it('parses a drop move as a drop (target square, drop role)', () => {
    expect(parseUci('P@e4')).toEqual({ from: 'e4', to: 'e4', promo: null, drop: 'P' })
  })

  it('round-trips a drop UCI through parseUci', () => {
    const uci = 'N@f3'
    const parsed = parseUci(uci)
    expect(parsed).not.toBeNull()
    expect(`${parsed!.drop}@${parsed!.to}`).toBe(uci)
  })

  it('parses a promoted-form drop onto a multi-digit rank', () => {
    expect(parseUci('+S@b10')).toEqual({ from: 'b10', to: 'b10', promo: null, drop: '+S' })
  })

  it('returns null for empty or garbage input', () => {
    expect(parseUci('')).toBeNull()
    expect(parseUci('xyz')).toBeNull()
  })
})

describe('promotionOptions', () => {
  it('derives the standard four options in list order', () => {
    const legal = ['e7e8q', 'e7e8r', 'e7e8b', 'e7e8n', 'e1e2']
    expect(promotionOptions('e7', 'e8', legal)).toEqual(['q', 'r', 'b', 'n'])
  })

  it('derives exactly the offered targets when there are only two', () => {
    // A variant (or position) where a pawn may promote only to a queen or knight.
    const legal = ['e7e8q', 'e7e8n', 'a2a3']
    expect(promotionOptions('e7', 'e8', legal)).toEqual(['q', 'n'])
  })

  it('returns no options for a non-promoting from/to', () => {
    expect(promotionOptions('e2', 'e4', ['e2e4'])).toEqual([])
  })

  it('detects an optional (shogi-style) promotion via a plain move', () => {
    const legal = ['c7c8', 'c7c8+q']
    expect(promotionOptions('c7', 'c8', legal)).toEqual(['+q'])
    expect(hasNonPromotingMove('c7', 'c8', legal)).toBe(true)
  })

  it('reports no plain move for a forced chess promotion', () => {
    expect(hasNonPromotingMove('e7', 'e8', ['e7e8q', 'e7e8r'])).toBe(false)
  })
})

describe('parsePocket', () => {
  it('returns empty hands when the FEN has no pocket', () => {
    expect(parsePocket('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toEqual({
      white: [],
      black: [],
    })
  })

  it('parses counts per piece per colour from a crazyhouse pocket', () => {
    // White holds 2 pawns + 1 knight; Black holds a bishop + a knight.
    const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[PPNbn] w KQkq - 0 1'
    expect(parsePocket(fen)).toEqual({
      white: [
        { role: 'P', count: 2 },
        { role: 'N', count: 1 },
      ],
      black: [
        { role: 'B', count: 1 },
        { role: 'N', count: 1 },
      ],
    })
  })

  it('parses an empty crazyhouse pocket', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[] w KQkq - 0 1'
    expect(parsePocket(fen)).toEqual({ white: [], black: [] })
  })

  it('ignores modifier markers in the pocket', () => {
    // A promoted-form held piece token still counts under its base role.
    const fen = '8/8/8/8/8/8/8/8[+Sp] b - - 0 1'
    expect(parsePocket(fen)).toEqual({
      white: [{ role: 'S', count: 1 }],
      black: [{ role: 'P', count: 1 }],
    })
  })
})

describe('hasHand / sideToMoveFromFen / dropBaseRole', () => {
  it('detects hand variants by the pocket suffix', () => {
    expect(hasHand('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[] w - - 0 1')).toBe(true)
    expect(hasHand('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe(false)
  })

  it('reads the side to move', () => {
    expect(sideToMoveFromFen('8/8/8/8/8/8/8/8 w - - 0 1')).toBe('white')
    expect(sideToMoveFromFen('8/8/8/8/8/8/8/8 b - - 0 1')).toBe('black')
    expect(sideToMoveFromFen('8/8/8/8/8/8/8/8')).toBeNull()
  })

  it('reduces a drop role token to its base upper-case letter', () => {
    expect(dropBaseRole('P')).toBe('P')
    expect(dropBaseRole('+S')).toBe('S')
    expect(dropBaseRole('n')).toBe('N')
  })
})

describe('boardPlacementForRender', () => {
  it('strips the pocket and promotion markers, leaving one letter per square', () => {
    expect(
      boardPlacementForRender('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[PPnn] w - - 0 1'),
    ).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR')
    expect(boardPlacementForRender('Q~7/+P7 w - - 0 1')).toBe('Q7/P7')
  })

  it('folds shogi promoted pieces onto their spare letters (case preserved)', () => {
    // "+P" → tokin spare Z, "+r" → dragon spare d — so the board can key a
    // distinct promoted glyph instead of falling back to the base letter.
    expect(boardPlacementForRender('7k/+P8/8/+r8 w - - 0 1', 'shogi')).toBe('7k/Z8/8/d8')
    // Without the shogi family the markers are simply stripped (base glyph).
    expect(boardPlacementForRender('7k/+P8 w - - 0 1')).toBe('7k/P8')
  })
})

describe('deriveBoardDimensions', () => {
  it('derives 8×8 for the standard starting position', () => {
    expect(
      deriveBoardDimensions('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'),
    ).toEqual({ rows: 8, cols: 8 })
  })

  it('derives 9×10 for a Xiangqi-style board', () => {
    // 10 ranks, 9 files (empty ranks written as "9")
    const fen = 'rheakaehr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RHEAKAEHR w - - 0 1'
    expect(deriveBoardDimensions(fen)).toEqual({ rows: 10, cols: 9 })
  })

  it('handles multi-digit empty runs (10-wide board)', () => {
    expect(deriveBoardDimensions('10/10 w - - 0 1')).toEqual({ rows: 2, cols: 10 })
  })

  it('ignores Crazyhouse pocket suffixes and promotion markers', () => {
    expect(
      deriveBoardDimensions('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[QQ] w - - 0 1'),
    ).toEqual({ rows: 8, cols: 8 })
    // '~' modifies the preceding piece and must not add a square.
    expect(deriveBoardDimensions('Q~7/8 w - - 0 1')).toEqual({ rows: 2, cols: 8 })
  })

  it('ignores shogi promotion prefixes', () => {
    // "+P" is a single (promoted) piece occupying one square.
    expect(deriveBoardDimensions('+P8/9 w - - 0 1')).toEqual({ rows: 2, cols: 9 })
  })

  it('falls back to 8×8 for an empty FEN', () => {
    expect(deriveBoardDimensions('')).toEqual({ rows: 8, cols: 8 })
  })
})
