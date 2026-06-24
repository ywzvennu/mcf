/**
 * SIWE auth context object, value types, and the {@link useAuth} hook.
 *
 * Kept separate from the `AuthProvider` component so that the provider file
 * only exports a component (Fast Refresh hygiene).
 */
import { createContext, useContext } from 'react'

/** A persisted authenticated session. */
export interface Session {
  /** Bearer JWT presented on authenticated requests. */
  token: string
  /** Stable user identifier returned by the server. */
  userId: string
  /** The authenticated wallet address (server-recovered). */
  address: string
}

/** Coarse status of the login flow, for driving UI. */
export type AuthStatus = 'idle' | 'connecting' | 'authenticating' | 'authenticated' | 'error'

/** The value exposed by {@link useAuth}. */
export interface AuthContextValue {
  /** The currently connected wallet address, if any. */
  address: string | undefined
  /** Whether a wallet is connected. */
  isConnected: boolean
  /** The active session, or `null` when not signed in. */
  session: Session | null
  /** Current flow status. */
  status: AuthStatus
  /** The last error, if the flow failed. */
  error: Error | null
  /** Run the full connect → nonce → sign → verify handshake. */
  login: () => Promise<void>
  /** Clear the session/token and disconnect the wallet. */
  logout: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

/**
 * Access the SIWE auth context. Throws if used outside `AuthProvider`.
 */
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}
