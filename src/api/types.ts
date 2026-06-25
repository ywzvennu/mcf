// TypeScript types mirroring the MCS server DTOs (Rust serde → snake_case).

// ---------------------------------------------------------------------------
// Shared primitives
// ---------------------------------------------------------------------------

export type UserId = string
export type GameId = string
export type SeekId = string
export type ChallengeId = string
export type EvmAddress = string

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export type ColorPreference = 'white' | 'black' | 'random'

export type ChallengeStatus = 'pending' | 'accepted' | 'declined' | 'canceled'

export type GameLifecycle = 'created' | 'active' | 'finished'

export type Color = 'white' | 'black'

// ---------------------------------------------------------------------------
// TimeControl
// tagged union: { "type": "real_time" | "correspondence" | "unlimited", ... }
// ---------------------------------------------------------------------------

export type TimeControlRealTime = {
  type: 'real_time'
  initial_secs: number
  increment_secs: number
}

export type TimeControlCorrespondence = {
  type: 'correspondence'
  days_per_move: number
}

export type TimeControlUnlimited = {
  type: 'unlimited'
}

export type TimeControl = TimeControlRealTime | TimeControlCorrespondence | TimeControlUnlimited

// ---------------------------------------------------------------------------
// Ratings
// ---------------------------------------------------------------------------

export interface RatingDto {
  value: number
  deviation: number
  volatility: number
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export interface ChallengeFields {
  domain: string
  address: EvmAddress
  uri: string
  chain_id: number
  nonce: string
  issued_at: string
  statement: string
  expiration: string
}

export interface NonceResponse {
  message: string
  challenge: ChallengeFields
}

export interface VerifyRequest {
  message: string
  signature: string
}

export interface VerifyResponse {
  token: string
  user_id: UserId
  address: EvmAddress
}

// ---------------------------------------------------------------------------
// Seeks
// ---------------------------------------------------------------------------

export interface CreateSeekRequest {
  variant_id: string
  time_control: TimeControl
  color_preference: ColorPreference
  rated?: boolean
}

export interface SeekCreatorDto {
  user_id: UserId
  address?: EvmAddress
}

export interface SeekDto {
  seek_id: SeekId
  creator: SeekCreatorDto
  variant_id: string
  time_control: TimeControl
  rated: boolean
  color_preference: ColorPreference
  created_at: string
}

export interface SeekListResponse {
  seeks: SeekDto[]
}

export type CreateSeekResponse =
  | { status: 'queued'; seek_id: SeekId }
  | { status: 'paired'; game: GameDto }

export interface CancelSeekResponse {
  cancelled: SeekId
}

// ---------------------------------------------------------------------------
// Games
// ---------------------------------------------------------------------------

export interface GameDto {
  id: GameId
  variant_id: string
  white: UserId
  black: UserId
  white_rating?: RatingDto
  black_rating?: RatingDto
  lifecycle: GameLifecycle
  time_control: TimeControl
  rated: boolean
  created_at: string
}

export interface GameListResponse {
  games: GameDto[]
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

export interface MoveEntry {
  ply: number
  player: Color
  // Raw variant action payload — structure varies by variant.
  action: Record<string, unknown>
  clock_white_ms?: number
  clock_black_ms?: number
  created_at: string
}

export interface MovesResponse {
  game_id: GameId
  moves: MoveEntry[]
}

// ---------------------------------------------------------------------------
// Challenges
// ---------------------------------------------------------------------------

export interface CreateChallengeRequest {
  opponent_address: string
  variant_id: string
  time_control: TimeControl
  rated?: boolean
  color?: ColorPreference
}

export interface ChallengeDto {
  id: ChallengeId
  challenger: UserId
  challenged: UserId
  variant_id: string
  time_control: TimeControl
  rated: boolean
  color_preference: ColorPreference
  status: ChallengeStatus
  game_id?: GameId
  created_at: string
}

export interface ChallengeListResponse {
  incoming: ChallengeDto[]
  outgoing: ChallengeDto[]
}

// ---------------------------------------------------------------------------
// Variants
// ---------------------------------------------------------------------------

export interface VariantDto {
  id: string
  display_name: string
}

export interface VariantListResponse {
  variants: VariantDto[]
}

// ---------------------------------------------------------------------------
// Leaderboard
// ---------------------------------------------------------------------------

export interface LeaderboardEntry {
  user_id: UserId
  address?: EvmAddress
  rating: RatingDto
}

export interface LeaderboardResponse {
  variant: string
  entries: LeaderboardEntry[]
}

// ---------------------------------------------------------------------------
// Profile / User
// ---------------------------------------------------------------------------

export interface ProfileDto {
  id: UserId
  address: EvmAddress
  username: string | null
  created_at: string
  online: boolean
}

export interface UserStatusResponse {
  online: boolean
  last_seen?: string
}

export interface UserRatingDto {
  variant_id: string
  rating: RatingDto
  provisional: boolean
}

export interface UserRatingsResponse {
  user_id: UserId
  ratings: UserRatingDto[]
}

export interface RatingHistoryEntryDto {
  value: number
  deviation: number
  game_id: GameId
  created_at: string
}

export interface RatingHistoryResponse {
  user_id: UserId
  variant_id: string
  entries: RatingHistoryEntryDto[]
}

// ---------------------------------------------------------------------------
// Readiness
// ---------------------------------------------------------------------------

export interface ReadyResponse {
  status: 'ready' | 'unavailable'
  failed?: string
}

// ---------------------------------------------------------------------------
// RFC 9457 problem+json error body
// ---------------------------------------------------------------------------

export interface ProblemJson {
  type: string
  title: string
  status: number
  detail: string
}
