import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  acceptChallenge,
  acceptSeek,
  ApiError,
  cancelChallenge,
  cancelSeek,
  createChallenge,
  createSeek,
  declineChallenge,
  getGame,
  getGameMoves,
  getGamePgn,
  getHealth,
  getLeaderboard,
  getMyProfile,
  getNonce,
  getReady,
  getToken,
  getUser,
  getUserStatus,
  getVariants,
  listChallenges,
  listGames,
  listSeeks,
  logout,
  rematch,
  setToken,
  verify,
} from './client'

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

function mockFetch(status: number, body: unknown, contentType = 'application/json'): void {
  const responseBody = typeof body === 'string' ? body : JSON.stringify(body)
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      statusText: String(status),
      headers: { get: () => contentType },
      json: () => Promise.resolve(typeof body === 'string' ? JSON.parse(body) : body),
      text: () => Promise.resolve(responseBody),
    }),
  )
}

function mockProblemJson(status: number, title: string, detail: string): void {
  const problem = { type: 'about:blank', title, status, detail }
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: false,
      status,
      statusText: title,
      headers: { get: () => 'application/problem+json' },
      json: () => Promise.resolve(problem),
      text: () => Promise.resolve(JSON.stringify(problem)),
    }),
  )
}

function lastFetchCall(): { url: string; init: RequestInit } {
  const mock = vi.mocked(fetch)
  const call = mock.mock.calls[0]
  return { url: call[0] as string, init: call[1] as RequestInit }
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  setToken(null)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

// ---------------------------------------------------------------------------
// Token management
// ---------------------------------------------------------------------------

describe('setToken / getToken', () => {
  it('stores and retrieves a token', () => {
    setToken('abc123')
    expect(getToken()).toBe('abc123')
  })

  it('clears the token', () => {
    setToken('abc123')
    setToken(null)
    expect(getToken()).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// System
// ---------------------------------------------------------------------------

describe('getHealth', () => {
  it('GET /health', async () => {
    mockFetch(200, { status: 'ok' })
    await getHealth()
    const { url, init } = lastFetchCall()
    expect(url).toContain('/health')
    expect(init.method).toBe('GET')
  })
})

describe('getReady', () => {
  it('GET /ready', async () => {
    mockFetch(200, { status: 'ready' })
    const result = await getReady()
    const { url } = lastFetchCall()
    expect(url).toContain('/ready')
    expect(result.status).toBe('ready')
  })
})

describe('getVariants', () => {
  it('GET /variants returns variant list', async () => {
    const body = { variants: [{ id: 'standard', display_name: 'Standard Chess' }] }
    mockFetch(200, body)
    const result = await getVariants()
    const { url } = lastFetchCall()
    expect(url).toContain('/variants')
    expect(result.variants[0].id).toBe('standard')
  })
})

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

describe('getNonce', () => {
  it('GET /auth/nonce?address=... returns NonceResponse', async () => {
    const body = {
      message: 'Sign this',
      challenge: {
        domain: 'localhost',
        address: '0xabc',
        uri: 'http://localhost',
        chain_id: 1,
        nonce: 'abc123',
        issued_at: '2026-01-01T00:00:00Z',
        statement: 'Sign in',
        expiration: '2026-01-01T01:00:00Z',
      },
    }
    mockFetch(200, body)
    const result = await getNonce('0xabc')
    const { url, init } = lastFetchCall()
    expect(url).toContain('/auth/nonce')
    expect(url).toContain('address=')
    expect(init.method).toBe('GET')
    expect(result.message).toBe('Sign this')
    expect(result.challenge.nonce).toBe('abc123')
  })
})

describe('verify', () => {
  it('POST /auth/verify with message and signature', async () => {
    const body = { token: 'jwt.token.here', user_id: 'uid-1', address: '0xabc' }
    mockFetch(200, body)
    const result = await verify({ message: 'msg', signature: '0xsig' })
    const { url, init } = lastFetchCall()
    expect(url).toContain('/auth/verify')
    expect(init.method).toBe('POST')
    const sent = JSON.parse(init.body as string)
    expect(sent.message).toBe('msg')
    expect(sent.signature).toBe('0xsig')
    expect(result.token).toBe('jwt.token.here')
    expect(result.user_id).toBe('uid-1')
  })
})

describe('logout', () => {
  it('POST /auth/logout with bearer token', async () => {
    setToken('my-jwt')
    mockFetch(200, '')
    await logout()
    const { url, init } = lastFetchCall()
    expect(url).toContain('/auth/logout')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer my-jwt')
  })
})

// ---------------------------------------------------------------------------
// Seeks
// ---------------------------------------------------------------------------

describe('createSeek', () => {
  it('POST /seeks with auth header, returns queued', async () => {
    setToken('tok')
    const responseBody = { status: 'queued', seek_id: 'seek-1' }
    mockFetch(200, responseBody)
    const result = await createSeek({
      variant_id: 'standard',
      time_control: { type: 'unlimited' },
      color_preference: 'random',
    })
    const { url, init } = lastFetchCall()
    expect(url).toContain('/seeks')
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok' })
    expect(result.status).toBe('queued')
  })

  it('routes the POST through a provided fetchImpl (x402 pay-and-retry)', async () => {
    setToken('tok')
    // A global fetch that must NOT be used when a fetchImpl is supplied.
    mockFetch(500, { boom: true })
    const paidFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: '200',
      headers: { get: () => 'application/json' },
      json: () => Promise.resolve({ status: 'queued', seek_id: 'paid-seek' }),
      text: () => Promise.resolve(JSON.stringify({ status: 'queued', seek_id: 'paid-seek' })),
    })
    const result = await createSeek(
      { variant_id: 'standard', time_control: { type: 'unlimited' }, color_preference: 'random' },
      paidFetch,
    )
    expect(paidFetch).toHaveBeenCalledTimes(1)
    expect(fetch).not.toHaveBeenCalled()
    const [url, init] = paidFetch.mock.calls[0]
    expect(url).toContain('/seeks')
    expect((init as RequestInit).method).toBe('POST')
    expect(((init as RequestInit).headers as Record<string, string>)['Authorization']).toBe(
      'Bearer tok',
    )
    expect(result.status).toBe('queued')
  })

  it('POST /seeks returns paired with game', async () => {
    setToken('tok')
    const game = {
      id: 'game-1',
      variant_id: 'standard',
      white: 'u1',
      black: 'u2',
      lifecycle: 'active',
      time_control: { type: 'unlimited' },
      rated: true,
      created_at: '2026-01-01T00:00:00Z',
    }
    mockFetch(200, { status: 'paired', game })
    const result = await createSeek({
      variant_id: 'standard',
      time_control: { type: 'unlimited' },
      color_preference: 'random',
    })
    expect(result.status).toBe('paired')
    if (result.status === 'paired') {
      expect(result.game.id).toBe('game-1')
    }
  })
})

describe('listSeeks', () => {
  it('GET /seeks returns seek list (no auth)', async () => {
    mockFetch(200, { seeks: [] })
    const result = await listSeeks()
    const { url, init } = lastFetchCall()
    expect(url).toContain('/seeks')
    expect(init.method).toBe('GET')
    expect(init.headers).not.toMatchObject({ Authorization: expect.any(String) })
    expect(result.seeks).toEqual([])
  })
})

describe('acceptSeek', () => {
  it('POST /seeks/{id}/accept with auth', async () => {
    setToken('tok')
    const game = {
      id: 'game-2',
      variant_id: 'standard',
      white: 'u1',
      black: 'u2',
      lifecycle: 'active',
      time_control: { type: 'unlimited' },
      rated: true,
      created_at: '2026-01-01T00:00:00Z',
    }
    mockFetch(200, game)
    const result = await acceptSeek('seek-42')
    const { url, init } = lastFetchCall()
    expect(url).toContain('/seeks/seek-42/accept')
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok' })
    expect(result.id).toBe('game-2')
  })
})

describe('cancelSeek', () => {
  it('DELETE /seeks/{id} with auth', async () => {
    setToken('tok')
    mockFetch(200, { cancelled: 'seek-42' })
    const result = await cancelSeek('seek-42')
    const { url, init } = lastFetchCall()
    expect(url).toContain('/seeks/seek-42')
    expect(init.method).toBe('DELETE')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok' })
    expect(result.cancelled).toBe('seek-42')
  })
})

// ---------------------------------------------------------------------------
// Challenges
// ---------------------------------------------------------------------------

describe('createChallenge', () => {
  it('POST /challenges with auth', async () => {
    setToken('tok')
    const challenge = {
      id: 'ch-1',
      challenger: 'u1',
      challenged: 'u2',
      variant_id: 'standard',
      time_control: { type: 'unlimited' },
      rated: true,
      color_preference: 'random',
      status: 'pending',
      created_at: '2026-01-01T00:00:00Z',
    }
    mockFetch(200, challenge)
    const result = await createChallenge({
      opponent_address: '0xabc',
      variant_id: 'standard',
      time_control: { type: 'unlimited' },
    })
    const { url, init } = lastFetchCall()
    expect(url).toContain('/challenges')
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok' })
    const sent = JSON.parse(init.body as string)
    expect(sent.opponent_address).toBe('0xabc')
    expect(result.id).toBe('ch-1')
    expect(result.status).toBe('pending')
  })
})

describe('listChallenges', () => {
  it('GET /challenges with auth', async () => {
    setToken('tok')
    mockFetch(200, { incoming: [], outgoing: [] })
    const result = await listChallenges()
    const { url, init } = lastFetchCall()
    expect(url).toContain('/challenges')
    expect(init.method).toBe('GET')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok' })
    expect(result.incoming).toEqual([])
    expect(result.outgoing).toEqual([])
  })
})

describe('acceptChallenge', () => {
  it('POST /challenges/{id}/accept with auth', async () => {
    setToken('tok')
    const game = {
      id: 'game-3',
      variant_id: 'standard',
      white: 'u1',
      black: 'u2',
      lifecycle: 'active',
      time_control: { type: 'unlimited' },
      rated: true,
      created_at: '2026-01-01T00:00:00Z',
    }
    mockFetch(200, game)
    const result = await acceptChallenge('ch-1')
    const { url, init } = lastFetchCall()
    expect(url).toContain('/challenges/ch-1/accept')
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok' })
    expect(result.id).toBe('game-3')
  })
})

describe('declineChallenge', () => {
  it('POST /challenges/{id}/decline with auth', async () => {
    setToken('tok')
    const challenge = {
      id: 'ch-1',
      challenger: 'u1',
      challenged: 'u2',
      variant_id: 'standard',
      time_control: { type: 'unlimited' },
      rated: true,
      color_preference: 'random',
      status: 'declined',
      created_at: '2026-01-01T00:00:00Z',
    }
    mockFetch(200, challenge)
    const result = await declineChallenge('ch-1')
    const { url, init } = lastFetchCall()
    expect(url).toContain('/challenges/ch-1/decline')
    expect(init.method).toBe('POST')
    expect(result.status).toBe('declined')
  })
})

describe('cancelChallenge', () => {
  it('DELETE /challenges/{id} with auth', async () => {
    setToken('tok')
    const challenge = {
      id: 'ch-1',
      challenger: 'u1',
      challenged: 'u2',
      variant_id: 'standard',
      time_control: { type: 'unlimited' },
      rated: true,
      color_preference: 'random',
      status: 'canceled',
      created_at: '2026-01-01T00:00:00Z',
    }
    mockFetch(200, challenge)
    const result = await cancelChallenge('ch-1')
    const { url, init } = lastFetchCall()
    expect(url).toContain('/challenges/ch-1')
    expect(init.method).toBe('DELETE')
    expect(result.status).toBe('canceled')
  })
})

describe('rematch', () => {
  it('POST /games/{id}/rematch with auth', async () => {
    setToken('tok')
    const challenge = {
      id: 'ch-2',
      challenger: 'u2',
      challenged: 'u1',
      variant_id: 'standard',
      time_control: { type: 'unlimited' },
      rated: true,
      color_preference: 'black',
      status: 'pending',
      created_at: '2026-01-01T00:00:00Z',
    }
    mockFetch(200, challenge)
    const result = await rematch('game-1')
    const { url, init } = lastFetchCall()
    expect(url).toContain('/games/game-1/rematch')
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok' })
    expect(result.status).toBe('pending')
  })
})

// ---------------------------------------------------------------------------
// Games
// ---------------------------------------------------------------------------

describe('listGames', () => {
  it('GET /games returns game list', async () => {
    mockFetch(200, { games: [] })
    const result = await listGames()
    const { url, init } = lastFetchCall()
    expect(url).toContain('/games')
    expect(init.method).toBe('GET')
    expect(result.games).toEqual([])
  })

  it('GET /games?limit=5 when limit provided', async () => {
    mockFetch(200, { games: [] })
    await listGames(5)
    const { url } = lastFetchCall()
    expect(url).toContain('limit=5')
  })
})

describe('getGame', () => {
  it('GET /games/{id} returns GameDto', async () => {
    const game = {
      id: 'game-1',
      variant_id: 'standard',
      white: 'u1',
      black: 'u2',
      lifecycle: 'finished',
      time_control: { type: 'real_time', initial_secs: 300, increment_secs: 0 },
      rated: true,
      white_rating: { value: 1500, deviation: 350, volatility: 0.06 },
      black_rating: { value: 1500, deviation: 350, volatility: 0.06 },
      created_at: '2026-01-01T00:00:00Z',
    }
    mockFetch(200, game)
    const result = await getGame('game-1')
    const { url } = lastFetchCall()
    expect(url).toContain('/games/game-1')
    expect(result.id).toBe('game-1')
    expect(result.white_rating?.value).toBe(1500)
  })
})

describe('getGameMoves', () => {
  it('GET /games/{id}/moves returns MovesResponse', async () => {
    const body = {
      game_id: 'game-1',
      moves: [
        {
          ply: 0,
          player: 'white',
          action: { type: 'move', uci: 'e2e4' },
          created_at: '2026-01-01T00:00:00Z',
        },
      ],
    }
    mockFetch(200, body)
    const result = await getGameMoves('game-1')
    const { url } = lastFetchCall()
    expect(url).toContain('/games/game-1/moves')
    expect(result.game_id).toBe('game-1')
    expect(result.moves[0].ply).toBe(0)
    expect(result.moves[0].player).toBe('white')
  })
})

describe('getGamePgn', () => {
  it('GET /games/{id}/pgn returns text', async () => {
    const pgn = '[Event "MCS game"]\n\n1. e2e4 *\n'
    mockFetch(200, pgn, 'text/plain; charset=utf-8')
    const result = await getGamePgn('game-1')
    const { url } = lastFetchCall()
    expect(url).toContain('/games/game-1/pgn')
    expect(result).toBe(pgn)
  })
})

// ---------------------------------------------------------------------------
// Ratings
// ---------------------------------------------------------------------------

describe('getLeaderboard', () => {
  it('GET /leaderboard?variant=standard', async () => {
    const body = {
      variant: 'standard',
      entries: [{ user_id: 'u1', rating: { value: 1600, deviation: 100, volatility: 0.06 } }],
    }
    mockFetch(200, body)
    const result = await getLeaderboard('standard')
    const { url } = lastFetchCall()
    expect(url).toContain('/leaderboard')
    expect(url).toContain('variant=standard')
    expect(result.variant).toBe('standard')
    expect(result.entries[0].user_id).toBe('u1')
  })

  it('GET /leaderboard?variant=standard&limit=10', async () => {
    mockFetch(200, { variant: 'standard', entries: [] })
    await getLeaderboard('standard', 10)
    const { url } = lastFetchCall()
    expect(url).toContain('limit=10')
  })
})

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

describe('getMyProfile', () => {
  it('GET /profile with auth', async () => {
    setToken('tok')
    const profile = {
      id: 'u1',
      address: '0xabc',
      username: 'alice',
      created_at: '2026-01-01T00:00:00Z',
      online: true,
    }
    mockFetch(200, profile)
    const result = await getMyProfile()
    const { url, init } = lastFetchCall()
    expect(url).toContain('/profile')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok' })
    expect(result.id).toBe('u1')
    expect(result.online).toBe(true)
  })
})

describe('getUser', () => {
  it('GET /users/{id} returns ProfileDto', async () => {
    const profile = {
      id: 'u1',
      address: '0xabc',
      username: null,
      created_at: '2026-01-01T00:00:00Z',
      online: false,
    }
    mockFetch(200, profile)
    const result = await getUser('u1')
    const { url, init } = lastFetchCall()
    expect(url).toContain('/users/u1')
    expect(init.method).toBe('GET')
    expect(result.username).toBeNull()
  })
})

describe('getUserStatus', () => {
  it('GET /users/{id}/status', async () => {
    const status = { online: true, last_seen: '2026-01-01T00:00:00Z' }
    mockFetch(200, status)
    const result = await getUserStatus('u1')
    const { url } = lastFetchCall()
    expect(url).toContain('/users/u1/status')
    expect(result.online).toBe(true)
    expect(result.last_seen).toBe('2026-01-01T00:00:00Z')
  })
})

// ---------------------------------------------------------------------------
// ApiError — problem+json parsing
// ---------------------------------------------------------------------------

describe('ApiError from problem+json', () => {
  it('throws ApiError with correct status/title/detail on 404', async () => {
    mockProblemJson(404, 'Not Found', 'no game: game-xyz')
    await expect(getGame('game-xyz')).rejects.toThrow(ApiError)
    await expect(getGame('game-xyz')).rejects.toMatchObject({
      status: 404,
      title: 'Not Found',
      detail: 'no game: game-xyz',
    })
  })

  it('throws ApiError on 401', async () => {
    mockProblemJson(401, 'Unauthorized', 'authentication failed')
    await expect(getMyProfile()).rejects.toMatchObject({
      status: 401,
      title: 'Unauthorized',
    })
  })

  it('throws ApiError on 409 Conflict', async () => {
    mockProblemJson(409, 'Conflict', 'seek has already been taken')
    await expect(acceptSeek('seek-1')).rejects.toMatchObject({
      status: 409,
      title: 'Conflict',
    })
  })

  it('throws ApiError on 400 Bad Request', async () => {
    mockProblemJson(400, 'Bad Request', 'you cannot accept your own seek')
    await expect(acceptSeek('seek-1')).rejects.toMatchObject({
      status: 400,
    })
  })

  it('throws ApiError on 500 Internal Server Error', async () => {
    mockProblemJson(500, 'Internal Server Error', 'An unexpected internal error occurred.')
    await expect(listGames()).rejects.toMatchObject({
      status: 500,
    })
  })

  it('ApiError message includes status and title', async () => {
    mockProblemJson(403, 'Forbidden', 'only the challenged player may accept')
    try {
      await acceptChallenge('ch-1')
    } catch (e) {
      expect(e).toBeInstanceOf(ApiError)
      expect((e as ApiError).message).toContain('403')
      expect((e as ApiError).message).toContain('Forbidden')
    }
  })
})

// ---------------------------------------------------------------------------
// Authorization header injection
// ---------------------------------------------------------------------------

describe('Bearer token injection', () => {
  it('does not add Authorization header when token is null', async () => {
    mockFetch(200, { seeks: [] })
    await listSeeks()
    const { init } = lastFetchCall()
    const headers = init.headers as Record<string, string>
    expect(headers['Authorization']).toBeUndefined()
  })

  it('adds Authorization header when token is set', async () => {
    setToken('my-jwt')
    mockFetch(200, { seeks: [] })
    await createSeek({
      variant_id: 'standard',
      time_control: { type: 'unlimited' },
      color_preference: 'random',
    })
    const { init } = lastFetchCall()
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer my-jwt')
  })
})
