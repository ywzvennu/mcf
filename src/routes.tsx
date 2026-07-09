/**
 * Central route table for the app.
 *
 * All routes are nested under the shared {@link Layout} (top nav + page frame).
 * Pages are lazy-loaded so each feature ships in its own chunk.
 *
 * Adding a new page is a ONE-LINE change: append a `<Route>` in the marked
 * section below and add a `lazy(...)` import. The Game (#9), Lobby (#10), and
 * Challenges (#11) issues replace the placeholder modules referenced here.
 */
import { lazy } from 'react'
import { Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'

// --- Shell pages (this issue, #12) -----------------------------------------
const Home = lazy(() => import('./pages/Home'))
const Leaderboard = lazy(() => import('./pages/Leaderboard'))
const Profile = lazy(() => import('./pages/Profile'))

// --- Feature pages (placeholders replaced by #9 / #10 / #11) ----------------
const Lobby = lazy(() => import('./pages/Lobby'))
const Challenges = lazy(() => import('./pages/Challenges'))
const Game = lazy(() => import('./pages/Game'))
const Variants = lazy(() => import('./pages/Variants'))

// --- Misc -------------------------------------------------------------------
const NotFound = lazy(() => import('./pages/NotFound'))

/**
 * The application's route table. New routes go in the section that matches the
 * page's owning issue.
 */
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        {/* Shell pages (#12) */}
        <Route index element={<Home />} />
        <Route path="leaderboard" element={<Leaderboard />} />
        <Route path="profile" element={<Profile />} />
        <Route path="users/:id" element={<Profile />} />

        {/* Feature pages — replace placeholders in #9 / #10 / #11 */}
        <Route path="lobby" element={<Lobby />} />
        <Route path="challenges" element={<Challenges />} />
        <Route path="game/:id" element={<Game />} />
        <Route path="variants" element={<Variants />} />

        {/* Fallback */}
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
