/**
 * Tests for the Lobby page.
 *
 * Mocks: api/client (getVariants, listSeeks, createSeek, acceptSeek, cancelSeek),
 *        auth/context (useAuth), react-router-dom (useNavigate).
 */
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as client from '../api/client'
import * as authContext from '../auth/context'
import { renderWithProviders } from '../test/render'
import Lobby from './Lobby'

// ---------------------------------------------------------------------------
// Module mocks
// ---------------------------------------------------------------------------

vi.mock('../api/client', () => ({
  getVariants: vi.fn(),
  listSeeks: vi.fn(),
  acceptSeek: vi.fn(),
  cancelSeek: vi.fn(),
}))

// The seek POST now goes through the payment-aware `useCreateSeek` hook (x402).
// Mock it so the Lobby tests stay focused on the form/list UI; the pay-and-retry
// handshake is exercised in `payments/useCreateSeek.test.tsx`.
const mockCreateSeek = vi.fn()
vi.mock('../payments/useCreateSeek', () => ({
  useCreateSeek: () => ({ createSeek: mockCreateSeek, isPaying: false }),
}))

vi.mock('../auth/context', () => ({
  useAuth: vi.fn(),
  AuthContext: { Provider: ({ children }: { children: React.ReactNode }) => children },
}))

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => mockNavigate }
})

// ---------------------------------------------------------------------------
// Typed mocks
// ---------------------------------------------------------------------------

const mocked = vi.mocked(client)
const mockedAuth = vi.mocked(authContext)

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const VARIANTS = {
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

const SEEK_OTHER = {
  seek_id: 'seek-1',
  creator: { user_id: 'other-user', address: '0xAAAABBBBCCCCDDDDEEEEFFFF1111222233334444' },
  variant_id: 'standard',
  time_control: { type: 'real_time' as const, initial_secs: 300, increment_secs: 0 },
  rated: true,
  color_preference: 'random' as const,
  created_at: '2024-01-01T00:00:00Z',
}

const SEEK_MINE = {
  seek_id: 'seek-2',
  creator: { user_id: 'my-user-id', address: '0x1234567890abcdef1234567890abcdef12345678' },
  variant_id: 'crazyhouse',
  time_control: { type: 'unlimited' as const },
  rated: false,
  color_preference: 'white' as const,
  created_at: '2024-01-01T01:00:00Z',
}

const SESSION_LOGGED_IN = {
  token: 'tok',
  userId: 'my-user-id',
  address: '0x1234567890abcdef1234567890abcdef12345678',
}

const SESSION_LOGGED_OUT = null

function mockLoggedIn() {
  mockedAuth.useAuth.mockReturnValue({
    session: SESSION_LOGGED_IN,
    address: SESSION_LOGGED_IN.address,
    isConnected: true,
    status: 'authenticated',
    error: null,
    login: vi.fn(),
    logout: vi.fn(),
  })
}

function mockLoggedOut() {
  mockedAuth.useAuth.mockReturnValue({
    session: SESSION_LOGGED_OUT,
    address: undefined,
    isConnected: false,
    status: 'idle',
    error: null,
    login: vi.fn(),
    logout: vi.fn(),
  })
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks()
  mockNavigate.mockReset()
  mockCreateSeek.mockReset()
  mocked.getVariants.mockResolvedValue(VARIANTS)
  mocked.listSeeks.mockResolvedValue({ seeks: [SEEK_OTHER, SEEK_MINE] })
})

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Lobby page — seek list', () => {
  it('renders open seeks from listSeeks', async () => {
    mockLoggedIn()

    renderWithProviders(<Lobby />)

    const table = await screen.findByTestId('seeks-table')
    expect(table).toBeInTheDocument()

    // Other user's seek visible
    expect(screen.getByTestId('seek-row-seek-1')).toBeInTheDocument()
    // Own seek visible
    expect(screen.getByTestId('seek-row-seek-2')).toBeInTheDocument()
  })

  it('shows Accept button only for other users seeks', async () => {
    mockLoggedIn()

    renderWithProviders(<Lobby />)

    await screen.findByTestId('seeks-table')

    expect(screen.getByTestId('accept-seek-1')).toBeInTheDocument()
    expect(screen.queryByTestId('accept-seek-2')).not.toBeInTheDocument()
  })

  it('shows Cancel button only for own seeks', async () => {
    mockLoggedIn()

    renderWithProviders(<Lobby />)

    await screen.findByTestId('seeks-table')

    expect(screen.getByTestId('cancel-seek-2')).toBeInTheDocument()
    expect(screen.queryByTestId('cancel-seek-1')).not.toBeInTheDocument()
  })

  it('accepts a seek and navigates to the game', async () => {
    mockLoggedIn()
    mocked.acceptSeek.mockResolvedValue({
      id: 'game-42',
      variant_id: 'standard',
      white: 'my-user-id',
      black: 'other-user',
      lifecycle: 'active',
      time_control: { type: 'real_time', initial_secs: 300, increment_secs: 0 },
      rated: true,
      created_at: '2024-01-01T00:00:00Z',
    })

    renderWithProviders(<Lobby />)

    const acceptBtn = await screen.findByTestId('accept-seek-1')
    fireEvent.click(acceptBtn)

    await waitFor(() => {
      expect(mocked.acceptSeek).toHaveBeenCalledWith('seek-1')
    })
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/game/game-42')
    })
  })

  it('cancels own seek and refreshes the list', async () => {
    mockLoggedIn()
    mocked.cancelSeek.mockResolvedValue({ cancelled: 'seek-2' })

    renderWithProviders(<Lobby />)

    const cancelBtn = await screen.findByTestId('cancel-seek-2')
    fireEvent.click(cancelBtn)

    await waitFor(() => {
      expect(mocked.cancelSeek).toHaveBeenCalledWith('seek-2')
    })
    // listSeeks re-fetched after cancel
    await waitFor(() => {
      expect(mocked.listSeeks).toHaveBeenCalledTimes(2)
    })
  })

  it('shows an error message when accept fails', async () => {
    mockLoggedIn()
    mocked.acceptSeek.mockRejectedValue(new Error('Seek already taken'))

    renderWithProviders(<Lobby />)

    const acceptBtn = await screen.findByTestId('accept-seek-1')
    fireEvent.click(acceptBtn)

    await screen.findByTestId('seek-list-msg')
    expect(screen.getByTestId('seek-list-msg')).toHaveTextContent('Seek already taken')
  })

  it('shows empty-state row when no seeks exist', async () => {
    mockLoggedIn()
    mocked.listSeeks.mockResolvedValue({ seeks: [] })

    renderWithProviders(<Lobby />)

    await screen.findByTestId('seeks-table')
    expect(screen.getByText(/no open seeks/i)).toBeInTheDocument()
  })
})

describe('Lobby page — create-seek form', () => {
  it('shows a login prompt when logged out instead of the form', async () => {
    mockLoggedOut()

    renderWithProviders(<Lobby />)

    expect(await screen.findByTestId('create-seek-login-prompt')).toBeInTheDocument()
    expect(screen.queryByTestId('create-seek-form')).not.toBeInTheDocument()
  })

  it('renders the form with variant options in the combobox when logged in', async () => {
    mockLoggedIn()

    renderWithProviders(<Lobby />)

    await screen.findByTestId('create-seek-form')
    // The combobox lists options once opened (focused).
    fireEvent.focus(screen.getByTestId('seek-variant'))
    expect(screen.getByRole('option', { name: 'Standard' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Crazyhouse' })).toBeInTheDocument()
  })

  it('filters the variant combobox and selecting sets variant_id on submit', async () => {
    mockLoggedIn()
    mockCreateSeek.mockResolvedValue({ status: 'queued', seek_id: 'seek-new' })

    renderWithProviders(<Lobby />)

    await screen.findByTestId('create-seek-form')

    const input = screen.getByTestId('seek-variant')
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'crazy' } })

    // Standard is filtered out; only Crazyhouse remains.
    expect(screen.queryByRole('option', { name: 'Standard' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: 'Crazyhouse' }))

    fireEvent.click(screen.getByTestId('seek-submit'))

    await waitFor(() => {
      expect(mockCreateSeek).toHaveBeenCalledWith({
        variant_id: 'crazyhouse',
        time_control: { type: 'real_time', initial_secs: 300, increment_secs: 0 },
        rated: true,
        color_preference: 'random',
      })
    })
  })

  it('submits createSeek with the correct body and navigates when paired', async () => {
    mockLoggedIn()
    mockCreateSeek.mockResolvedValue({
      status: 'paired',
      game: {
        id: 'game-99',
        variant_id: 'standard',
        white: 'my-user-id',
        black: 'other-user',
        lifecycle: 'active',
        time_control: { type: 'real_time', initial_secs: 300, increment_secs: 0 },
        rated: true,
        created_at: '2024-01-01T00:00:00Z',
      },
    })

    renderWithProviders(<Lobby />)

    await screen.findByTestId('create-seek-form')

    // Change rated to false
    const ratedCheckbox = screen.getByTestId('seek-rated')
    fireEvent.click(ratedCheckbox)

    // Change color to white
    fireEvent.change(screen.getByTestId('seek-color'), { target: { value: 'white' } })

    fireEvent.click(screen.getByTestId('seek-submit'))

    await waitFor(() => {
      expect(mockCreateSeek).toHaveBeenCalledWith({
        variant_id: 'standard',
        time_control: { type: 'real_time', initial_secs: 300, increment_secs: 0 },
        rated: false,
        color_preference: 'white',
      })
    })
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/game/game-99')
    })
  })

  it('submits createSeek and shows info message when queued', async () => {
    mockLoggedIn()
    mockCreateSeek.mockResolvedValue({ status: 'queued', seek_id: 'seek-new' })

    renderWithProviders(<Lobby />)

    await screen.findByTestId('create-seek-form')

    fireEvent.click(screen.getByTestId('seek-submit'))

    await waitFor(() => {
      expect(mockCreateSeek).toHaveBeenCalledWith({
        variant_id: 'standard',
        time_control: { type: 'real_time', initial_secs: 300, increment_secs: 0 },
        rated: true,
        color_preference: 'random',
      })
    })

    await screen.findByTestId('seek-form-msg')
    expect(screen.getByTestId('seek-form-msg')).toHaveTextContent(/waiting for an opponent/i)
  })

  it('shows an error message when createSeek fails', async () => {
    mockLoggedIn()
    mockCreateSeek.mockRejectedValue(new Error('Server error'))

    renderWithProviders(<Lobby />)

    await screen.findByTestId('create-seek-form')
    fireEvent.click(screen.getByTestId('seek-submit'))

    await screen.findByTestId('seek-form-msg')
    expect(screen.getByTestId('seek-form-msg')).toHaveTextContent('Server error')
  })
})
