/**
 * Tests for family-keyed piece-set resolution.
 *
 * Each entry in the map returned by {@link buildPieceRenderers} is a
 * react-chessboard renderer — a function component returning an SVG.  We render
 * it and assert on the character(s) baked into the SVG text, so the role →
 * letter → glyph mapping is pinned down.
 */
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { buildPieceRenderers } from './pieceSet'

/** Render a single renderer and return the text content of its SVG. */
function glyphText(renderers: ReturnType<typeof buildPieceRenderers>, pieceType: string): string {
  const Renderer = renderers?.[pieceType]
  if (!Renderer) throw new Error(`no renderer for ${pieceType}`)
  const { container } = render(<Renderer />)
  return container.textContent ?? ''
}

describe('buildPieceRenderers — xiangqi', () => {
  it('renders the correct Chinese character per role and colour', () => {
    // mcr dialect letters: general k, advisor u, elephant o, horse j, chariot r,
    // cannon c, soldier z. White = red characters, black = black characters.
    const pieces = buildPieceRenderers(['K', 'U', 'O', 'J', 'R', 'C', 'Z'], 'xiangqi')
    expect(pieces).toBeDefined()

    expect(glyphText(pieces, 'wK')).toBe('帥') // red general
    expect(glyphText(pieces, 'bK')).toBe('將') // black general
    expect(glyphText(pieces, 'wR')).toBe('俥') // red chariot
    expect(glyphText(pieces, 'bR')).toBe('車') // black chariot
    expect(glyphText(pieces, 'wC')).toBe('炮') // red cannon
    expect(glyphText(pieces, 'bC')).toBe('砲') // black cannon
    expect(glyphText(pieces, 'wZ')).toBe('兵') // red soldier
    expect(glyphText(pieces, 'bZ')).toBe('卒') // black soldier
    expect(glyphText(pieces, 'wJ')).toBe('傌') // red horse
    expect(glyphText(pieces, 'wO')).toBe('相') // red elephant
    expect(glyphText(pieces, 'wU')).toBe('仕') // red advisor
  })

  it('falls back to a generic lettered token for an unknown xiangqi letter', () => {
    const pieces = buildPieceRenderers(['R', 'Q'], 'xiangqi')
    expect(glyphText(pieces, 'wR')).toBe('俥') // known role → character
    expect(glyphText(pieces, 'wQ')).toBe('Q') // unknown role → letter
  })
})

describe('buildPieceRenderers — shogi', () => {
  it('renders kanji for the base roles, king differentiated by side', () => {
    const pieces = buildPieceRenderers(['K', 'R', 'B', 'G', 'S', 'N', 'L', 'P'], 'shogi')
    expect(pieces).toBeDefined()

    expect(glyphText(pieces, 'wK')).toBe('王') // King (White)
    expect(glyphText(pieces, 'bK')).toBe('玉') // King (Black)
    expect(glyphText(pieces, 'wR')).toBe('飛') // Rook
    expect(glyphText(pieces, 'wB')).toBe('角') // Bishop
    expect(glyphText(pieces, 'wG')).toBe('金') // Gold
    expect(glyphText(pieces, 'wS')).toBe('銀') // Silver
    expect(glyphText(pieces, 'wN')).toBe('桂') // Knight
    expect(glyphText(pieces, 'wL')).toBe('香') // Lance
    expect(glyphText(pieces, 'wP')).toBe('歩') // Pawn
  })

  it('renders the promoted forms off their spare render letters', () => {
    // The board placement folds "+R" → "D", "+B" → "H", "+P" → "Z", etc.
    const pieces = buildPieceRenderers(['D', 'H', 'E', 'Y', 'T', 'Z'], 'shogi')
    expect(glyphText(pieces, 'wD')).toBe('龍') // +R Dragon King
    expect(glyphText(pieces, 'wH')).toBe('馬') // +B Dragon Horse
    expect(glyphText(pieces, 'wE')).toBe('全') // +S promoted Silver
    expect(glyphText(pieces, 'wY')).toBe('圭') // +N promoted Knight
    expect(glyphText(pieces, 'wT')).toBe('杏') // +L promoted Lance
    expect(glyphText(pieces, 'wZ')).toBe('と') // +P Tokin
  })
})

describe('buildPieceRenderers — default families', () => {
  it('returns undefined for an entirely standard set (chess unchanged)', () => {
    expect(buildPieceRenderers(['P', 'N', 'B', 'R', 'Q', 'K'])).toBeUndefined()
    expect(buildPieceRenderers(['P', 'N', 'B', 'R', 'Q', 'K'], 'chess')).toBeUndefined()
    expect(buildPieceRenderers(['P', 'N', 'B', 'R', 'Q', 'K'], null)).toBeUndefined()
  })

  it('keeps Staunton for the six and a generic token for other roles', () => {
    // A Capablanca-ish set: Chancellor (C) and Archbishop (A) stay on the
    // generic lettered fallback; the standard six keep the library glyph.
    const pieces = buildPieceRenderers(['K', 'C', 'A'], 'capablanca')
    expect(pieces).toBeDefined()
    expect(glyphText(pieces, 'wC')).toBe('C')
    expect(glyphText(pieces, 'wA')).toBe('A')
    // wK is react-chessboard's own Staunton glyph (a path, no letter text).
    expect(glyphText(pieces, 'wK')).toBe('')
  })

  it('does not apply xiangqi glyphs to the janggi family (fallback)', () => {
    // Janggi shares xiangqi roles but its generals differ; we keep it on the
    // default set (Staunton for the six, generic token for the rest) rather than
    // ship a wrong glyph — the cannon (C) must not become a xiangqi character.
    const pieces = buildPieceRenderers(['K', 'R', 'C'], 'janggi')
    expect(glyphText(pieces, 'wC')).toBe('C') // generic letter, not 炮
    expect(glyphText(pieces, 'wK')).toBe('') // Staunton king, not 帥
  })
})
