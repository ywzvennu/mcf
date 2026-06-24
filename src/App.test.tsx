/**
 * Routing smoke test: the app renders the Home page at `/` and the 404 page for
 * an unknown path. The api client and `useAuth` are mocked at the module
 * boundary so no wallet or network is touched.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

vi.mock('./api/client', () => ({
  getVariants: vi.fn(() => Promise.resolve({ variants: [] })),
}))

vi.mock('./auth', async () => {
  const actual = await vi.importActual<typeof import('./auth')>('./auth')
  return {
    ...actual,
    useAuth: vi.fn(() => ({ session: null })),
    ConnectWallet: () => <div data-testid="connect-wallet">connect</div>,
  }
})

function renderAt(route: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('App routing', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders the Home page at /', async () => {
    renderAt('/')
    expect(await screen.findByRole('heading', { name: 'Modular Chess' })).toBeInTheDocument()
  })

  it('renders the 404 page for an unknown route', async () => {
    renderAt('/does-not-exist')
    expect(await screen.findByRole('heading', { name: 'Not found' })).toBeInTheDocument()
  })
})
