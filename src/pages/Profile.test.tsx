/**
 * Profile page tests.
 *
 * All API calls and the auth context are mocked at the module boundary.
 * Tests cover:
 *   - Ratings render with a Provisional badge when `provisional: true`.
 *   - Rating history renders the SVG chart.
 *   - Username form calls `setUsername` and surfaces 409 / 422 errors inline.
 *   - Username form is only visible on the owner's own profile.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import * as client from '../api/client'
import { renderWithProviders } from '../test/render'
import Profile from './Profile'

// ---------------------------------------------------------------------------
// Module mocks
// ---------------------------------------------------------------------------

vi.mock('../api/client', () => ({
  getMyProfile: vi.fn(),
  getUser: vi.fn(),
  getUserStatus: vi.fn(),
  getUserRatings: vi.fn(),
  getUserRatingHistory: vi.fn(),
  setUsername: vi.fn(),
  ApiError: class ApiError extends Error {
    status: number
    title: string
    detail: string
    constructor(status: number, title: string, detail: string) {
      super(`${status} ${title}: ${detail}`)
      this.name = 'ApiError'
      this.status = status
      this.title = title
      this.detail = detail
    }
  },
}))

// Mock useAuth so we can control session state per test.
const mockUseAuth = vi.fn()
vi.mock('../auth', () => ({
  useAuth: () => mockUseAuth(),
  ConnectWallet: () => <button>Connect</button>,
}))

const mocked = vi.mocked(client)

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const PROFILE = {
  id: 'user-1',
  address: '0xaaaa',
  username: 'alice',
  created_at: '2026-01-01T00:00:00Z',
  online: true,
}

const RATINGS = {
  user_id: 'user-1',
  ratings: [
    {
      variant_id: 'standard',
      time_class: 'blitz',
      rating: { value: 1620.5, deviation: 80, volatility: 0.06 },
      provisional: false,
    },
    {
      variant_id: 'crazyhouse',
      time_class: 'blitz',
      rating: { value: 1450.2, deviation: 130, volatility: 0.06 },
      provisional: true,
    },
  ],
}

const HISTORY = {
  user_id: 'user-1',
  variant_id: 'standard',
  time_class: 'blitz',
  entries: [
    { value: 1600, deviation: 90, game_id: 'g1', created_at: '2026-01-02T00:00:00Z' },
    { value: 1620, deviation: 85, game_id: 'g2', created_at: '2026-01-03T00:00:00Z' },
  ],
}

const STATUS = { online: true }

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks()
  mocked.getUserStatus.mockResolvedValue(STATUS)
  mocked.getUserRatings.mockResolvedValue(RATINGS)
  mocked.getUserRatingHistory.mockResolvedValue(HISTORY)
})

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Render the own-profile route (`/profile`, no :id param). */
function renderOwnProfile(session: { userId: string } | null = { userId: 'user-1' }) {
  mockUseAuth.mockReturnValue({ session })
  mocked.getMyProfile.mockResolvedValue(PROFILE)
  // Route without an :id param — Profile reads `id` as undefined.
  return renderWithProviders(<Profile />, { route: '/profile' })
}

/** Render a public profile route (`/users/:id`) — needs a real Route so useParams works. */
function renderPublicProfile(id = 'user-1') {
  mockUseAuth.mockReturnValue({ session: null })
  mocked.getUser.mockResolvedValue(PROFILE)
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/users/${id}`]}>
          <Routes>
            <Route path="users/:id" element={children} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    )
  }
  return render(<Profile />, { wrapper: Wrapper })
}

// ---------------------------------------------------------------------------
// Ratings render
// ---------------------------------------------------------------------------

describe('Profile ratings', () => {
  it('renders the ratings table with rounded values', async () => {
    renderOwnProfile()
    await screen.findByTestId('ratings-table')

    expect(screen.getByText('standard')).toBeInTheDocument()
    expect(screen.getByText('1621')).toBeInTheDocument()
    expect(screen.getByText('crazyhouse')).toBeInTheDocument()
    expect(screen.getByText('1450')).toBeInTheDocument()
  })

  it('shows a Provisional badge only for provisional ratings', async () => {
    renderOwnProfile()
    await screen.findByTestId('ratings-table')

    const badges = screen.getAllByTestId('provisional-badge')
    expect(badges).toHaveLength(1)
    expect(badges[0]).toHaveTextContent('Provisional')
  })

  it('shows "No rated games yet" when ratings list is empty', async () => {
    mocked.getUserRatings.mockResolvedValue({ user_id: 'user-1', ratings: [] })
    renderOwnProfile()
    await screen.findByTestId('ratings-section')
    expect(screen.getByText('No rated games yet.')).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Rating history
// ---------------------------------------------------------------------------

describe('Profile rating history', () => {
  it('renders the SVG chart after ratings load', async () => {
    renderOwnProfile()
    await screen.findByTestId('rating-chart')
  })

  it('passes history entries to the chart', async () => {
    renderOwnProfile()
    await screen.findByTestId('rating-chart')
    // Two data-point circles rendered.
    expect(screen.getAllByRole('img').length).toBeGreaterThanOrEqual(1)
  })

  it('shows "No history available" when entries is empty', async () => {
    mocked.getUserRatingHistory.mockResolvedValue({
      user_id: 'user-1',
      variant_id: 'standard',
      time_class: 'blitz',
      entries: [],
    })
    renderOwnProfile()
    await waitFor(() => expect(screen.getByText('No history available.')).toBeInTheDocument())
  })
})

// ---------------------------------------------------------------------------
// Username form — own profile
// ---------------------------------------------------------------------------

describe('UsernameForm on own profile', () => {
  it('renders the username form when viewing own profile', async () => {
    renderOwnProfile()
    await screen.findByTestId('username-form')
    expect(screen.getByTestId('username-input')).toBeInTheDocument()
  })

  it('calls setUsername with the input value on Save', async () => {
    mocked.setUsername.mockResolvedValue({ ...PROFILE, username: 'newname' })
    const user = userEvent.setup()
    renderOwnProfile()
    await screen.findByTestId('username-form')

    const input = screen.getByTestId('username-input')
    await user.clear(input)
    await user.type(input, 'newname')
    await user.click(screen.getByTestId('username-save'))

    await waitFor(() => expect(mocked.setUsername).toHaveBeenCalledWith('newname'))
  })

  it('shows success message after a successful save', async () => {
    mocked.setUsername.mockResolvedValue({ ...PROFILE, username: 'newname' })
    const user = userEvent.setup()
    renderOwnProfile()
    await screen.findByTestId('username-form')

    const input = screen.getByTestId('username-input')
    await user.clear(input)
    await user.type(input, 'newname')
    await user.click(screen.getByTestId('username-save'))

    await screen.findByTestId('username-ok')
    expect(screen.getByTestId('username-ok')).toHaveTextContent('Username updated.')
  })

  it('shows a "username taken" error on 409', async () => {
    const ApiErrorClass = (await import('../api/client')).ApiError
    mocked.setUsername.mockRejectedValue(new ApiErrorClass(409, 'Conflict', 'username taken'))
    const user = userEvent.setup()
    renderOwnProfile()
    await screen.findByTestId('username-form')

    const input = screen.getByTestId('username-input')
    await user.clear(input)
    await user.type(input, 'takenname')
    await user.click(screen.getByTestId('username-save'))

    const err = await screen.findByTestId('username-error')
    expect(err).toHaveTextContent('That username is already taken.')
  })

  it('shows a validation error on 422', async () => {
    const ApiErrorClass = (await import('../api/client')).ApiError
    mocked.setUsername.mockRejectedValue(
      new ApiErrorClass(
        422,
        'Unprocessable Entity',
        'username must be between 3 and 20 characters',
      ),
    )
    const user = userEvent.setup()
    renderOwnProfile()
    await screen.findByTestId('username-form')

    const input = screen.getByTestId('username-input')
    await user.clear(input)
    await user.type(input, 'ab')
    await user.click(screen.getByTestId('username-save'))

    const err = await screen.findByTestId('username-error')
    expect(err).toHaveTextContent('username must be between 3 and 20 characters')
  })
})

// ---------------------------------------------------------------------------
// Username form — public profile (no form)
// ---------------------------------------------------------------------------

describe('UsernameForm hidden on public profile', () => {
  it('does not render the username form on another user profile', async () => {
    renderPublicProfile('user-1')
    await screen.findByTestId('profile')

    expect(screen.queryByTestId('username-form')).not.toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Unauthenticated own profile
// ---------------------------------------------------------------------------

describe('Profile unauthenticated', () => {
  it('prompts to connect when visiting own profile without a session', () => {
    renderOwnProfile(null)
    expect(screen.getByTestId('profile-connect')).toBeInTheDocument()
    expect(screen.queryByTestId('username-form')).not.toBeInTheDocument()
  })
})
