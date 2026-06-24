/**
 * 404 fallback page.
 */
import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <section className="placeholder">
      <h1>Not found</h1>
      <p>The page you were looking for does not exist.</p>
      <Link className="btn btn--primary" to="/">
        Back home
      </Link>
    </section>
  )
}
