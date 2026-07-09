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

  it('offers exactly the promotion targets present in legalMoves (2 of 4)', async () => {
    const onMove = vi.fn()
    const user = userEvent.setup()
    // Only queen and knight promotions are legal here.
    const legal = ['e7e8q', 'e7e8n', 'e1e2']

    render(<Board fen={PROMO_FEN} orientation="white" legalMoves={legal} onMove={onMove} />)

    await user.click(getSquare('e7'))
    await user.click(getSquare('e8'))

    await screen.findByTestId('promotion-picker')
    expect(screen.getByTestId('promote-q')).toBeInTheDocument()
    expect(screen.getByTestId('promote-n')).toBeInTheDocument()
    expect(screen.queryByTestId('promote-r')).not.toBeInTheDocument()
    expect(screen.queryByTestId('promote-b')).not.toBeInTheDocument()
    // Forced promotion — no "don't promote" option.
    expect(screen.queryByTestId('promote-none')).not.toBeInTheDocument()
  })

  it('does not render a pocket for standard chess (no hand)', () => {
    render(<Board fen={START_FEN} orientation="white" legalMoves={['e2e4']} onMove={vi.fn()} />)
    expect(screen.queryByTestId('pocket-white')).not.toBeInTheDocument()
    expect(screen.queryByTestId('pocket-black')).not.toBeInTheDocument()
  })
})

// A crazyhouse position: kings only on the board, White holding a pawn and a
// knight in hand, Black a pawn. White to move.
const ZH_FEN = '4k3/8/8/8/8/8/8/4K3[PNp] w - - 0 1'

describe('Board — hand / drops', () => {
  it('renders a pocket for each side showing held pieces and counts', () => {
    render(<Board fen={ZH_FEN} orientation="white" legalMoves={[]} onMove={vi.fn()} />)

    expect(screen.getByTestId('pocket-white')).toBeInTheDocument()
    expect(screen.getByTestId('pocket-black')).toBeInTheDocument()
    // White holds a pawn and a knight; Black a pawn.
    expect(screen.getByTestId('pocket-white-P')).toBeInTheDocument()
    expect(screen.getByTestId('pocket-white-N')).toBeInTheDocument()
    expect(screen.getByTestId('pocket-black-P')).toBeInTheDocument()
    // Counts are shown.
    expect(screen.getByTestId('pocket-white-P')).toHaveTextContent('×1')
  })

  it('drops a held piece via click → square, emitting the drop UCI', async () => {
    const onMove = vi.fn()
    const user = userEvent.setup()
    const legal = ['P@e4', 'P@d4', 'N@f3', 'e1e2']

    render(<Board fen={ZH_FEN} orientation="white" legalMoves={legal} onMove={onMove} />)

    // Arm the pawn from the pocket, then click a legal drop square.
    await user.click(screen.getByTestId('pocket-white-P'))
    await user.click(getSquare('e4'))

    expect(onMove).toHaveBeenCalledTimes(1)
    expect(onMove).toHaveBeenCalledWith('P@e4')
  })

  it('does not drop onto a square the server did not offer', async () => {
    const onMove = vi.fn()
    const user = userEvent.setup()
    const legal = ['P@e4', 'e1e2']

    render(<Board fen={ZH_FEN} orientation="white" legalMoves={legal} onMove={onMove} />)

    await user.click(screen.getByTestId('pocket-white-P'))
    // e5 is not a legal drop target.
    await user.click(getSquare('e5'))

    expect(onMove).not.toHaveBeenCalled()
  })

  it('does not let the side-not-to-move drop (opponent pocket is disabled)', () => {
    render(<Board fen={ZH_FEN} orientation="white" legalMoves={['P@e4']} onMove={vi.fn()} />)
    // Black holds a pawn but it is White to move — the black pocket entry is disabled.
    expect(screen.getByTestId('pocket-black-P')).toBeDisabled()
  })

  it('renders xiangqi discs (not letters) when family="xiangqi"', () => {
    // mcr-dialect xiangqi starting position (9×10).
    const XIANGQI_FEN = 'rjoukuojr/9/1c5c1/z1z1z1z1z/9/9/Z1Z1Z1Z1Z/1C5C1/9/RJOUKUOJR w - - 0 1'
    render(
      <Board
        fen={XIANGQI_FEN}
        orientation="white"
        legalMoves={[]}
        onMove={vi.fn()}
        interactive={false}
        family="xiangqi"
      />,
    )
    // A red chariot piece carries the 俥 character, a black general 將.
    const redChariot = document.querySelector('[data-piece="wR"]')
    expect(redChariot?.textContent).toContain('俥')
    const blackGeneral = document.querySelector('[data-piece="bK"]')
    expect(blackGeneral?.textContent).toContain('將')
  })

  it('leaves the standard chess board on Staunton glyphs (no CJK)', () => {
    const { container } = render(
      <Board fen={START_FEN} orientation="white" legalMoves={[]} onMove={vi.fn()} />,
    )
    // No xiangqi/shogi characters leak into a standard board.
    expect(container.textContent ?? '').not.toMatch(/[俥將飛玉]/)
  })
})
