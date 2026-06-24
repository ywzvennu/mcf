import { AppRoutes } from './routes'

/**
 * Application shell. Renders the central route table ({@link AppRoutes}); the
 * router itself is mounted in `main.tsx` alongside the wallet/query/auth
 * providers.
 */
function App() {
  return <AppRoutes />
}

export default App
