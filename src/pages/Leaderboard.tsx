/**
 * Leaderboard page.
 *
 * A variant selector (populated from `getVariants`) drives the ranked list from
 * `getLeaderboard(variant)`. The selected variant is reflected in the URL query
 * (`?variant=`) so the view is linkable.
 */
import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { getLeaderboard, getVariants } from '../api/client'
import './Leaderboard.css'

/** Truncate a 0x address to `0x1234…abcd` for display. */
function shortAddress(address: string): string {
  return address.length > 10 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address
}

export default function Leaderboard() {
  const [params, setParams] = useSearchParams()

  const variantsQuery = useQuery({ queryKey: ['variants'], queryFn: getVariants })
  const variants = variantsQuery.data?.variants ?? []

  // Selected variant: URL param if present and valid, else the first variant.
  const requested = params.get('variant')
  const selected =
    requested && variants.some((v) => v.id === requested) ? requested : (variants[0]?.id ?? null)

  const leaderboardQuery = useQuery({
    queryKey: ['leaderboard', selected],
    queryFn: () => getLeaderboard(selected as string),
    enabled: selected !== null,
  })

  return (
    <section className="leaderboard">
      <h1>Leaderboard</h1>

      <label className="leaderboard__select">
        Variant
        <select
          value={selected ?? ''}
          onChange={(e) => setParams({ variant: e.target.value })}
          disabled={variants.length === 0}
          data-testid="variant-select"
        >
          {variants.map((variant) => (
            <option key={variant.id} value={variant.id}>
              {variant.display_name}
            </option>
          ))}
        </select>
      </label>

      {leaderboardQuery.isLoading && <p>Loading rankings…</p>}
      {leaderboardQuery.isError && <p role="alert">Could not load the leaderboard.</p>}

      {leaderboardQuery.data && (
        <table className="leaderboard__table" data-testid="leaderboard-table">
          <thead>
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">Player</th>
              <th scope="col">Rating</th>
            </tr>
          </thead>
          <tbody>
            {leaderboardQuery.data.entries.map((entry, index) => (
              <tr key={entry.user_id}>
                <td>{index + 1}</td>
                <td>
                  <Link to={`/users/${entry.user_id}`}>
                    {entry.address ? shortAddress(entry.address) : entry.user_id}
                  </Link>
                </td>
                <td>{Math.round(entry.rating.value)}</td>
              </tr>
            ))}
            {leaderboardQuery.data.entries.length === 0 && (
              <tr>
                <td colSpan={3}>No ranked players yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </section>
  )
}
