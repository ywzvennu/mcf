/**
 * Lightweight "coming soon" placeholder for routes whose pages are built in
 * follow-up issues (#9 Game, #10 Lobby, #11 Challenges).
 */
import './Placeholder.css'

export interface PlaceholderProps {
  /** Page title to display. */
  title: string
  /** The issue number that will implement this page. */
  issue: number
  /** Optional extra context line (e.g. a resource id). */
  detail?: string
}

export function Placeholder({ title, issue, detail }: PlaceholderProps) {
  return (
    <section className="placeholder" data-testid="placeholder">
      <h1>{title}</h1>
      {detail && <p className="placeholder__detail">{detail}</p>}
      <p>Coming soon — implemented in issue #{issue}.</p>
    </section>
  )
}
