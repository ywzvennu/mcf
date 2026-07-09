/**
 * Unit tests for the RBC fog-board helpers: sense-window geometry, the
 * known-squares (fog) set, and the own+sensed placement merge.
 */
import { describe, expect, it } from 'vitest'
import {
  allSquares,
  buildRbcPlacement,
  knownSquares,
  moveUci,
  parseSquare,
  placementPieceMap,
  senseWindow,
} from './rbcBoard'

// White's own one-sided FEN at the start (only White's pieces present).
const WHITE_OWN = '8/8/8/8/8/8/PPPPPPPP/RNBQKBNR'

describe('parseSquare', () => {
  it('parses file and rank', () => {
    expect(parseSquare('e4')).toEqual({ file: 4, rank: 4 })
    expect(parseSquare('a1')).toEqual({ file: 0, rank: 1 })
    expect(parseSquare('h8')).toEqual({ file: 7, rank: 8 })
  })
  it('rejects malformed squares', () => {
    expect(parseSquare('')).toBeNull()
    expect(parseSquare('4e')).toBeNull()
  })
})

describe('placementPieceMap', () => {
  it('maps every occupied square to its FEN letter', () => {
    const map = placementPieceMap(WHITE_OWN)
    expect(map.size).toBe(16)
    expect(map.get('e2')).toBe('P')
    expect(map.get('e1')).toBe('K')
    expect(map.get('a1')).toBe('R')
    expect(map.has('e4')).toBe(false)
  })
})

describe('senseWindow', () => {
  it('returns the full 3×3 window for an interior square', () => {
    const w = senseWindow('e4', 8, 8)
    expect(w).toHaveLength(9)
    expect(w).toEqual(expect.arrayContaining(['d3', 'e4', 'f5', 'd5', 'f3']))
  })
  it('clamps at a corner', () => {
    const w = senseWindow('a1', 8, 8)
    expect(w.sort()).toEqual(['a1', 'a2', 'b1', 'b2'])
  })
})

describe('allSquares', () => {
  it('enumerates every square of the board', () => {
    expect(allSquares(8, 8)).toHaveLength(64)
    expect(allSquares(8, 8)).toEqual(expect.arrayContaining(['a1', 'h8', 'e4']))
  })
})

describe('knownSquares', () => {
  it('is exactly the own pieces when there is no sense', () => {
    const known = knownSquares(WHITE_OWN, null)
    expect(known.size).toBe(16)
    expect(known.has('e2')).toBe(true)
    expect(known.has('e4')).toBe(false)
  })
  it('adds every sensed square (piece or empty)', () => {
    const known = knownSquares(WHITE_OWN, {
      center: 'e5',
      squares: [
        { square: 'e5', piece: 'n' },
        { square: 'd5', piece: null },
      ],
    })
    expect(known.has('e5')).toBe(true)
    expect(known.has('d5')).toBe(true)
  })
})

describe('buildRbcPlacement', () => {
  it('returns the own placement unchanged when there is no sense', () => {
    expect(buildRbcPlacement(WHITE_OWN, null)).toBe(WHITE_OWN)
  })
  it('overlays a sensed enemy piece onto the placement', () => {
    const placement = buildRbcPlacement('8/8/8/8/8/8/8/4K3', {
      center: 'e4',
      squares: [{ square: 'e4', piece: 'n' }],
    })
    // e4 sits on rank 4 → the 5th rank string from the top holds the knight.
    expect(placement).toBe('8/8/8/8/4n3/8/8/4K3')
  })
})

describe('moveUci', () => {
  it('appends a queen promotion for a white pawn reaching rank 8', () => {
    // White pawn on e7 → e8 promotes.
    expect(moveUci('8/4P3/8/8/8/8/8/8', 'e7', 'e8')).toBe('e7e8q')
  })
  it('appends a queen promotion for a black pawn reaching rank 1', () => {
    expect(moveUci('8/8/8/8/8/8/4p3/8', 'e2', 'e1')).toBe('e2e1q')
  })
  it('leaves a non-promoting move untouched', () => {
    expect(moveUci(WHITE_OWN, 'e2', 'e4')).toBe('e2e4')
  })
})
