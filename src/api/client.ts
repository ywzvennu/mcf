import { apiBaseUrl } from '../config'
import type {
  CancelSeekResponse,
  ChallengeDto,
  ChallengeListResponse,
  CreateChallengeRequest,
  CreateSeekRequest,
  CreateSeekResponse,
  GameDto,
  GameId,
  GameListResponse,
  LeaderboardResponse,
  MovesResponse,
  NonceResponse,
  ProblemJson,
  ProfileDto,
  RatingHistoryResponse,
  ReadyResponse,
  SeekId,
  SeekListResponse,
  UserRatingsResponse,
  UserStatusResponse,
  UserId,
  VariantListResponse,
  VerifyRequest,
  VerifyResponse,
} from './types'

// ---------------------------------------------------------------------------
// ApiError
// ---------------------------------------------------------------------------

export class ApiError extends Error {
  readonly status: number
  readonly title: string
  readonly detail: string

  constructor(status: number, title: string, detail: string) {
    super(`${status} ${title}: ${detail}`)
    this.name = 'ApiError'
    this.status = status
    this.title = title
    this.detail = detail
  }
}

// ---------------------------------------------------------------------------
// Internal fetch helper
// ---------------------------------------------------------------------------

/**
 * A `fetch`-shaped function. The client only ever calls it with a string URL,
 * so the input is narrowed to `string` — this keeps payment-aware fetch wrappers
 * (e.g. `x402-fetch`, whose signature is `(RequestInfo, RequestInit?)`)
 * assignable without a cast.
 */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

let _token: string | null = null

export function setToken(token: string | null): void {
  _token = token
}

export function getToken(): string | null {
  return _token
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  authenticated = false,
  fetchImpl: FetchLike = fetch,
): Promise<T> {
  const headers: Record<string, string> = {}

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }

  if (authenticated && _token) {
    headers['Authorization'] = `Bearer ${_token}`
  }

  const response = await fetchImpl(`${apiBaseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  if (!response.ok) {
    const contentType = response.headers.get('content-type') ?? ''
    if (contentType.includes('problem+json') || contentType.includes('application/json')) {
      const problem = (await response.json()) as ProblemJson
      throw new ApiError(problem.status, problem.title, problem.detail)
    }
    throw new ApiError(response.status, response.statusText, await response.text())
  }

  const text = await response.text()
  if (!text) return undefined as T
  return JSON.parse(text) as T
}

async function requestText(method: string, path: string, authenticated = false): Promise<string> {
  const headers: Record<string, string> = {}
  if (authenticated && _token) {
    headers['Authorization'] = `Bearer ${_token}`
  }

  const response = await fetch(`${apiBaseUrl}${path}`, { method, headers })

  if (!response.ok) {
    const contentType = response.headers.get('content-type') ?? ''
    if (contentType.includes('problem+json') || contentType.includes('application/json')) {
      const problem = (await response.json()) as ProblemJson
      throw new ApiError(problem.status, problem.title, problem.detail)
    }
    throw new ApiError(response.status, response.statusText, await response.text())
  }

  return response.text()
}

function get<T>(path: string, authenticated = false): Promise<T> {
  return request<T>('GET', path, undefined, authenticated)
}

function post<T>(
  path: string,
  body: unknown,
  authenticated = false,
  fetchImpl?: FetchLike,
): Promise<T> {
  return request<T>('POST', path, body, authenticated, fetchImpl)
}

function del<T>(path: string, authenticated = false): Promise<T> {
  return request<T>('DELETE', path, undefined, authenticated)
}

function put<T>(path: string, body: unknown, authenticated = false): Promise<T> {
  return request<T>('PUT', path, body, authenticated)
}

// ---------------------------------------------------------------------------
// System
// ---------------------------------------------------------------------------

export function getHealth(): Promise<Record<string, unknown>> {
  return get('/health')
}

export function getReady(): Promise<ReadyResponse> {
  return get('/ready')
}

export function getVariants(): Promise<VariantListResponse> {
  return get('/variants')
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export function getNonce(address: string): Promise<NonceResponse> {
  return get(`/auth/nonce?address=${encodeURIComponent(address)}`)
}

export function verify(body: VerifyRequest): Promise<VerifyResponse> {
  return post('/auth/verify', body)
}

/**
 * Revokes the caller's current session token server-side (`POST /auth/logout`).
 *
 * Best-effort: the caller must clear local state regardless of whether this
 * request succeeds.
 */
export function logout(): Promise<void> {
  return post('/auth/logout', undefined, true)
}

// ---------------------------------------------------------------------------
// Seeks
// ---------------------------------------------------------------------------

/**
 * Creates a seek (`POST /seeks`).
 *
 * When the server's x402 payment gate is enabled this endpoint answers the
 * first request with `402 Payment Required` and payment terms. Passing a
 * payment-aware `fetchImpl` (see `useCreateSeek`, which wraps `fetch` with
 * `x402-fetch`) lets the wallet settle the payment and transparently retry;
 * omitting it keeps the plain, no-payment behaviour unchanged.
 */
export function createSeek(
  body: CreateSeekRequest,
  fetchImpl?: FetchLike,
): Promise<CreateSeekResponse> {
  return post('/seeks', body, true, fetchImpl)
}

export function listSeeks(): Promise<SeekListResponse> {
  return get('/seeks')
}

export function acceptSeek(id: SeekId): Promise<GameDto> {
  return post(`/seeks/${id}/accept`, {}, true)
}

export function cancelSeek(id: SeekId): Promise<CancelSeekResponse> {
  return del(`/seeks/${id}`, true)
}

// ---------------------------------------------------------------------------
// Challenges
// ---------------------------------------------------------------------------

export function createChallenge(body: CreateChallengeRequest): Promise<ChallengeDto> {
  return post('/challenges', body, true)
}

export function listChallenges(): Promise<ChallengeListResponse> {
  return get('/challenges', true)
}

export function acceptChallenge(id: string): Promise<GameDto> {
  return post(`/challenges/${id}/accept`, {}, true)
}

export function declineChallenge(id: string): Promise<ChallengeDto> {
  return post(`/challenges/${id}/decline`, {}, true)
}

export function cancelChallenge(id: string): Promise<ChallengeDto> {
  return del(`/challenges/${id}`, true)
}

export function rematch(gameId: GameId): Promise<ChallengeDto> {
  return post(`/games/${gameId}/rematch`, {}, true)
}

// ---------------------------------------------------------------------------
// Games
// ---------------------------------------------------------------------------

export function listGames(limit?: number): Promise<GameListResponse> {
  const query = limit !== undefined ? `?limit=${limit}` : ''
  return get(`/games${query}`)
}

export function getGame(id: GameId): Promise<GameDto> {
  return get(`/games/${id}`)
}

export function getGameMoves(id: GameId): Promise<MovesResponse> {
  return get(`/games/${id}/moves`)
}

export function getGamePgn(id: GameId): Promise<string> {
  return requestText('GET', `/games/${id}/pgn`)
}

// ---------------------------------------------------------------------------
// Ratings
// ---------------------------------------------------------------------------

export function getLeaderboard(variant: string, limit?: number): Promise<LeaderboardResponse> {
  const params = new URLSearchParams({ variant })
  if (limit !== undefined) params.set('limit', String(limit))
  return get(`/leaderboard?${params.toString()}`)
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export function getMyProfile(): Promise<ProfileDto> {
  return get('/profile', true)
}

export function getUser(id: string): Promise<ProfileDto> {
  return get(`/users/${id}`)
}

export function getUserStatus(id: string): Promise<UserStatusResponse> {
  return get(`/users/${id}/status`)
}

export function setUsername(name: string): Promise<ProfileDto> {
  return put('/profile', { username: name }, true)
}

export function getUserRatings(id: UserId): Promise<UserRatingsResponse> {
  return get(`/users/${id}/ratings`)
}

export function getUserRatingHistory(
  id: UserId,
  variant: string,
  limit?: number,
): Promise<RatingHistoryResponse> {
  const params = new URLSearchParams({ variant })
  if (limit !== undefined) params.set('limit', String(limit))
  return get(`/users/${id}/rating-history?${params.toString()}`)
}
