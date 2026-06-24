/**
 * Profile page.
 *
 * Serves two routes:
 *   - `/profile`     — the signed-in user's profile via `getMyProfile`.
 *   - `/users/:id`   — any user's public profile via `getUser`.
 *
 * Shows the address, username, live online status (`getUserStatus`), and the
 * account creation date.
 */
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { getMyProfile, getUser, getUserStatus } from '../api/client'
import { ConnectWallet, useAuth } from '../auth'
import './Profile.css'

export default function Profile() {
  const { id } = useParams<{ id: string }>()
  const { session } = useAuth()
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
    </section>
  )
}
