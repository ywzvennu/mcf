/**
 * Profile page.
 *
 * Serves two routes:
 *   - `/profile`     — the signed-in user's profile via `getMyProfile`.
 *   - `/users/:id`   — any user's public profile via `getUser`.
 *
 * Shows:
 *   - Address, username, live online status, and account creation date.
 *   - All per-variant ratings with a "Provisional" badge when `provisional`.
 *   - A rating-history chart for the selected variant.
 *   - On the owner's own profile, a username edit form with inline error handling.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  ApiError,
  getMyProfile,
  getUser,
  getUserRatingHistory,
  getUserRatings,
  getUserStatus,
  setUsername,
} from '../api/client'
import type { RatingHistoryEntryDto } from '../api/types'
import { ConnectWallet, useAuth } from '../auth'
import './Profile.css'

// ---------------------------------------------------------------------------
// Inline SVG line chart for rating history
// ---------------------------------------------------------------------------

interface RatingChartProps {
  entries: RatingHistoryEntryDto[]
}

function RatingChart({ entries }: RatingChartProps) {
  if (entries.length === 0) {
    return <p className="rating-history__empty">No history available.</p>
  }

  // Entries are most-recent-first; reverse for chronological order.
  const chronological = [...entries].reverse()
  const values = chronological.map((e) => e.value)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1

  const W = 400
  const H = 120
  const PAD = 12

  const x = (i: number) => PAD + (i / Math.max(chronological.length - 1, 1)) * (W - PAD * 2)
  const y = (v: number) => PAD + ((max - v) / range) * (H - PAD * 2)

  const points = chronological.map((e, i) => `${x(i)},${y(e.value)}`).join(' ')

  return (
    <svg
      className="rating-history__chart"
      viewBox={`0 0 ${W} ${H}`}
      aria-label="Rating history chart"
      role="img"
      data-testid="rating-chart"
    >
      <polyline fill="none" stroke="var(--accent)" strokeWidth="2" points={points} />
      {chronological.map((e, i) => (
        <circle
          key={e.game_id}
          cx={x(i)}
          cy={y(e.value)}
          r="3"
          fill="var(--accent)"
          aria-label={`${Math.round(e.value)}`}
        />
      ))}
      <text x={PAD} y={H - 2} fontSize="10" fill="var(--text)">
        {Math.round(min)}
      </text>
      <text x={PAD} y={PAD + 4} fontSize="10" fill="var(--text)">
        {Math.round(max)}
      </text>
    </svg>
  )
}

// ---------------------------------------------------------------------------
// Username edit form (own profile only)
// ---------------------------------------------------------------------------

interface UsernameFormProps {
  currentUsername: string | null
  onSuccess: () => void
}

function UsernameForm({ currentUsername, onSuccess }: UsernameFormProps) {
  const [value, setValue] = useState(currentUsername ?? '')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const mutation = useMutation({
    mutationFn: (name: string) => setUsername(name),
    onSuccess: () => {
      setFieldError(null)
      onSuccess()
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError) {
        if (err.status === 409) {
          setFieldError('That username is already taken.')
        } else if (err.status === 422) {
          setFieldError(err.detail)
        } else {
          setFieldError(err.detail || 'Failed to update username.')
        }
      } else {
        setFieldError('An unexpected error occurred.')
      }
    },
  })

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setFieldError(null)
    const trimmed = value.trim()
    if (!trimmed) {
      setFieldError('Username cannot be empty.')
      inputRef.current?.focus()
      return
    }
    mutation.mutate(trimmed)
  }

  return (
    <form className="username-form" onSubmit={handleSubmit} data-testid="username-form">
      <label className="username-form__label" htmlFor="username-input">
        Username
      </label>
      <div className="username-form__row">
        <input
          id="username-input"
          ref={inputRef}
          className="username-form__input"
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="e.g. alice_plays"
          minLength={3}
          maxLength={20}
          disabled={mutation.isPending}
          data-testid="username-input"
        />
        <button
          type="submit"
          className="username-form__save"
          disabled={mutation.isPending}
          data-testid="username-save"
        >
          {mutation.isPending ? 'Saving…' : 'Save'}
        </button>
      </div>
      {fieldError && (
        <p className="username-form__error" role="alert" data-testid="username-error">
          {fieldError}
        </p>
      )}
      {mutation.isSuccess && (
        <p className="username-form__ok" data-testid="username-ok">
          Username updated.
        </p>
      )}
    </form>
  )
}

// ---------------------------------------------------------------------------
// Ratings section
// ---------------------------------------------------------------------------

interface RatingsSectionProps {
  userId: string
}

function RatingsSection({ userId }: RatingsSectionProps) {
  const [selectedVariant, setSelectedVariant] = useState<string | null>(null)

  const ratingsQuery = useQuery({
    queryKey: ['user-ratings', userId],
    queryFn: () => getUserRatings(userId),
  })

  const ratings = ratingsQuery.data?.ratings ?? []

  // Pick the active variant: user selection or the first available.
  const activeVariant = selectedVariant ?? ratings[0]?.variant_id ?? null

  const historyQuery = useQuery({
    queryKey: ['user-rating-history', userId, activeVariant],
    queryFn: () => getUserRatingHistory(userId, activeVariant as string),
    enabled: activeVariant !== null,
  })

  if (ratingsQuery.isLoading) {
    return <p>Loading ratings…</p>
  }

  if (ratingsQuery.isError) {
    return <p role="alert">Could not load ratings.</p>
  }

  return (
    <div className="ratings" data-testid="ratings-section">
      <h2>Ratings</h2>
      {ratings.length === 0 ? (
        <p className="ratings__empty">No rated games yet.</p>
      ) : (
        <>
          <table className="ratings__table" data-testid="ratings-table">
            <thead>
              <tr>
                <th scope="col">Variant</th>
                <th scope="col">Rating</th>
                <th scope="col"></th>
              </tr>
            </thead>
            <tbody>
              {ratings.map((r) => (
                <tr
                  key={r.variant_id}
                  className={activeVariant === r.variant_id ? 'ratings__row--active' : undefined}
                  onClick={() => setSelectedVariant(r.variant_id)}
                  style={{ cursor: 'pointer' }}
                  data-testid={`rating-row-${r.variant_id}`}
                >
                  <td>{r.variant_id}</td>
                  <td>{Math.round(r.rating.value)}</td>
                  <td>
                    {r.provisional && (
                      <span className="badge badge--provisional" data-testid="provisional-badge">
                        Provisional
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {activeVariant && (
            <div className="rating-history" data-testid="rating-history">
              <h3>History — {activeVariant}</h3>
              {historyQuery.isLoading && <p>Loading history…</p>}
              {historyQuery.isError && <p role="alert">Could not load history.</p>}
              {historyQuery.data && <RatingChart entries={historyQuery.data.entries} />}
            </div>
          )}
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Profile page
// ---------------------------------------------------------------------------

export default function Profile() {
  const { id } = useParams<{ id: string }>()
  const { session } = useAuth()
  const queryClient = useQueryClient()
  const isOwn = id === undefined

  const profileQuery = useQuery({
    queryKey: isOwn ? ['profile', 'me'] : ['profile', 'user', id],
    queryFn: () => (isOwn ? getMyProfile() : getUser(id as string)),
    enabled: isOwn ? session !== null : id !== undefined,
  })

  const profile = profileQuery.data

  const statusQuery = useQuery({
    queryKey: ['user-status', profile?.id],
    queryFn: () => getUserStatus(profile!.id),
    enabled: profile !== undefined,
  })

  // Signed-out visitor on their own profile: prompt to connect.
  if (isOwn && !session) {
    return (
      <section className="profile" data-testid="profile-connect">
        <h1>Profile</h1>
        <p>Connect your wallet to view your profile.</p>
        <ConnectWallet />
      </section>
    )
  }

  if (profileQuery.isLoading) {
    return (
      <section className="profile">
        <h1>Profile</h1>
        <p>Loading profile…</p>
      </section>
    )
  }

  if (profileQuery.isError || !profile) {
    return (
      <section className="profile">
        <h1>Profile</h1>
        <p role="alert">Could not load this profile.</p>
      </section>
    )
  }

  const online = statusQuery.data?.online ?? profile.online

  return (
    <section className="profile" data-testid="profile">
      <h1>{profile.username ?? 'Anonymous player'}</h1>

      <dl className="profile__fields">
        <dt>Status</dt>
        <dd>
          <span
            className={online ? 'status status--online' : 'status status--offline'}
            data-testid="online-status"
          >
            {online ? 'Online' : 'Offline'}
          </span>
        </dd>

        <dt>Address</dt>
        <dd>
          <code>{profile.address}</code>
        </dd>

        <dt>User ID</dt>
        <dd>
          <code>{profile.id}</code>
        </dd>

        <dt>Joined</dt>
        <dd>{new Date(profile.created_at).toLocaleDateString()}</dd>
      </dl>

      <RatingsSection userId={profile.id} />

      {isOwn && (
        <UsernameForm
          currentUsername={profile.username ?? null}
          onSuccess={() => {
            void queryClient.invalidateQueries({ queryKey: ['profile', 'me'] })
          }}
        />
      )}
    </section>
  )
}
