/**
 * Tests for the Challenges page.
 *
 * Mocks the api/client module and the auth context so the component runs in
 * isolation, then asserts the form, lists, and action buttons behave correctly.
 */
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as client from '../api/client'
import * as authModule from '../auth'
import * as authContext from '../auth/context'
import { renderWithProviders } from '../test/render'
import Challenges from './Challenges'

// ---------------------------------------------------------------------------
// Module mocks
// ---------------------------------------------------------------------------

vi.mock('../api/client', () => ({
  getVariants: vi.fn(),
  createChallenge: vi.fn(),
  listChallenges: vi.fn(),
  acceptChallenge: vi.fn(),
  declineChallenge: vi.fn(),
  cancelChallenge: vi.fn(),
}))

vi.mock('../auth', async (importOriginal) => {
  const actual = await importOriginal<typeof authModule>()
  return {
    ...actual,
    useAuth: vi.fn(),
  }
})

// ConnectWallet imports useAuth from './context' directly, so we also mock
// the context module to prevent "must be used within AuthProvider" errors.
vi.mock('../auth/context', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../auth/context')>()
  return {
    ...actual,
    useAuth: vi.fn(),
  }
})

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

// ---------------------------------------------------------------------------
// Typed mocks
// ---------------------------------------------------------------------------

const mocked = vi.mocked(client)
const mockedUseAuth = vi.mocked(authModule.useAuth)
const mockedUseAuthContext = vi.mocked(authContext.useAuth)

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const MOCK_SESSION = {
  token: 'tok',
  userId: 'user-me',
  address: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
}

const MOCK_VARIANTS = {
  variants: [
    { id: 'standard', display_name: 'Standard', board_width: 8, board_height: 8, has_hand: false },
    {
      id: 'crazyhouse',
      display_name: 'Crazyhouse',
      board_width: 8,
      board_height: 8,
      has_hand: true,
    },
  ],
}

const INCOMING_CHALLENGE = {
  id: 'chal-in-1',
  challenger: '0x1111111111111111111111111111111111111111',
  challenged: 'user-me',
  variant_id: 'standard',
  time_control: { type: 'real_time' as const, initial_secs: 300, increment_secs: 0 },
  rated: true,
  color_preference: 'random' as const,
  status: 'pending' as const,
  created_at: '2026-01-01T00:00:00Z',
}

const OUTGOING_CHALLENGE = {
  id: 'chal-out-1',
  challenger: 'user-me',
  challenged: '0x2222222222222222222222222222222222222222',
  variant_id: 'standard',
  time_control: { type: 'real_time' as const, initial_secs: 180, increment_secs: 0 },
  rated: false,
  color_preference: 'white' as const,
  status: 'pending' as const,
  created_at: '2026-01-01T01:00:00Z',
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks()
  mockNavigate.mockClear()

  const defaultAuthValue = {
    session: MOCK_SESSION,
    address: MOCK_SESSION.address,
    isConnected: true,
    status: 'authenticated' as const,
    error: null,
    login: vi.fn(),
    logout: vi.fn(),
  }
  mockedUseAuth.mockReturnValue(defaultAuthValue)
  // Also set up the context mock used by ConnectWallet
  mockedUseAuthContext.mockReturnValue(defaultAuthValue)

  mocked.getVariants.mockResolvedValue(MOCK_VARIANTS)
  mocked.listChallenges.mockResolvedValue({
    incoming: [INCOMING_CHALLENGE],
    outgoing: [OUTGOING_CHALLENGE],
  })
  mocked.createChallenge.mockResolvedValue(INCOMING_CHALLENGE)
  mocked.acceptChallenge.mockResolvedValue({
    id: 'game-1',
    variant_id: 'standard',
    white: 'user-me',
    black: 'user-other',
    lifecycle: 'active',
    time_control: { type: 'real_time', initial_secs: 300, increment_secs: 0 },
    rated: true,
    created_at: '2026-01-01T00:00:00Z',
  })
  mocked.declineChallenge.mockResolvedValue({ ...INCOMING_CHALLENGE, status: 'declined' as const })
  mocked.cancelChallenge.mockResolvedValue({ ...OUTGOING_CHALLENGE, status: 'canceled' as const })
})

// ---------------------------------------------------------------------------
// Tests: unauthenticated
// ---------------------------------------------------------------------------

describe('Challenges page — logged out', () => {
  it('shows a connect-wallet prompt when not authenticated', () => {
    const loggedOutValue = {
      session: null,
      address: undefined,
      isConnected: false,
      status: 'idle' as const,
      error: null,
      login: vi.fn(),
      logout: vi.fn(),
    }
    mockedUseAuth.mockReturnValue(loggedOutValue)
    mockedUseAuthContext.mockReturnValue(loggedOutValue)

    renderWithProviders(<Challenges />)

    expect(screen.getByTestId('challenges-login')).toBeInTheDocument()
    expect(screen.getByText(/connect your wallet/i)).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Tests: list rendering
// ---------------------------------------------------------------------------

describe('Challenges page — lists', () => {
  it('renders incoming challenges from listChallenges', async () => {
    renderWithProviders(<Challenges />)

    // Challenger address truncated — wait for data to resolve
    expect(await screen.findByText('0x1111…1111')).toBeInTheDocument()

    // Verify Accept and Decline buttons are present
    expect(screen.getByTestId('accept-btn')).toBeInTheDocument()
    expect(screen.getByTestId('decline-btn')).toBeInTheDocument()
  })

  it('renders outgoing challenges from listChallenges', async () => {
    renderWithProviders(<Challenges />)

    // Challenged address truncated — wait for data to resolve
    expect(await screen.findByText('0x2222…2222')).toBeInTheDocument()

    // Cancel button
    expect(screen.getByTestId('cancel-btn')).toBeInTheDocument()
  })

  it('shows empty state when no incoming challenges', async () => {
    mocked.listChallenges.mockResolvedValue({ incoming: [], outgoing: [] })
    renderWithProviders(<Challenges />)

    expect(await screen.findByText('No incoming challenges.')).toBeInTheDocument()
    expect(screen.getByText('No outgoing challenges.')).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Tests: create form — address validation
// ---------------------------------------------------------------------------

describe('Challenges page — create form address validation', () => {
  it('blocks submit when address is empty', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Challenges />)

    // Wait for the page to be ready
    await screen.findByTestId('challenges-page')

    const submitBtn = screen.getByRole('button', { name: /send challenge/i })
    await user.click(submitBtn)

    expect(await screen.findByText(/valid evm address/i)).toBeInTheDocument()
    expect(mocked.createChallenge).not.toHaveBeenCalled()
  })

  it('blocks submit when address is invalid', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Challenges />)

    await screen.findByTestId('challenges-page')

    const input = screen.getByLabelText(/opponent address/i)
    await user.type(input, 'not-an-address')
    await user.click(screen.getByRole('button', { name: /send challenge/i }))

    expect(await screen.findByText(/valid evm address/i)).toBeInTheDocument()
    expect(mocked.createChallenge).not.toHaveBeenCalled()
  })

  it('shows validation error on blur for invalid address', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Challenges />)

    await screen.findByTestId('challenges-page')

    const input = screen.getByLabelText(/opponent address/i)
    await user.type(input, '0xinvalid')
    await user.tab()

    expect(await screen.findByText(/valid evm address/i)).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Tests: create form — successful submission
// ---------------------------------------------------------------------------

describe('Challenges page — create form submission', () => {
  it('calls createChallenge with correct data and refreshes lists', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Challenges />)

    await screen.findByTestId('challenges-page')

    const input = screen.getByLabelText(/opponent address/i)
    await user.clear(input)
    await user.type(input, '0xAbCdEf0123456789AbCdEf0123456789AbCdEf01')

    await user.click(screen.getByRole('button', { name: /send challenge/i }))

    await waitFor(() => expect(mocked.createChallenge).toHaveBeenCalledOnce())

    expect(mocked.createChallenge).toHaveBeenCalledWith(
      expect.objectContaining({
        opponent_address: '0xAbCdEf0123456789AbCdEf0123456789AbCdEf01',
        variant_id: 'standard',
        rated: true,
        color: 'random',
      }),
      expect.anything(),
    )

    // listChallenges should be re-fetched (invalidation triggers refetch)
    await waitFor(() => expect(mocked.listChallenges).toHaveBeenCalledTimes(2))
  })

  it('shows server error when createChallenge rejects', async () => {
    mocked.createChallenge.mockRejectedValue(
      new Error('400 Bad Request: you cannot challenge yourself'),
    )
    const user = userEvent.setup()
    renderWithProviders(<Challenges />)

    await screen.findByTestId('challenges-page')

    const input = screen.getByLabelText(/opponent address/i)
    await user.type(input, '0xAbCdEf0123456789AbCdEf0123456789AbCdEf01')
    await user.click(screen.getByRole('button', { name: /send challenge/i }))

    expect(await screen.findByText(/you cannot challenge yourself/i)).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Tests: accept challenge
// ---------------------------------------------------------------------------

describe('Challenges page — accept', () => {
  it('calls acceptChallenge and navigates to /game/:id', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Challenges />)

    const acceptBtn = await screen.findByTestId('accept-btn')
    await user.click(acceptBtn)

    await waitFor(() => expect(mocked.acceptChallenge).toHaveBeenCalledWith('chal-in-1'))
    expect(mockNavigate).toHaveBeenCalledWith('/game/game-1')
  })
})

// ---------------------------------------------------------------------------
// Tests: decline challenge
// ---------------------------------------------------------------------------

describe('Challenges page — decline', () => {
  it('calls declineChallenge and refreshes the list', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Challenges />)

    const declineBtn = await screen.findByTestId('decline-btn')
    await user.click(declineBtn)

    await waitFor(() => expect(mocked.declineChallenge).toHaveBeenCalledWith('chal-in-1'))
    await waitFor(() => expect(mocked.listChallenges).toHaveBeenCalledTimes(2))
  })
})

// ---------------------------------------------------------------------------
// Tests: cancel challenge
// ---------------------------------------------------------------------------

describe('Challenges page — cancel', () => {
  it('calls cancelChallenge and refreshes the list', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Challenges />)

    const cancelBtn = await screen.findByTestId('cancel-btn')
    await user.click(cancelBtn)

    await waitFor(() => expect(mocked.cancelChallenge).toHaveBeenCalledWith('chal-out-1'))
    await waitFor(() => expect(mocked.listChallenges).toHaveBeenCalledTimes(2))
  })
})
