/**
 * Tests for the variant catalog page: it renders variants from a mocked
 * getVariants, groups/cards show board size + a drops badge + a start-position
 * preview, and the search box filters the list.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as client from '../api/client'
import { renderWithProviders } from '../test/render'
import Variants from './Variants'

vi.mock('../api/client', () => ({
  getVariants: vi.fn(),
}))

// Mock the heavy Board so tests assert preview reuse without react-chessboard.
vi.mock('../components/Board', () => ({
  Board: ({ fen, interactive }: { fen: string; interactive?: boolean }) => (
    <div data-testid="board-preview" data-fen={fen} data-interactive={String(interactive)} />
  ),
}))

const mocked = vi.mocked(client)

const VARIANTS = {
  variants: [
    {
      id: 'standard',
      display_name: 'Standard',
      board_width: 8,
      board_height: 8,
      has_hand: false,
      start_fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    },
    {
      id: 'crazyhouse',
      display_name: 'Crazyhouse',
      board_width: 8,
      board_height: 8,
      has_hand: true,
      start_fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[] w KQkq - 0 1',
    },
    {
      id: 'shogi',
      display_name: 'Shogi',
      board_width: 9,
      board_height: 9,
      has_hand: true,
      start_fen: null,
    },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  mocked.getVariants.mockResolvedValue(VARIANTS)
})

describe('Variants catalog page', () => {
  it('renders a card per variant from getVariants', async () => {
    renderWithProviders(<Variants />)

    expect(await screen.findByTestId('variant-card-standard')).toBeInTheDocument()
    expect(screen.getByTestId('variant-card-crazyhouse')).toBeInTheDocument()
    expect(screen.getByTestId('variant-card-shogi')).toBeInTheDocument()
    expect(screen.getByTestId('variant-count')).toHaveTextContent('3 of 3')
  })

  it('shows board size and a drops badge on cards', async () => {
    renderWithProviders(<Variants />)

    await screen.findByTestId('variant-card-shogi')
    expect(screen.getByTestId('variant-size-shogi')).toHaveTextContent('9×9')
    // Hand variant gets a drops badge; standard chess does not.
    expect(screen.getByTestId('variant-hand-crazyhouse')).toBeInTheDocument()
    expect(screen.queryByTestId('variant-hand-standard')).not.toBeInTheDocument()
  })

  it('renders a static start-position preview from start_fen', async () => {
    renderWithProviders(<Variants />)

    await screen.findByTestId('variant-card-standard')
    const previews = screen.getAllByTestId('board-preview')
    // standard + crazyhouse have a start_fen; shogi (null) falls back.
    expect(previews).toHaveLength(2)
    expect(previews[0]).toHaveAttribute('data-interactive', 'false')
  })

  it('groups hand variants separately from the standard board', async () => {
    renderWithProviders(<Variants />)

    await screen.findByTestId('variant-card-standard')
    expect(screen.getByTestId('variant-group-standard')).toBeInTheDocument()
    expect(screen.getByTestId('variant-group-hand')).toBeInTheDocument()
  })

  it('filters the list via the search box', async () => {
    renderWithProviders(<Variants />)

    await screen.findByTestId('variant-card-standard')

    fireEvent.change(screen.getByTestId('variant-search'), { target: { value: 'crazy' } })

    await waitFor(() => {
      expect(screen.queryByTestId('variant-card-standard')).not.toBeInTheDocument()
    })
    expect(screen.getByTestId('variant-card-crazyhouse')).toBeInTheDocument()
    expect(screen.getByTestId('variant-count')).toHaveTextContent('1 of 3')
  })
})
