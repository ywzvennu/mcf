/**
 * Home / landing page.
 *
 * Brief intro, the list of available variants from the server, and primary
 * calls to action. When the visitor is not signed in we prompt them to connect
 * a wallet instead of surfacing the play CTAs.
 */
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { getVariants } from '../api/client'
import { ConnectWallet, useAuth } from '../auth'
import './Home.css'

export default function Home() {
  const { session } = useAuth()
  const { data, isLoading, isError } = useQuery({ queryKey: ['variants'], queryFn: getVariants })

  return (
    <section className="home">
      <h1 className="home__title">Modular Chess</h1>
      <p className="home__tagline">
        Play wallet-authenticated chess and chess variants on the MCS server.
      </p>

      {session ? (
        <div className="home__cta" data-testid="home-cta">
          <Link className="btn btn--primary" to="/lobby">
            Play
          </Link>
          <Link className="btn" to="/lobby">
            Lobby
          </Link>
          <Link className="btn" to="/challenges">
            Challenges
          </Link>
        </div>
      ) : (
        <div className="home__connect" data-testid="home-connect">
          <p>Connect your wallet to start playing.</p>
          <ConnectWallet />
        </div>
      )}

      <section className="home__variants" aria-labelledby="variants-heading">
        <h2 id="variants-heading">Available variants</h2>
        {isLoading && <p>Loading variants…</p>}
        {isError && <p role="alert">Could not load variants.</p>}
        {data && (
          <ul className="variant-list" data-testid="variant-list">
            {data.variants.map((variant) => (
              <li key={variant.id} className="variant-list__item">
                <span className="variant-list__name">{variant.display_name}</span>
                <Link
                  className="variant-list__link"
                  to={`/leaderboard?variant=${encodeURIComponent(variant.id)}`}
                >
                  Leaderboard
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  )
}
