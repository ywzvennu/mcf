/**
 * Tests for the RbcBoard (fog-of-war board).
 *
 * react-chessboard renders squares with a `data-square` attribute and pieces
 * with a `data-piece` attribute (the piece type, e.g. `"wP"`, `"bN"`). We use
 * both to drive clicks and to assert exactly which pieces are on the board.
 */
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { RbcBoard } from './RbcBoard'

// White's own one-sided FEN at the start — only White's pieces are present.
const WHITE_OWN = '8/8/8/8/8/8/PPPPPPPP/RNBQKBNR'

function getSquare(squareId: string): HTMLElement {
  const el = document.querySelector(`[data-square="${squareId}"]`) as HTMLElement | null
  if (!el) throw new Error(`Square ${squareId} not found in DOM`)
  return el
}

function pieceTypes(): string[] {
  return [...document.querySelectorAll('[data-piece]')].map((el) => el.getAttribute('data-piece')!)
}

describe('RbcBoard — sense phase', () => {
  it('submits a sense centred on the clicked square', async () => {
    const onSense = vi.fn()
    const onMove = vi.fn()
    const user = userEvent.setup()
    render(
      <RbcBoard
        ownFen={WHITE_OWN}
        orientation="white"
        phase="sense"
        lastSense={null}
        lastCaptureSquare={null}
        interactive
        onSense={onSense}
        onMove={onMove}
      />,
    )
    await user.click(getSquare('e4'))
    expect(onSense).toHaveBeenCalledWith('e4')
    expect(onMove).not.toHaveBeenCalled()
  })

  it('blocks moving while in the sense phase (phase gating)', async () => {
    const onSense = vi.fn()
    const onMove = vi.fn()
    const user = userEvent.setup()
    render(
      <RbcBoard
        ownFen={WHITE_OWN}
        orientation="white"
        phase="sense"
        lastSense={null}
        lastCaptureSquare={null}
        interactive
        onSense={onSense}
        onMove={onMove}
      />,
    )
    // Try a from→to move: both clicks are treated as senses, never a move.
    await user.click(getSquare('e2'))
    await user.click(getSquare('e4'))
    expect(onMove).not.toHaveBeenCalled()
    expect(onSense).toHaveBeenCalledWith('e2')
  })
})

describe('RbcBoard — move phase', () => {
  it('submits a from→to move UCI', async () => {
    const onSense = vi.fn()
    const onMove = vi.fn()
    const user = userEvent.setup()
    render(
      <RbcBoard
        ownFen={WHITE_OWN}
        orientation="white"
        phase="move"
        lastSense={null}
        lastCaptureSquare={null}
        interactive
        onSense={onSense}
        onMove={onMove}
      />,
    )
    await user.click(getSquare('e2'))
    await user.click(getSquare('e4'))
    expect(onMove).toHaveBeenCalledWith('e2e4')
    expect(onSense).not.toHaveBeenCalled()
  })

  it('is inert when it is not this player’s turn', async () => {
    const onSense = vi.fn()
    const onMove = vi.fn()
    const user = userEvent.setup()
    render(
      <RbcBoard
        ownFen={WHITE_OWN}
        orientation="white"
        phase={null}
        lastSense={null}
        lastCaptureSquare={null}
        interactive={false}
        onSense={onSense}
        onMove={onMove}
      />,
    )
    await user.click(getSquare('e2'))
    await user.click(getSquare('e4'))
    expect(onMove).not.toHaveBeenCalled()
    expect(onSense).not.toHaveBeenCalled()
  })
})

describe('RbcBoard — fog rendering', () => {
  it('renders only own pieces plus the pieces the latest sense revealed', () => {
    render(
      <RbcBoard
        ownFen={WHITE_OWN}
        orientation="white"
        phase="move"
        lastSense={{
          center: 'e5',
          squares: [
            { square: 'e5', piece: 'n' },
            { square: 'd5', piece: null },
            { square: 'f5', piece: null },
          ],
        }}
        lastCaptureSquare={null}
        interactive
        onSense={vi.fn()}
        onMove={vi.fn()}
      />,
    )
    const rendered = pieceTypes()
    // All 16 own white pieces are present.
    expect(rendered.filter((p) => p.startsWith('w'))).toHaveLength(16)
    // The sole opponent piece on the board is the one the sense revealed.
    const black = rendered.filter((p) => p.startsWith('b'))
    expect(black).toEqual(['bN'])
  })
})
