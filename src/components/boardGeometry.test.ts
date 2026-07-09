/**
 * Unit tests for the board move/geometry helpers.
 *
 * These cover the generalized UCI parser (multi-character files, multi-digit
 * ranks, drop-move safety) and the FEN-derived board dimensions used to render
 * non-8×8 variants.
 */

import { describe, expect, it } from 'vitest'
import { deriveBoardDimensions, parseUci } from './boardGeometry'

describe('parseUci', () => {
  it('parses an ordinary two-character-square move', () => {
    expect(parseUci('e2e4')).toEqual({ from: 'e2', to: 'e4', promo: null })
  })

  it('parses a promotion move', () => {
    expect(parseUci('e7e8q')).toEqual({ from: 'e7', to: 'e8', promo: 'q' })
  })

  it('parses a move onto rank 10 (multi-digit rank)', () => {
    expect(parseUci('e10e9')).toEqual({ from: 'e10', to: 'e9', promo: null })
    expect(parseUci('a9a10')).toEqual({ from: 'a9', to: 'a10', promo: null })
  })

  it('parses a promotion onto a multi-digit rank', () => {
    expect(parseUci('a9a10q')).toEqual({ from: 'a9', to: 'a10', promo: 'q' })
  })

  it('parses files past h (wide boards)', () => {
    expect(parseUci('i1i9')).toEqual({ from: 'i1', to: 'i9', promo: null })
  })

  it('returns null for a drop move without throwing', () => {
    expect(() => parseUci('P@e4')).not.toThrow()
    expect(parseUci('P@e4')).toBeNull()
  })

  it('returns null for empty or garbage input', () => {
    expect(parseUci('')).toBeNull()
    expect(parseUci('xyz')).toBeNull()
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
