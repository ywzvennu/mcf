/**
 * Tests for the x402 pay-and-retry seek-creation hook.
 *
 * The real `x402-fetch` wrapper and wagmi's `useWalletClient` are mocked: the
 * wrapper mock reproduces the library's contract (call the inner fetch; on a
 * 402, "sign" and retry with an `X-PAYMENT` header) without doing real crypto,
 * so we test *our* wiring — the fallback path, the retry, error propagation,
 * and the `isPaying` signal.
 */
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setToken } from '../api/client'
import type { CreateSeekRequest } from '../api/types'

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockUseWalletClient = vi.fn()
vi.mock('wagmi', () => ({
  useWalletClient: () => mockUseWalletClient(),
}))

// `wrapFetchWithPayment(innerFetch, signer)` → returns a fetch. The mock records
// the args and delegates to a per-test implementation.
const mockWrap = vi.fn()
vi.mock('x402-fetch', () => ({
  wrapFetchWithPayment: (innerFetch: typeof fetch, signer: unknown) => mockWrap(innerFetch, signer),
}))

import { useCreateSeek } from './useCreateSeek'

// ---------------------------------------------------------------------------
// Helpers / fixtures
// ---------------------------------------------------------------------------

function makeResponse(status: number, body: unknown, contentType = 'application/json'): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: String(status),
    headers: { get: () => contentType },
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)),
  } as unknown as Response
}

// A canonical Coinbase x402 v1 402 body (accepts[] with one "exact" requirement).
const PAYMENT_REQUIRED = {
  x402Version: 1,
  accepts: [
    {
      scheme: 'exact',
      network: 'base-sepolia',
      maxAmountRequired: '10000',
      resource: 'http://127.0.0.1:8080/seeks',
      description: 'Post a seek',
      payTo: '0x0000000000000000000000000000000000000001',
      asset: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
      maxTimeoutSeconds: 60,
      extra: null,
    },
  ],
}

const BODY: CreateSeekRequest = {
  variant_id: 'standard',
  time_control: { type: 'unlimited' },
  color_preference: 'random',
}

const SEEK_CREATED = { status: 'queued', seek_id: 'seek-1' }

// A minimal viem-like wallet client: `useCreateSeek` only reads `.extend()`.
const fakeWalletClient = {
  chain: { id: 84532 },
  transport: {},
  extend: () => ({ signer: true }),
}

/** Wrapper impl matching x402-fetch: run inner, on 402 "pay" then retry. */
function payAndRetry(innerFetch: typeof fetch) {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const first = await innerFetch(input, init)
    if (first.status !== 402) return first
    return innerFetch(input, {
      ...init,
      headers: { ...(init?.headers ?? {}), 'X-PAYMENT': 'base64-payment-payload' },
    })
  }
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks()
  setToken('tok')
  mockUseWalletClient.mockReturnValue({ data: fakeWalletClient })
})

afterEach(() => {
  vi.unstubAllGlobals()
  setToken(null)
})

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('useCreateSeek — x402 pay-and-retry', () => {
  it('pays on a 402 and retries, returning the created seek', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(makeResponse(402, PAYMENT_REQUIRED))
      .mockResolvedValueOnce(makeResponse(200, SEEK_CREATED))
    vi.stubGlobal('fetch', fetchMock)
    mockWrap.mockImplementation((inner: typeof fetch) => payAndRetry(inner))

    const { result } = renderHook(() => useCreateSeek())

    let out: unknown
    await act(async () => {
      out = await result.current.createSeek(BODY)
    })

    expect(out).toEqual(SEEK_CREATED)
    // Wrapper wired with the extended signer.
    expect(mockWrap).toHaveBeenCalledTimes(1)
    expect(mockWrap.mock.calls[0][1]).toEqual({ signer: true })
    // Two POSTs: the initial 402 and the paid retry.
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const retryInit = fetchMock.mock.calls[1][1] as RequestInit
    expect((retryInit.headers as Record<string, string>)['X-PAYMENT']).toBe(
      'base64-payment-payload',
    )
    expect(result.current.isPaying).toBe(false)
  })

  it('flips isPaying while the wallet settles, then clears it', async () => {
    let resolveRetry: (r: Response) => void = () => {}
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(makeResponse(402, PAYMENT_REQUIRED))
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveRetry = resolve
          }),
      )
    vi.stubGlobal('fetch', fetchMock)
    mockWrap.mockImplementation((inner: typeof fetch) => payAndRetry(inner))

    const { result } = renderHook(() => useCreateSeek())

    let pending: Promise<unknown>
    act(() => {
      pending = result.current.createSeek(BODY)
    })

    // The 402 arrived → we are awaiting the wallet.
    await waitFor(() => expect(result.current.isPaying).toBe(true))

    await act(async () => {
      resolveRetry(makeResponse(200, SEEK_CREATED))
      await pending
    })

    expect(result.current.isPaying).toBe(false)
  })

  it('surfaces a declined/failed payment and creates no seek', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(makeResponse(402, PAYMENT_REQUIRED))
    vi.stubGlobal('fetch', fetchMock)
    mockWrap.mockImplementation(
      (inner: typeof fetch) => async (input: RequestInfo | URL, init?: RequestInit) => {
        const first = await inner(input, init)
        if (first.status !== 402) return first
        throw new Error('User rejected the request')
      },
    )

    const { result } = renderHook(() => useCreateSeek())

    await expect(result.current.createSeek(BODY)).rejects.toThrow('User rejected the request')
    // No paid retry POST was made.
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(result.current.isPaying).toBe(false)
  })

  it('is unchanged when payments are OFF (200 first) — no wallet prompt', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(makeResponse(200, SEEK_CREATED))
    vi.stubGlobal('fetch', fetchMock)
    // If the wrapper ever tried to pay, this would throw.
    mockWrap.mockImplementation(
      (inner: typeof fetch) => async (input: RequestInfo | URL, init?: RequestInit) => {
        const res = await inner(input, init)
        if (res.status === 402) throw new Error('unexpected payment')
        return res
      },
    )

    const { result } = renderHook(() => useCreateSeek())

    let out: { status: string } | undefined
    await act(async () => {
      out = (await result.current.createSeek(BODY)) as { status: string }
    })

    expect(out?.status).toBe('queued')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(result.current.isPaying).toBe(false)
  })

  it('falls back to a plain request when no wallet is connected', async () => {
    mockUseWalletClient.mockReturnValue({ data: undefined })
    const fetchMock = vi.fn().mockResolvedValueOnce(makeResponse(200, SEEK_CREATED))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useCreateSeek())

    await act(async () => {
      await result.current.createSeek(BODY)
    })

    // Wrapper never built; the request went straight through global fetch.
    expect(mockWrap).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
