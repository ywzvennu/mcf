/**
 * The top nav renders the brand, all primary links, the ConnectWallet control,
 * and a Logout button when authenticated. `useAuth`/`ConnectWallet` are mocked
 * at the module boundary.
 */
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { Layout } from './Layout'

const authState = {
  session: null as { token: string; userId: string; address: string } | null,
  logout: vi.fn(),
}

vi.mock('../auth', async () => {
  const actual = await vi.importActual<typeof import('../auth')>('../auth')
  return {
    ...actual,
    ConnectWallet: () => <div data-testid="connect-wallet">connect</div>,
    useAuth: () => authState,
  }
})

function renderNav() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<p>home content</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('Layout nav', () => {
  it('renders the brand and all primary links', () => {
    renderNav()
    expect(screen.getByRole('link', { name: /MCF/i })).toBeInTheDocument()
    for (const label of ['Home', 'Lobby', 'Challenges', 'Leaderboard', 'Profile']) {
      expect(screen.getByRole('link', { name: label })).toBeInTheDocument()
    }
  })

  it('renders the ConnectWallet control', () => {
    renderNav()
    expect(screen.getByTestId('connect-wallet')).toBeInTheDocument()
  })

  it('links point at the expected routes', () => {
    renderNav()
    expect(screen.getByRole('link', { name: 'Lobby' })).toHaveAttribute('href', '/lobby')
    expect(screen.getByRole('link', { name: 'Challenges' })).toHaveAttribute('href', '/challenges')
    expect(screen.getByRole('link', { name: 'Leaderboard' })).toHaveAttribute(
      'href',
      '/leaderboard',
    )
  })

  it('does not show Logout when not authenticated', () => {
    authState.session = null
    renderNav()
    expect(screen.queryByTestId('nav-logout')).not.toBeInTheDocument()
  })

  it('shows a Logout button when authenticated and calls logout on click', async () => {
    authState.session = { token: 'tok', userId: 'u1', address: '0xabc' }
    authState.logout = vi.fn().mockResolvedValue(undefined)
    const user = userEvent.setup()
    renderNav()
    const btn = screen.getByTestId('nav-logout')
    expect(btn).toBeInTheDocument()
    await user.click(btn)
    expect(authState.logout).toHaveBeenCalledTimes(1)
  })
})
