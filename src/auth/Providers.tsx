/**
 * App-level provider wrapper for wallet + data-fetching context.
 *
 * Wraps children in wagmi's `WagmiProvider` and react-query's
 * `QueryClientProvider` (wagmi requires react-query), then the
 * {@link AuthProvider} so `useAuth()` is available everywhere below.
 *
 * `main.tsx` can adopt this by wrapping `<App />` — it does not restructure the
 * rest of the app.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { WagmiProvider } from 'wagmi'
import { AuthProvider } from './AuthContext'
import { wagmiConfig } from './config'

const queryClient = new QueryClient()

export interface ProvidersProps {
  children: ReactNode
}

/**
 * Composes the wallet (wagmi), data-fetching (react-query), and auth contexts.
 */
export function Providers({ children }: ProvidersProps) {
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>{children}</AuthProvider>
      </QueryClientProvider>
    </WagmiProvider>
  )
}
