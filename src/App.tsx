import { apiBaseUrl } from './config'
import './App.css'

/**
 * Application shell. Feature pages (login, lobby, game board, challenges, …) are
 * built out in follow-up work; this is the seed shell the rest hangs off.
 */
function App() {
  return (
    <main className="app">
      <h1>MCF</h1>
      <p className="tagline">Modular Chess Frontend — web client for the MCS server.</p>
      <p className="server">
        API server: <code>{apiBaseUrl}</code>
      </p>
    </main>
  )
}

export default App
