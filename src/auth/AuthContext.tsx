/**
 * Sign-In with Ethereum (SIWE) auth provider.
 *
 * Renders the {@link AuthContext} provider whose value (see `useAuth`)
 * orchestrates the wallet-login handshake against the MCS server:
 *
 *  1. ensure a browser wallet is connected (connecting it if needed),
 *  2. `getNonce(address)` to fetch the canonical SIWE message,
 *  3. sign that **exact** message with the wallet,
 *  4. `verify({ message, signature })` to mint a session JWT,
 *  5. inject the token into the api client and persist the session.
 *
 * The session is held in React state and mirrored to `localStorage` so it
 * survives a page reload; on mount it is restored and the token re-injected.
 * Validation is lazy — a stale token simply causes the next authenticated
 * request to 401, at which point the caller can `logout()`.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAccount, useConnect, useDisconnect, useSignMessage } from 'wagmi'
import * as client from '../api/client'
import { AuthContext, type AuthContextValue, type AuthStatus, type Session } from './context'

// ---------------------------------------------------------------------------
// Session persistence
// ---------------------------------------------------------------------------

const STORAGE_KEY = 'mcf.session'

function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<Session>
    if (
      typeof parsed.token === 'string' &&
      typeof parsed.userId === 'string' &&
      typeof parsed.address === 'string'
    ) {
      return { token: parsed.token, userId: parsed.userId, address: parsed.address }
    }
    return null
  } catch {
    return null
  }
}

function saveSession(session: Session | null): void {
  try {
    if (session) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session))
    } else {
      localStorage.removeItem(STORAGE_KEY)
    }
  } catch {
    // Storage may be unavailable (private mode / SSR); the in-memory session
    // still works for the current page.
  }
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export interface AuthProviderProps {
  children: ReactNode
}

/**
 * Provides the SIWE auth context. Must be rendered inside `WagmiProvider` and
 * `QueryClientProvider` (see `Providers`).
 */
export function AuthProvider({ children }: AuthProviderProps) {
  const { address, isConnected, connector } = useAccount()
  const { connectAsync, connectors } = useConnect()
  const { disconnectAsync } = useDisconnect()
  const { signMessageAsync } = useSignMessage()

  const [session, setSession] = useState<Session | null>(null)
  const [status, setStatus] = useState<AuthStatus>('idle')
  const [error, setError] = useState<Error | null>(null)

  // Restore a persisted session once on mount and re-inject its token.
  const restored = useRef(false)
  useEffect(() => {
    if (restored.current) return
    restored.current = true
    const stored = loadSession()
    if (stored) {
      client.setToken(stored.token)
      setSession(stored)
      setStatus('authenticated')
    }
  }, [])

  const persist = useCallback((next: Session | null) => {
    setSession(next)
    saveSession(next)
    client.setToken(next ? next.token : null)
  }, [])

  const login = useCallback(async () => {
    setError(null)
    try {
      // 1. Ensure a wallet is connected; connect the injected one if not.
      let activeAddress = address
      if (!isConnected || !activeAddress) {
        setStatus('connecting')
        const target = connector ?? connectors[0]
        if (!target) {
          throw new Error('No wallet connector available. Is a browser wallet installed?')
        }
        const result = await connectAsync({ connector: target })
        activeAddress = result.accounts[0]
      }
      if (!activeAddress) {
        throw new Error('Wallet did not return an address')
      }

      // 2. Fetch the canonical SIWE message for this address.
      setStatus('authenticating')
      const { message } = await client.getNonce(activeAddress)

      // 3. Sign the EXACT message returned by the server.
      const signature = await signMessageAsync({ message })

      // 4. Verify the signature and receive the session token.
      const verified = await client.verify({ message, signature })

      // 5. Inject the token and persist the session.
      const next: Session = {
        token: verified.token,
        userId: verified.user_id,
        address: verified.address,
      }
      persist(next)
      setStatus('authenticated')
    } catch (err) {
      const e = err instanceof Error ? err : new Error(String(err))
      setError(e)
      setStatus('error')
      throw e
    }
  }, [address, isConnected, connector, connectors, connectAsync, signMessageAsync, persist])

  const logout = useCallback(async () => {
    // Revoke the token server-side first (best-effort — clear local state
    // regardless of whether the network call succeeds).
    try {
      await client.logout()
    } catch {
      // Network failures are ignored; the session is cleared below.
    }
    persist(null)
    setStatus('idle')
    setError(null)
    try {
      await disconnectAsync()
    } catch {
      // Disconnecting is best-effort; the local session is already cleared.
    }
  }, [persist, disconnectAsync])

  const value = useMemo<AuthContextValue>(
    () => ({ address, isConnected, session, status, error, login, logout }),
    [address, isConnected, session, status, error, login, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
