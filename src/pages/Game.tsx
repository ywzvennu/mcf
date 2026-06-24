/**
 * Game board page — PLACEHOLDER.
 *
 * Implemented in issue #9. For now this renders a "coming soon" notice so the
 * `/game/:id` route exists. Replace the body of this module in #9.
 */
import { useParams } from 'react-router-dom'
import { Placeholder } from '../components/Placeholder'

export default function Game() {
  const { id } = useParams<{ id: string }>()
  return <Placeholder title="Game" issue={9} detail={id ? `Game ${id}` : undefined} />
}
