/**
 * wagmi configuration for the MCF client.
 *
 * A deliberately minimal setup: a single injected (EIP-1193 / EIP-6963) browser
 * wallet connector such as MetaMask, on Ethereum mainnet. No WalletConnect
 * project id is needed because we only ever talk to the wallet to request a
 * SIWE signature — chain RPC access is not required for login.
 */
import { createConfig, http } from 'wagmi'
import { mainnet } from 'wagmi/chains'
import { injected } from 'wagmi/connectors'

/**
 * The shared wagmi config. Wrapped by {@link Providers} and consumed by the
 * wagmi hooks used inside {@link useAuth}.
 */
export const wagmiConfig = createConfig({
  chains: [mainnet],
  connectors: [injected()],
  transports: {
    [mainnet.id]: http(),
  },
})

declare module 'wagmi' {
  interface Register {
    config: typeof wagmiConfig
  }
}
