/**
 * Tests for the Board component.
 *
 * react-chessboard renders board squares as `<div>` elements with a
 * `data-square` attribute identifying the square (e.g. `data-square="e2"`).
 * We interact via userEvent clicks on those elements.
 */

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Board } from './Board'

// Starting position FEN
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

// A position where a white pawn on e7 can promote to e8
// (White pawn on e7, black king on h8, white king on e1)
const PROMO_FEN = '7k/4P3/8/8/8/8/8/4K3 w - - 0 1'

// Legal moves for white in the promotion position
const PROMO_LEGAL_MOVES = [
  'e7e8q',
  'e7e8r',
  'e7e8b',
  'e7e8n',
  'e1d1',
  'e1d2',
  'e1e2',
  'e1f2',
  'e1f1',
]

/**
 * Find a board square by its square id (e.g. "e2").
 * react-chessboard renders squares with `data-square` attribute.
 */
function getSquare(squareId: string): HTMLElement {
  const el = document.querySelector(`[data-square="${squareId}"]`) as HTMLElement | null
  if (!el) throw new Error(`Square ${squareId} not found in DOM`)
  return el
}

describe('Board', () => {
  it('renders a board from a given FEN without crashing', () => {
    render(<Board fen={START_FEN} orientation="white" legalMoves={[]} onMove={vi.fn()} />)
    expect(screen.getByTestId('board-container')).toBeInTheDocument()
  })

  it('renders with black orientation', () => {
    render(<Board fen={START_FEN} orientation="black" legalMoves={[]} onMove={vi.fn()} />)
    expect(screen.getByTestId('board-container')).toBeInTheDocument()
  })

  it('calls onMove with the correct UCI when clicking a legal from → to square', async () => {
    const onMove = vi.fn()
    const user = userEvent.setup()

    render(
      <Board fen={START_FEN} orientation="white" legalMoves={['e2e4', 'g1f3']} onMove={onMove} />,
    )

    // Click the from square first
    await user.click(getSquare('e2'))
    // Then click the legal to square
    await user.click(getSquare('e4'))

    expect(onMove).toHaveBeenCalledTimes(1)
    expect(onMove).toHaveBeenCalledWith('e2e4')
  })

  it('does not call onMove when clicking an illegal target square', async () => {
    const onMove = vi.fn()
    const user = userEvent.setup()

    render(<Board fen={START_FEN} orientation="white" legalMoves={['e2e4']} onMove={onMove} />)

    // Click from square
    await user.click(getSquare('e2'))
    // Click an illegal target (e5 is not in legalMoves from e2)
    await user.click(getSquare('e5'))

    expect(onMove).not.toHaveBeenCalled()
  })

  it('does not call onMove and disables interaction when interactive is false', async () => {
    const onMove = vi.fn()
    const user = userEvent.setup()

    render(
      <Board
        fen={START_FEN}
        orientation="white"
        legalMoves={['e2e4', 'g1f3']}
        onMove={onMove}
        interactive={false}
      />,
    )

    await user.click(getSquare('e2'))
    await user.click(getSquare('e4'))

    expect(onMove).not.toHaveBeenCalled()
  })

  it('shows the promotion picker when a pawn move results in promotion', async () => {
    const onMove = vi.fn()
    const user = userEvent.setup()

    render(
      <Board fen={PROMO_FEN} orientation="white" legalMoves={PROMO_LEGAL_MOVES} onMove={onMove} />,
    )

    // Click the pawn from e7 then the promotion square e8
    await user.click(getSquare('e7'))
    await user.click(getSquare('e8'))

    // Promotion picker should appear
    await waitFor(() => {
      expect(screen.getByTestId('promotion-picker')).toBeInTheDocument()
    })

    // onMove should NOT have been called yet
    expect(onMove).not.toHaveBeenCalled()
  })

  it('calls onMove with a queen promotion UCI after picking queen in the picker', async () => {
    const onMove = vi.fn()
    const user = userEvent.setup()

    render(
      <Board fen={PROMO_FEN} orientation="white" legalMoves={PROMO_LEGAL_MOVES} onMove={onMove} />,
    )

    // Trigger promotion
    await user.click(getSquare('e7'))
    await user.click(getSquare('e8'))

    // Wait for picker and choose queen
    const queenButton = await screen.findByTestId('promote-q')
    await user.click(queenButton)

    expect(onMove).toHaveBeenCalledTimes(1)
    expect(onMove).toHaveBeenCalledWith('e7e8q')
  })

  it('calls onMove with a rook promotion UCI after picking rook in the picker', async () => {
    const onMove = vi.fn()
    const user = userEvent.setup()

    render(
      <Board fen={PROMO_FEN} orientation="white" legalMoves={PROMO_LEGAL_MOVES} onMove={onMove} />,
    )

    await user.click(getSquare('e7'))
    await user.click(getSquare('e8'))

    const rookButton = await screen.findByTestId('promote-r')
    await user.click(rookButton)

    expect(onMove).toHaveBeenCalledTimes(1)
    expect(onMove).toHaveBeenCalledWith('e7e8r')
  })

  it('dismisses the promotion picker without calling onMove when cancelled', async () => {
    const onMove = vi.fn()
    const user = userEvent.setup()

    render(
      <Board fen={PROMO_FEN} orientation="white" legalMoves={PROMO_LEGAL_MOVES} onMove={onMove} />,
    )

    await user.click(getSquare('e7'))
    await user.click(getSquare('e8'))

    const cancelButton = await screen.findByTestId('promote-cancel')
    await user.click(cancelButton)

    await waitFor(() => {
      expect(screen.queryByTestId('promotion-picker')).not.toBeInTheDocument()
    })
    expect(onMove).not.toHaveBeenCalled()
  })
})
