/**
 * Tests for the SIWE auth context.
 *
 * Everything external is mocked at the module boundary: the wagmi hooks
 * (`useAccount`, `useConnect`, `useDisconnect`, `useSignMessage`) and the api
 * client. No real wallet or network is touched. The tests assert the login
 * sequence (nonce → sign the returned message → verify → token set + session
 * stored) and that logout clears state.
 */
import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as client from '../api/client'
import { AuthProvider } from './AuthContext'
import { ConnectWallet } from './ConnectWallet'
import { useAuth } from './context'

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock('../api/client', () => ({
  getNonce: vi.fn(),
  verify: vi.fn(),
  setToken: vi.fn(),
  logout: vi.fn(),
}))

// Mutable wallet state the mocked wagmi hooks read from.
const wallet = {
  address: undefined as string | undefined,
  isConnected: false,
}

const connectAsync = vi.fn()
const disconnectAsync = vi.fn()
const signMessageAsync = vi.fn()
const fakeConnector = { id: 'injected', name: 'Injected' }

vi.mock('wagmi', () => ({
  useAccount: () => ({
    address: wallet.address,
    isConnected: wallet.isConnected,
    connector: wallet.isConnected ? fakeConnector : undefined,
  }),
  useConnect: () => ({ connectAsync, connectors: [fakeConnector] }),
  useDisconnect: () => ({ disconnectAsync }),
  useSignMessage: () => ({ signMessageAsync }),
}))

const mockedClient = vi.mocked(client, true)

function wrapper({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>
}

const ADDRESS = '0x1111111111111111111111111111111111111111'
const NONCE_MESSAGE = 'localhost wants you to sign in...\nNonce: abc123'

beforeEach(() => {
  wallet.address = undefined
  wallet.isConnected = false
  localStorage.clear()
  vi.clearAllMocks()
  connectAsync.mockResolvedValue({ accounts: [ADDRESS] })
  disconnectAsync.mockResolvedValue(undefined)
  signMessageAsync.mockResolvedValue('0xsignature')
  mockedClient.logout.mockResolvedValue(undefined)
  mockedClient.getNonce.mockResolvedValue({
    message: NONCE_MESSAGE,
    challenge: {
      domain: 'localhost',
      address: ADDRESS,
      uri: 'http://localhost',
      chain_id: 1,
      nonce: 'abc123',
      issued_at: '2026-01-01T00:00:00Z',
      statement: 'Sign in',
      expiration: '2026-01-01T01:00:00Z',
    },
  })
  mockedClient.verify.mockResolvedValue({
    token: 'jwt.token.here',
    user_id: 'user-1',
    address: ADDRESS,
  })
})

afterEach(() => {
  localStorage.clear()
})

// ---------------------------------------------------------------------------
// useAuth guard
// ---------------------------------------------------------------------------

describe('useAuth', () => {
  it('throws when used outside an AuthProvider', () => {
    expect(() => renderHook(() => useAuth())).toThrow(/within an AuthProvider/)
  })

  it('starts idle with no session', () => {
    const { result } = renderHook(() => useAuth(), { wrapper })
    expect(result.current.session).toBeNull()
    expect(result.current.status).toBe('idle')
    expect(result.current.isConnected).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// login sequence
// ---------------------------------------------------------------------------

describe('login', () => {
  it('runs connect → nonce → sign → verify and sets token + session', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper })

    await act(async () => {
      await result.current.login()
    })

    // Connected the wallet (was disconnected).
    expect(connectAsync).toHaveBeenCalledWith({ connector: fakeConnector })

    // Fetched a nonce for the connected address.
    expect(mockedClient.getNonce).toHaveBeenCalledWith(ADDRESS)

    // Signed the EXACT message returned by the server.
    expect(signMessageAsync).toHaveBeenCalledWith({ message: NONCE_MESSAGE })

    // Verified with the signed message + signature.
    expect(mockedClient.verify).toHaveBeenCalledWith({
      message: NONCE_MESSAGE,
      signature: '0xsignature',
    })

    // Token injected into the api client.
    expect(mockedClient.setToken).toHaveBeenCalledWith('jwt.token.here')

    // Session stored in state and persisted to localStorage.
    expect(result.current.session).toEqual({
      token: 'jwt.token.here',
      userId: 'user-1',
      address: ADDRESS,
    })
    expect(result.current.status).toBe('authenticated')
    expect(JSON.parse(localStorage.getItem('mcf.session')!)).toEqual({
      token: 'jwt.token.here',
      userId: 'user-1',
      address: ADDRESS,
    })
  })

  it('skips connect when a wallet is already connected', async () => {
    wallet.address = ADDRESS
    wallet.isConnected = true

    const { result } = renderHook(() => useAuth(), { wrapper })
    await act(async () => {
      await result.current.login()
    })

    expect(connectAsync).not.toHaveBeenCalled()
    expect(mockedClient.getNonce).toHaveBeenCalledWith(ADDRESS)
    expect(result.current.status).toBe('authenticated')
  })

  it('surfaces an error and sets error status when verify fails', async () => {
    mockedClient.verify.mockRejectedValue(new Error('nonce already used'))

    const { result } = renderHook(() => useAuth(), { wrapper })
    await act(async () => {
      await expect(result.current.login()).rejects.toThrow('nonce already used')
    })

    expect(result.current.status).toBe('error')
    expect(result.current.error?.message).toBe('nonce already used')
    expect(result.current.session).toBeNull()
    // No token should have been set on failure.
    expect(mockedClient.setToken).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------
// logout
// ---------------------------------------------------------------------------

describe('logout', () => {
  it('calls POST /auth/logout, clears the token, session, storage, and disconnects', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper })

    await act(async () => {
      await result.current.login()
    })
    expect(result.current.session).not.toBeNull()

    await act(async () => {
      await result.current.logout()
    })

    expect(mockedClient.logout).toHaveBeenCalled()
    expect(result.current.session).toBeNull()
    expect(result.current.status).toBe('idle')
    expect(mockedClient.setToken).toHaveBeenLastCalledWith(null)
    expect(disconnectAsync).toHaveBeenCalled()
    expect(localStorage.getItem('mcf.session')).toBeNull()
  })

  it('still clears local state when POST /auth/logout fails', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper })

    await act(async () => {
      await result.current.login()
    })

    mockedClient.logout.mockRejectedValue(new Error('network error'))

    await act(async () => {
      await result.current.logout()
    })

    // Local state cleared even when the network call fails.
    expect(result.current.session).toBeNull()
    expect(result.current.status).toBe('idle')
  })
})

// ---------------------------------------------------------------------------
// session restoration
// ---------------------------------------------------------------------------

describe('session restoration', () => {
  it('restores a persisted session and re-injects the token on mount', () => {
    localStorage.setItem(
      'mcf.session',
      JSON.stringify({ token: 'stored.jwt', userId: 'user-9', address: ADDRESS }),
    )

    const { result } = renderHook(() => useAuth(), { wrapper })

    expect(result.current.session).toEqual({
      token: 'stored.jwt',
      userId: 'user-9',
      address: ADDRESS,
    })
    expect(result.current.status).toBe('authenticated')
    expect(mockedClient.setToken).toHaveBeenCalledWith('stored.jwt')
  })

  it('ignores malformed persisted session data', () => {
    localStorage.setItem('mcf.session', '{ not valid json')
    const { result } = renderHook(() => useAuth(), { wrapper })
    expect(result.current.session).toBeNull()
    expect(result.current.status).toBe('idle')
  })
})

// ---------------------------------------------------------------------------
// ConnectWallet component
// ---------------------------------------------------------------------------

describe('ConnectWallet', () => {
  it('runs login when the connect button is clicked', async () => {
    const user = userEvent.setup()
    render(
      <AuthProvider>
        <ConnectWallet />
      </AuthProvider>,
    )

    await user.click(screen.getByTestId('login-button'))

    await waitFor(() => {
      expect(screen.getByTestId('wallet-address')).toBeInTheDocument()
    })
    expect(mockedClient.verify).toHaveBeenCalled()
  })

  it('shows the address and signs out', async () => {
    const user = userEvent.setup()
    render(
      <AuthProvider>
        <ConnectWallet />
      </AuthProvider>,
    )

    await user.click(screen.getByTestId('login-button'))
    await waitFor(() => expect(screen.getByTestId('logout-button')).toBeInTheDocument())

    await user.click(screen.getByTestId('logout-button'))

    await waitFor(() => {
      expect(screen.getByTestId('login-button')).toBeInTheDocument()
    })
    expect(disconnectAsync).toHaveBeenCalled()
  })
})
