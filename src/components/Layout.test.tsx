/**
 * The top nav renders the brand, all primary links, and the ConnectWallet
 * control. `useAuth`/`ConnectWallet` are mocked at the module boundary.
 */
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { Layout } from './Layout'

vi.mock('../auth', async () => {
  const actual = await vi.importActual<typeof import('../auth')>('../auth')
  return {
    ...actual,
    ConnectWallet: () => <div data-testid="connect-wallet">connect</div>,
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
})
