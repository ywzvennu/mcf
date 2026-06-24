/**
 * Wallet connect / sign-in button driven by {@link useAuth}.
 *
 * When signed out it shows a "Connect wallet" button that runs the full SIWE
 * login flow; when signed in it shows the truncated address and a "Sign out"
 * button. Errors from the flow are surfaced inline.
 */
import { useAuth } from './context'

/** Truncate a 0x address to `0x1234…abcd` for display. */
function shortAddress(address: string): string {
  return address.length > 10 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address
}

export function ConnectWallet() {
  const { session, status, error, login, logout } = useAuth()
  const busy = status === 'connecting' || status === 'authenticating'

  if (session) {
    return (
      <div className="connect-wallet" data-testid="connect-wallet">
        <span data-testid="wallet-address">{shortAddress(session.address)}</span>
        <button type="button" onClick={() => void logout()} data-testid="logout-button">
          Sign out
        </button>
      </div>
    )
  }

  return (
    <div className="connect-wallet" data-testid="connect-wallet">
      <button type="button" onClick={() => void login()} disabled={busy} data-testid="login-button">
        {status === 'connecting'
          ? 'Connecting…'
          : status === 'authenticating'
            ? 'Signing in…'
            : 'Connect wallet'}
      </button>
      {error && (
        <p role="alert" className="connect-wallet__error" data-testid="login-error">
          {error.message}
        </p>
      )}
    </div>
  )
}
