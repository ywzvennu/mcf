// API types — aliases of the generated schema from openapi.json.
// `openapi.json` is the source of truth; run `npm run gen:api` to regenerate.

import type { components } from './schema'

// ---------------------------------------------------------------------------
// Re-export the components helper so callers can use it directly if needed.
// ---------------------------------------------------------------------------

export type { components }

// ---------------------------------------------------------------------------
// Opaque ID aliases (kept for readability at call-sites)
// ---------------------------------------------------------------------------

export type UserId = string
export type GameId = string
export type SeekId = string
export type ChallengeId = string
export type EvmAddress = string

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export type ColorPreference = components['schemas']['ColorPreference']

export type ChallengeStatus = components['schemas']['ChallengeStatus']

export type GameLifecycle = components['schemas']['GameLifecycle']

export type Color = components['schemas']['Color']

// ---------------------------------------------------------------------------
// TimeControl
// ---------------------------------------------------------------------------

export type TimeControl = components['schemas']['TimeControl']

// These sub-types are still useful for narrowing; derive them from the union.
export type TimeControlRealTime = Extract<TimeControl, { type: 'real_time' }>
export type TimeControlCorrespondence = Extract<TimeControl, { type: 'correspondence' }>
export type TimeControlUnlimited = Extract<TimeControl, { type: 'unlimited' }>

// ---------------------------------------------------------------------------
// Ratings
// ---------------------------------------------------------------------------

export type RatingDto = components['schemas']['RatingDto']

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export type ChallengeFields = components['schemas']['ChallengeFields']

export type NonceResponse = components['schemas']['NonceResponse']

export type VerifyRequest = components['schemas']['VerifyRequest']

export type VerifyResponse = components['schemas']['VerifyResponse']

// ---------------------------------------------------------------------------
// Seeks
// ---------------------------------------------------------------------------

export type CreateSeekRequest = components['schemas']['CreateSeekRequest']

export type SeekCreatorDto = components['schemas']['SeekCreatorDto']

export type SeekDto = components['schemas']['SeekDto']

export type SeekListResponse = components['schemas']['SeekListResponse']

export type CreateSeekResponse = components['schemas']['CreateSeekResponse']

export type CancelSeekResponse = components['schemas']['CancelSeekResponse']

// ---------------------------------------------------------------------------
// Games
// ---------------------------------------------------------------------------

export type GameDto = components['schemas']['GameDto']

export type GameListResponse = components['schemas']['GameListResponse']

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

// The OpenAPI spec declares `Action` as a free-form object (no properties
// defined), which openapi-typescript represents as `Record<string, never>`.
// That is too narrow for run-time use — variant-specific payloads do carry
// string/number values. Override the action field here so consumers can
// inspect those fields without type errors while still aliasing the rest of
// MoveEntry directly from the spec.
export type MoveEntry = Omit<components['schemas']['MoveEntry'], 'action'> & {
  action: Record<string, unknown>
}

export type MovesResponse = Omit<components['schemas']['MovesResponse'], 'moves'> & {
  moves: MoveEntry[]
}

// ---------------------------------------------------------------------------
// Challenges
// ---------------------------------------------------------------------------

export type CreateChallengeRequest = components['schemas']['CreateChallengeRequest']

export type ChallengeDto = components['schemas']['ChallengeDto']

export type ChallengeListResponse = components['schemas']['ChallengeListResponse']

// ---------------------------------------------------------------------------
// Variants
// ---------------------------------------------------------------------------

export type VariantDto = components['schemas']['VariantDto']

export type VariantListResponse = components['schemas']['VariantListResponse']

// ---------------------------------------------------------------------------
// Leaderboard
// ---------------------------------------------------------------------------

export type LeaderboardEntry = components['schemas']['LeaderboardEntry']

export type LeaderboardResponse = components['schemas']['LeaderboardResponse']

// ---------------------------------------------------------------------------
// Profile / User
// ---------------------------------------------------------------------------

export type ProfileDto = components['schemas']['ProfileDto']

export type UserStatusResponse = components['schemas']['UserStatusResponse']

export type UserRatingDto = components['schemas']['UserRatingDto']

export type UserRatingsResponse = components['schemas']['UserRatingsResponse']

export type RatingHistoryEntryDto = components['schemas']['RatingHistoryEntryDto']

export type RatingHistoryResponse = components['schemas']['RatingHistoryResponse']

// ---------------------------------------------------------------------------
// Readiness
// ---------------------------------------------------------------------------

// The spec has separate ReadyDoc and NotReadyDoc schemas; provide a union that
// covers both so existing call-sites (getReady) keep compiling.
export type ReadyResponse = components['schemas']['ReadyDoc'] | components['schemas']['NotReadyDoc']

// ---------------------------------------------------------------------------
// RFC 9457 problem+json error body
// ---------------------------------------------------------------------------

// Renamed from ProblemDetails in the spec; keep old name for client.ts.
export type ProblemJson = components['schemas']['ProblemDetails']
