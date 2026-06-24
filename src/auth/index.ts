/**
 * Public surface of the SIWE auth module.
 *
 * `main.tsx` can wrap the app in {@link Providers}; components use
 * {@link useAuth} and {@link ConnectWallet}.
 */
export { AuthProvider } from './AuthContext'
export { useAuth } from './context'
export type { AuthContextValue, AuthStatus, Session } from './context'
export { ConnectWallet } from './ConnectWallet'
export { Providers } from './Providers'
export { wagmiConfig } from './config'
