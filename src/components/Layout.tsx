/**
 * Shared application layout: top navigation bar plus the routed page content.
 *
 * Used as the element of the parent route in {@link AppRoutes}; child routes
 * render into the {@link Outlet}.
 */
import { Suspense } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { ConnectWallet, useAuth } from '../auth'
import './Layout.css'

const NAV_LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/lobby', label: 'Lobby', end: false },
  { to: '/variants', label: 'Variants', end: false },
  { to: '/challenges', label: 'Challenges', end: false },
  { to: '/leaderboard', label: 'Leaderboard', end: false },
  { to: '/profile', label: 'Profile', end: false },
] as const

export function Layout() {
  const { session, logout } = useAuth()

  return (
    <div className="layout">
      <header className="nav" data-testid="nav">
        <NavLink to="/" className="nav__brand" end>
          <span className="nav__logo" aria-hidden="true">
            ♞
          </span>
          MCF
        </NavLink>

        <nav className="nav__links" aria-label="Primary">
          {NAV_LINKS.map(({ to, label, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => (isActive ? 'nav__link nav__link--active' : 'nav__link')}
            >
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="nav__auth">
          <ConnectWallet />
          {session && (
            <button
              type="button"
              className="nav__logout"
              data-testid="nav-logout"
              onClick={() => void logout()}
            >
              Logout
            </button>
          )}
        </div>
      </header>

      <main className="layout__content">
        <Suspense fallback={<p className="layout__loading">Loading…</p>}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}
