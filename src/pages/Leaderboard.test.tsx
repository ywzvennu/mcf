/**
 * The Leaderboard page renders ranked entries from a mocked `getLeaderboard`,
 * with the variant selector populated from a mocked `getVariants`.
 */
import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as client from '../api/client'
import { renderWithProviders } from '../test/render'
import Leaderboard from './Leaderboard'

vi.mock('../api/client', () => ({
  getVariants: vi.fn(),
  getLeaderboard: vi.fn(),
}))

const mocked = vi.mocked(client)

beforeEach(() => {
  vi.clearAllMocks()
  mocked.getVariants.mockResolvedValue({
    variants: [
      {
        id: 'standard',
        display_name: 'Standard',
        board_width: 8,
        board_height: 8,
        has_hand: false,
      },
      {
        id: 'crazyhouse',
        display_name: 'Crazyhouse',
        board_width: 8,
        board_height: 8,
        has_hand: true,
      },
    ],
  })
  mocked.getLeaderboard.mockResolvedValue({
    variant: 'standard',
    time_class: 'blitz',
    offset: 0,
    limit: 50,
    total: 2,
    entries: [
      {
        rank: 1,
        user_id: 'u1',
        address: '0x1111111111111111111111111111111111111111',
        rating: { value: 1842.4, deviation: 50, volatility: 0.06 },
      },
      {
        rank: 2,
        user_id: 'u2',
        address: '0x2222222222222222222222222222222222222222',
        rating: { value: 1610.9, deviation: 60, volatility: 0.06 },
      },
    ],
  })
})

describe('Leaderboard page', () => {
  it('renders ranked entries from getLeaderboard', async () => {
    renderWithProviders(<Leaderboard />)

    const table = await screen.findByTestId('leaderboard-table')
    expect(table).toBeInTheDocument()

    // Rounded ratings shown.
    expect(screen.getByText('1842')).toBeInTheDocument()
    expect(screen.getByText('1611')).toBeInTheDocument()

    // Truncated addresses shown.
    expect(screen.getByText('0x1111…1111')).toBeInTheDocument()
    expect(screen.getByText('0x2222…2222')).toBeInTheDocument()
  })

  it('populates the variant selector from getVariants', async () => {
    renderWithProviders(<Leaderboard />)
    expect(await screen.findByRole('option', { name: 'Standard' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Crazyhouse' })).toBeInTheDocument()
  })
})
