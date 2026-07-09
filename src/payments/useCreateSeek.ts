/**
 * Payment-aware seek creation (x402 pay-and-retry).
 *
 * When the MCS server's x402 gate is enabled, `POST /seeks` answers the first
 * request with `402 Payment Required` and Coinbase x402 v1 terms
 * (`PaymentRequiredResponse` → `accepts: PaymentRequirements[]`). The client
 * must sign an EIP-3009 `transferWithAuthorization` with its wallet and retry
 * the request carrying an `X-PAYMENT` header.
 *
 * This hook delegates that handshake to the official `x402-fetch` client:
 * `wrapFetchWithPayment(fetch, walletClient)` returns a `fetch` that
 * transparently handles a 402 by signing with the wallet and retrying. It
 * passes any non-402 response straight through, so wrapping is safe even when
 * the gate is OFF — an ordinary seek is then created with no wallet prompt.
 *
 * `x402-fetch` expects a viem wallet client; we source one from wagmi via
 * {@link useWalletClient} (mcf already runs inside `WagmiProvider`) and extend
 * it with `publicActions` so it satisfies the library's signer type. When no
 * wallet is available we fall back to the plain, unwrapped call.
 */
import { useCallback, useMemo, useState } from 'react'
import { publicActions } from 'viem'
import { useWalletClient } from 'wagmi'
import { wrapFetchWithPayment } from 'x402-fetch'
import { createSeek as apiCreateSeek, type FetchLike } from '../api/client'
import type { CreateSeekRequest, CreateSeekResponse } from '../api/types'

export interface UseCreateSeek {
  /** Create a seek, transparently paying via x402 if the server demands it. */
  createSeek: (body: CreateSeekRequest) => Promise<CreateSeekResponse>
  /** True while a 402 has been received and the wallet is settling payment. */
  isPaying: boolean
}

/**
 * Returns a seek creator wired to the connected wallet for x402 payments, plus
 * an `isPaying` flag the UI can use to prompt the user to confirm in-wallet.
 */
export function useCreateSeek(): UseCreateSeek {
  const { data: walletClient } = useWalletClient()
  const [isPaying, setIsPaying] = useState(false)

  const paidFetch = useMemo<FetchLike | undefined>(() => {
    if (!walletClient) return undefined

    // A viem WalletClient carries WalletActions only; `x402-fetch`'s signer type
    // wants PublicActions too, so extend it (purely additive, no RPC is made
    // while signing an off-chain EIP-3009 authorization).
    const signer = walletClient.extend(publicActions)

    // Observe the initial 402 so the UI can reflect the "confirm in wallet"
    // step. `x402-fetch` calls this inner fetch, then signs + retries on a 402.
    const notifyingFetch: typeof fetch = async (input, init) => {
      const res = await fetch(input, init)
      if (res.status === 402) setIsPaying(true)
      return res
    }

    return wrapFetchWithPayment(notifyingFetch, signer)
  }, [walletClient])

  const createSeek = useCallback(
    async (body: CreateSeekRequest): Promise<CreateSeekResponse> => {
      setIsPaying(false)
      try {
        return await apiCreateSeek(body, paidFetch)
      } finally {
        setIsPaying(false)
      }
    },
    [paidFetch],
  )

  return { createSeek, isPaying }
}
