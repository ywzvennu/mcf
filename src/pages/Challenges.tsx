/**
 * Challenges page.
 *
 * Lets authenticated users send direct challenges (by opponent EVM address),
 * view incoming challenges they can accept or decline, and view outgoing
 * challenges they can cancel.
 *
 * Requires a signed-in session; prompts to connect wallet when logged out.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  acceptChallenge,
  cancelChallenge,
  createChallenge,
  declineChallenge,
  getVariants,
  listChallenges,
} from '../api/client'
import type { ChallengeDto, ColorPreference, TimeControl } from '../api/types'
import { ConnectWallet, useAuth } from '../auth'
import './Challenges.css'

// ---------------------------------------------------------------------------
// Time-control presets (same style as the lobby)
// ---------------------------------------------------------------------------

interface TcPreset {
  label: string
  value: TimeControl
}

const TC_PRESETS: TcPreset[] = [
  { label: 'Bullet 1+0', value: { type: 'real_time', initial_secs: 60, increment_secs: 0 } },
  { label: 'Bullet 2+1', value: { type: 'real_time', initial_secs: 120, increment_secs: 1 } },
  { label: 'Blitz 3+0', value: { type: 'real_time', initial_secs: 180, increment_secs: 0 } },
  { label: 'Blitz 3+2', value: { type: 'real_time', initial_secs: 180, increment_secs: 2 } },
  { label: 'Blitz 5+0', value: { type: 'real_time', initial_secs: 300, increment_secs: 0 } },
  { label: 'Blitz 5+3', value: { type: 'real_time', initial_secs: 300, increment_secs: 3 } },
  { label: 'Rapid 10+0', value: { type: 'real_time', initial_secs: 600, increment_secs: 0 } },
  { label: 'Rapid 10+5', value: { type: 'real_time', initial_secs: 600, increment_secs: 5 } },
  { label: 'Rapid 15+10', value: { type: 'real_time', initial_secs: 900, increment_secs: 10 } },
  { label: 'Classical 30+0', value: { type: 'real_time', initial_secs: 1800, increment_secs: 0 } },
  { label: 'Correspondence 1d', value: { type: 'correspondence', days_per_move: 1 } },
  { label: 'Correspondence 3d', value: { type: 'correspondence', days_per_move: 3 } },
  { label: 'Unlimited', value: { type: 'unlimited' } },
]

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const EVM_RE = /^0x[0-9a-fA-F]{40}$/

function isValidAddress(addr: string): boolean {
  return EVM_RE.test(addr)
}

function shortAddress(address: string): string {
  return address.length > 10 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address
}

function formatTc(tc: TimeControl): string {
  if (tc.type === 'real_time') {
    const min = tc.initial_secs / 60
    return `${min}+${tc.increment_secs}`
  }
  if (tc.type === 'correspondence') {
    return `${tc.days_per_move}d/move`
  }
  return 'Unlimited'
}

// ---------------------------------------------------------------------------
// Create-challenge form
// ---------------------------------------------------------------------------

interface CreateFormProps {
  onCreated: () => void
}

function CreateChallengeForm({ onCreated }: CreateFormProps) {
  const [opponent, setOpponent] = useState('')
  const [opponentTouched, setOpponentTouched] = useState(false)
  const [variantId, setVariantId] = useState('')
  const [tcIndex, setTcIndex] = useState(4) // Blitz 5+0 default
  const [rated, setRated] = useState(true)
  const [color, setColor] = useState<ColorPreference>('random')
  const [submitError, setSubmitError] = useState<string | null>(null)

  const variantsQuery = useQuery({ queryKey: ['variants'], queryFn: getVariants })
  const variants = variantsQuery.data?.variants ?? []

  // Default variantId to first variant once loaded.
  const effectiveVariant = variantId || variants[0]?.id || ''

  const mutation = useMutation({
    mutationFn: createChallenge,
    onSuccess: () => {
      setOpponent('')
      setOpponentTouched(false)
      setSubmitError(null)
      onCreated()
    },
    onError: (err: Error) => {
      setSubmitError(err.message)
    },
  })

  const addressInvalid = opponentTouched && !isValidAddress(opponent)

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setOpponentTouched(true)
    if (!isValidAddress(opponent)) return

    setSubmitError(null)
    mutation.mutate({
      opponent_address: opponent,
      variant_id: effectiveVariant,
      time_control: TC_PRESETS[tcIndex].value,
      rated,
      color,
    })
  }

  return (
    <form className="challenge-form" onSubmit={handleSubmit} aria-label="Create challenge">
      <h2>Send a Challenge</h2>

      <div className="challenge-form__field">
        <label htmlFor="opponent-address">Opponent address</label>
        <input
          id="opponent-address"
          type="text"
          placeholder="0x…"
          value={opponent}
          onChange={(e) => {
            setOpponent(e.target.value)
            setSubmitError(null)
          }}
          onBlur={() => setOpponentTouched(true)}
          className={addressInvalid ? 'error' : undefined}
          aria-invalid={addressInvalid}
          aria-describedby={addressInvalid ? 'opponent-error' : undefined}
          autoComplete="off"
          spellCheck={false}
        />
        {addressInvalid && (
          <span id="opponent-error" className="challenge-form__error-msg" role="alert">
            Enter a valid EVM address (0x followed by 40 hex characters).
          </span>
        )}
      </div>

      <div className="challenge-form__field">
        <label htmlFor="variant-select">Variant</label>
        <select
          id="variant-select"
          value={effectiveVariant}
          onChange={(e) => setVariantId(e.target.value)}
          disabled={variants.length === 0}
        >
          {variants.map((v) => (
            <option key={v.id} value={v.id}>
              {v.display_name}
            </option>
          ))}
        </select>
      </div>

      <div className="challenge-form__field">
        <label htmlFor="time-control-select">Time control</label>
        <select
          id="time-control-select"
          value={tcIndex}
          onChange={(e) => setTcIndex(Number(e.target.value))}
        >
          {TC_PRESETS.map((preset, i) => (
            <option key={i} value={i}>
              {preset.label}
            </option>
          ))}
        </select>
      </div>

      <div className="challenge-form__field">
        <label htmlFor="color-select">Your color</label>
        <select
          id="color-select"
          value={color}
          onChange={(e) => setColor(e.target.value as ColorPreference)}
        >
          <option value="random">Random</option>
          <option value="white">White</option>
          <option value="black">Black</option>
        </select>
      </div>

      <div className="challenge-form__row">
        <input
          id="rated-toggle"
          type="checkbox"
          checked={rated}
          onChange={(e) => setRated(e.target.checked)}
        />
        <label htmlFor="rated-toggle">Rated game</label>
      </div>

      {submitError && (
        <p className="challenge-form__submit-error" role="alert">
          {submitError}
        </p>
      )}

      <button type="submit" className="btn btn--primary" disabled={mutation.isPending}>
        {mutation.isPending ? 'Sending…' : 'Send challenge'}
      </button>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Individual challenge card
// ---------------------------------------------------------------------------

interface IncomingCardProps {
  challenge: ChallengeDto
  onAction: () => void
}

function IncomingCard({ challenge, onAction }: IncomingCardProps) {
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)

  const acceptMut = useMutation({
    mutationFn: () => acceptChallenge(challenge.id),
    onSuccess: (game) => {
      onAction()
      navigate(`/game/${game.id}`)
    },
    onError: (err: Error) => setError(err.message),
  })

  const declineMut = useMutation({
    mutationFn: () => declineChallenge(challenge.id),
    onSuccess: () => {
      setError(null)
      onAction()
    },
    onError: (err: Error) => setError(err.message),
  })

  const busy = acceptMut.isPending || declineMut.isPending

  return (
    <div className="challenge-card" data-testid="incoming-card">
      <div className="challenge-card__info">
        <span className="challenge-card__player">{shortAddress(challenge.challenger)}</span>
        <span className="challenge-card__meta">
          {challenge.variant_id} · {formatTc(challenge.time_control)} ·{' '}
          {challenge.rated ? 'Rated' : 'Casual'} · Color: {challenge.color_preference}
        </span>
      </div>
      {error && (
        <p className="challenge-form__submit-error" role="alert">
          {error}
        </p>
      )}
      <div className="challenge-card__actions">
        <button
          className="btn btn--primary"
          onClick={() => acceptMut.mutate()}
          disabled={busy}
          data-testid="accept-btn"
        >
          {acceptMut.isPending ? 'Accepting…' : 'Accept'}
        </button>
        <button
          className="btn btn--danger"
          onClick={() => declineMut.mutate()}
          disabled={busy}
          data-testid="decline-btn"
        >
          {declineMut.isPending ? 'Declining…' : 'Decline'}
        </button>
      </div>
    </div>
  )
}

interface OutgoingCardProps {
  challenge: ChallengeDto
  onAction: () => void
}

function OutgoingCard({ challenge, onAction }: OutgoingCardProps) {
  const [error, setError] = useState<string | null>(null)

  const cancelMut = useMutation({
    mutationFn: () => cancelChallenge(challenge.id),
    onSuccess: () => {
      setError(null)
      onAction()
    },
    onError: (err: Error) => setError(err.message),
  })

  return (
    <div className="challenge-card" data-testid="outgoing-card">
      <div className="challenge-card__info">
        <span className="challenge-card__player">{shortAddress(challenge.challenged)}</span>
        <span className="challenge-card__meta">
          {challenge.variant_id} · {formatTc(challenge.time_control)} ·{' '}
          {challenge.rated ? 'Rated' : 'Casual'} · Color: {challenge.color_preference}
        </span>
      </div>
      {error && (
        <p className="challenge-form__submit-error" role="alert">
          {error}
        </p>
      )}
      <div className="challenge-card__actions">
        <button
          className="btn btn--danger"
          onClick={() => cancelMut.mutate()}
          disabled={cancelMut.isPending}
          data-testid="cancel-btn"
        >
          {cancelMut.isPending ? 'Cancelling…' : 'Cancel'}
        </button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export default function Challenges() {
  const { session } = useAuth()
  const queryClient = useQueryClient()

  const challengesQuery = useQuery({
    queryKey: ['challenges'],
    queryFn: listChallenges,
    enabled: session !== null,
    refetchInterval: session ? 10_000 : false,
  })

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ['challenges'] })
  }

  if (!session) {
    return (
      <section className="challenges" data-testid="challenges-login">
        <h1>Challenges</h1>
        <div className="challenges__login">
          <p>Connect your wallet to send and manage challenges.</p>
          <ConnectWallet />
        </div>
      </section>
    )
  }

  const incoming = challengesQuery.data?.incoming ?? []
  const outgoing = challengesQuery.data?.outgoing ?? []

  return (
    <section className="challenges" data-testid="challenges-page">
      <h1>Challenges</h1>

      <CreateChallengeForm onCreated={refresh} />

      <div className="challenge-list" data-testid="incoming-list">
        <h2>Incoming</h2>
        {challengesQuery.isLoading && <p>Loading…</p>}
        {challengesQuery.isError && (
          <p role="alert" className="challenge-form__submit-error">
            Could not load challenges.
          </p>
        )}
        {!challengesQuery.isLoading && incoming.length === 0 && (
          <p className="challenge-list__empty">No incoming challenges.</p>
        )}
        {incoming.map((c) => (
          <IncomingCard key={c.id} challenge={c} onAction={refresh} />
        ))}
      </div>

      <div className="challenge-list" data-testid="outgoing-list">
        <h2>Outgoing</h2>
        {!challengesQuery.isLoading && outgoing.length === 0 && (
          <p className="challenge-list__empty">No outgoing challenges.</p>
        )}
        {outgoing.map((c) => (
          <OutgoingCard key={c.id} challenge={c} onAction={refresh} />
        ))}
      </div>
    </section>
  )
}
