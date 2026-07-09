/**
 * Lobby page — seek creation and open-seek list.
 *
 * - Logged-in users can post a seek (variant, time control, rated, colour preference).
 *   If the server instantly pairs them it navigates to `/game/{id}`; otherwise the
 *   seek is queued and the list refreshes.
 * - All visitors can browse the open-seek list (polled every 5 s).
 * - Logged-in users can accept any seek (→ navigate to the game) or cancel their own.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { acceptSeek, cancelSeek, getVariants, listSeeks } from '../api/client'
import type { ColorPreference, TimeControl } from '../api/types'
import { useAuth } from '../auth'
import { VariantCombobox } from '../components/VariantCombobox'
import { useCreateSeek } from '../payments/useCreateSeek'
import './Lobby.css'

// ---------------------------------------------------------------------------
// Time-control presets
// ---------------------------------------------------------------------------

interface TcPreset {
  label: string
  value: TimeControl
}

const TC_PRESETS: TcPreset[] = [
  { label: '5 min', value: { type: 'real_time', initial_secs: 300, increment_secs: 0 } },
  { label: '10 min', value: { type: 'real_time', initial_secs: 600, increment_secs: 0 } },
  { label: '10+5', value: { type: 'real_time', initial_secs: 600, increment_secs: 5 } },
  { label: 'Correspondence (3 d)', value: { type: 'correspondence', days_per_move: 3 } },
  { label: 'Unlimited', value: { type: 'unlimited' } },
]

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function shortAddress(address: string): string {
  return address.length > 10 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address
}

function formatTimeControl(tc: TimeControl): string {
  if (tc.type === 'real_time') {
    const mins = Math.floor(tc.initial_secs / 60)
    const secs = tc.initial_secs % 60
    const base = secs > 0 ? `${mins}:${String(secs).padStart(2, '0')}` : `${mins}`
    return tc.increment_secs > 0 ? `${base}+${tc.increment_secs}` : base
  }
  if (tc.type === 'correspondence') {
    return `${tc.days_per_move}d/move`
  }
  return 'Unlimited'
}

// ---------------------------------------------------------------------------
// Create-seek form
// ---------------------------------------------------------------------------

function CreateSeekForm({ variantIds }: { variantIds: { id: string; display_name: string }[] }) {
  const { session, login } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { createSeek, isPaying } = useCreateSeek()

  const [variantId, setVariantId] = useState<string>(variantIds[0]?.id ?? '')
  const [tcIndex, setTcIndex] = useState<number>(0)
  const [rated, setRated] = useState<boolean>(true)
  const [colorPref, setColorPref] = useState<ColorPreference>('random')
  const [formMsg, setFormMsg] = useState<{ text: string; kind: 'error' | 'info' } | null>(null)

  const mutation = useMutation({
    mutationFn: () =>
      createSeek({
        variant_id: variantId,
        time_control: TC_PRESETS[tcIndex].value,
        rated,
        color_preference: colorPref,
      }),
    onSuccess: (result) => {
      if (result.status === 'paired') {
        void navigate(`/game/${result.game.id}`)
      } else {
        setFormMsg({ text: 'Seek posted — waiting for an opponent.', kind: 'info' })
        void queryClient.invalidateQueries({ queryKey: ['seeks'] })
      }
    },
    onError: (err: Error) => {
      setFormMsg({ text: err.message, kind: 'error' })
    },
  })

  if (!session) {
    return (
      <div className="lobby__create" data-testid="create-seek-login-prompt">
        <h2>Create a seek</h2>
        <p className="lobby__login-prompt">
          <button type="button" className="lobby__btn" onClick={() => void login()}>
            Connect wallet
          </button>{' '}
          to post a seek.
        </p>
      </div>
    )
  }

  return (
    <form
      className="lobby__create"
      data-testid="create-seek-form"
      onSubmit={(e) => {
        e.preventDefault()
        setFormMsg(null)
        mutation.mutate()
      }}
    >
      <h2>Create a seek</h2>

      <div className="lobby__field">
        <label htmlFor="seek-variant">Variant</label>
        {/* Searchable combobox — scales to ~116 variants where a bare select does not. */}
        <VariantCombobox
          id="seek-variant"
          inputTestId="seek-variant"
          options={variantIds}
          value={variantId}
          onChange={setVariantId}
          placeholder="Search variants…"
        />
        <Link className="lobby__variants-link" to="/variants">
          Browse all variants →
        </Link>
      </div>

      <div className="lobby__field">
        <label htmlFor="seek-tc">Time control</label>
        <select
          id="seek-tc"
          value={tcIndex}
          onChange={(e) => setTcIndex(Number(e.target.value))}
          data-testid="seek-tc"
        >
          {TC_PRESETS.map((preset, i) => (
            <option key={preset.label} value={i}>
              {preset.label}
            </option>
          ))}
        </select>
      </div>

      <div className="lobby__field lobby__check-row">
        <input
          id="seek-rated"
          type="checkbox"
          checked={rated}
          onChange={(e) => setRated(e.target.checked)}
          data-testid="seek-rated"
        />
        <label htmlFor="seek-rated">Rated</label>
      </div>

      <div className="lobby__field">
        <label htmlFor="seek-color">Colour preference</label>
        <select
          id="seek-color"
          value={colorPref}
          onChange={(e) => setColorPref(e.target.value as ColorPreference)}
          data-testid="seek-color"
        >
          <option value="random">Random</option>
          <option value="white">White</option>
          <option value="black">Black</option>
        </select>
      </div>

      <button
        type="submit"
        className="lobby__create-btn"
        disabled={mutation.isPending}
        data-testid="seek-submit"
      >
        {isPaying ? 'Confirm in wallet…' : mutation.isPending ? 'Posting…' : 'Post seek'}
      </button>

      {isPaying && (
        <p className="lobby__msg lobby__msg--info" data-testid="seek-paying-msg">
          Payment required — confirm the transaction in your wallet to post this seek.
        </p>
      )}

      {formMsg && (
        <p
          className={`lobby__msg lobby__msg--${formMsg.kind}`}
          role={formMsg.kind === 'error' ? 'alert' : undefined}
          data-testid="seek-form-msg"
        >
          {formMsg.text}
        </p>
      )}
    </form>
  )
}

// ---------------------------------------------------------------------------
// Open-seeks list
// ---------------------------------------------------------------------------

function SeekList() {
  const { session } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const [listMsg, setListMsg] = useState<string | null>(null)

  const seeksQuery = useQuery({
    queryKey: ['seeks'],
    queryFn: listSeeks,
    refetchInterval: 5_000,
  })

  const acceptMutation = useMutation({
    mutationFn: (id: string) => acceptSeek(id),
    onSuccess: (game) => {
      void navigate(`/game/${game.id}`)
    },
    onError: (err: Error) => {
      setListMsg(err.message)
      void queryClient.invalidateQueries({ queryKey: ['seeks'] })
    },
  })

  const cancelMutation = useMutation({
    mutationFn: (id: string) => cancelSeek(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['seeks'] })
    },
    onError: (err: Error) => {
      setListMsg(err.message)
    },
  })

  const seeks = seeksQuery.data?.seeks ?? []
  const busy = acceptMutation.isPending || cancelMutation.isPending

  return (
    <div className="lobby__seeks">
      <h2>Open seeks</h2>

      {seeksQuery.isLoading && <p>Loading seeks…</p>}
      {seeksQuery.isError && <p role="alert">Could not load seeks.</p>}

      {listMsg && (
        <p role="alert" className="lobby__msg lobby__msg--error" data-testid="seek-list-msg">
          {listMsg}
        </p>
      )}

      {seeksQuery.data && (
        <table className="lobby__seeks-table" data-testid="seeks-table">
          <thead>
            <tr>
              <th scope="col">Creator</th>
              <th scope="col">Variant</th>
              <th scope="col">Time control</th>
              <th scope="col">Rated</th>
              <th scope="col">Colour</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {seeks.map((seek) => {
              const isOwn = session?.userId === seek.creator.user_id
              const creatorLabel = seek.creator.address
                ? shortAddress(seek.creator.address)
                : seek.creator.user_id

              return (
                <tr key={seek.seek_id} data-testid={`seek-row-${seek.seek_id}`}>
                  <td>{creatorLabel}</td>
                  <td>{seek.variant_id}</td>
                  <td>{formatTimeControl(seek.time_control)}</td>
                  <td>{seek.rated ? 'Yes' : 'No'}</td>
                  <td>{seek.color_preference}</td>
                  <td>
                    {!isOwn && (
                      <button
                        type="button"
                        className="lobby__btn lobby__btn--accept"
                        disabled={busy || !session}
                        onClick={() => acceptMutation.mutate(seek.seek_id)}
                        data-testid={`accept-${seek.seek_id}`}
                        title={!session ? 'Connect wallet to accept' : undefined}
                      >
                        Accept
                      </button>
                    )}
                    {isOwn && (
                      <button
                        type="button"
                        className="lobby__btn"
                        disabled={busy}
                        onClick={() => cancelMutation.mutate(seek.seek_id)}
                        data-testid={`cancel-${seek.seek_id}`}
                      >
                        Cancel
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
            {seeks.length === 0 && (
              <tr>
                <td colSpan={6}>No open seeks. Be the first to post one!</td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function Lobby() {
  const variantsQuery = useQuery({ queryKey: ['variants'], queryFn: getVariants })
  const variants = variantsQuery.data?.variants ?? []
  const variantsReady = variantsQuery.isSuccess

  return (
    <section className="lobby">
      <h1>Lobby</h1>
      {variantsReady ? <CreateSeekForm variantIds={variants} /> : <CreateSeekFormSkeleton />}
      <SeekList />
    </section>
  )
}

function CreateSeekFormSkeleton() {
  return (
    <div className="lobby__create" data-testid="create-seek-loading">
      <h2>Create a seek</h2>
      <p>Loading variants…</p>
    </div>
  )
}
