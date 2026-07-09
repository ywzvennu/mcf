/**
 * Tests for the live Game page (`/game/:id`).
 *
 * The board, the game socket, the REST client, and auth are all mocked so the
 * page can be exercised in isolation: we assert it renders the board from a
 * snapshot, wires moves and the resign/draw/rematch controls to `submit`/the
 * rematch senders, ticks the clocks, navigates on a rematch acceptance, and
 * prompts to connect when logged out.
 */
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SnapshotMessage } from '../ws/protocol'
import type { UseGameSocket } from '../ws/useGameSocket'
import { renderWithProviders } from '../test/render'

// --- Mocks ------------------------------------------------------------------

const navigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return {
    ...actual,
    useParams: () => ({ id: 'game-1' }),
    useNavigate: () => navigate,
  }
})

vi.mock('../api/client', () => ({
  getGame: vi.fn(),
  getGameMoves: vi.fn(),
  getVariants: vi.fn(() => Promise.resolve({ variants: [] })),
}))

const authState = { session: { token: 'tok', userId: 'u1', address: '0xabc' } as unknown }
vi.mock('../auth', () => ({
  useAuth: () => authState,
}))

// The Board is mocked to a thin stand-in exposing the props we care about.
vi.mock('../components/Board', () => ({
  Board: ({
    fen,
    orientation,
    interactive,
    onMove,
  }: {
    fen: string
    orientation: string
    interactive: boolean
    onMove: (uci: string) => void
  }) => (
    <div
      data-testid="mock-board"
      data-fen={fen}
      data-orientation={orientation}
      data-interactive={String(interactive)}
    >
      <button type="button" data-testid="play-e2e4" onClick={() => onMove('e2e4')}>
        play
      </button>
    </div>
  ),
}))

// The RbcBoard is mocked to a thin stand-in exposing the phase and the two
// RBC action callbacks (sense / move) we care about at the page level.
vi.mock('../components/RbcBoard', () => ({
  RbcBoard: ({
    phase,
    interactive,
    onSense,
    onMove,
  }: {
    phase: string | null
    interactive: boolean
    onSense: (square: string) => void
    onMove: (uci: string) => void
  }) => (
    <div
      data-testid="mock-rbc-board"
      data-phase={phase ?? 'none'}
      data-interactive={String(interactive)}
    >
      <button type="button" data-testid="do-sense" onClick={() => onSense('e4')}>
        sense
      </button>
      <button type="button" data-testid="do-move" onClick={() => onMove('e2e4')}>
        move
      </button>
    </div>
  ),
}))

const socket: UseGameSocket = {
  snapshot: null,
  lastUpdate: null,
  lastReplay: null,
  lastError: null,
  rematchAccepted: null,
  state: 'open',
  submit: vi.fn(),
  chat: vi.fn(),
  rematchOffer: vi.fn(),
  rematchAccept: vi.fn(),
  rematchDecline: vi.fn(),
}
vi.mock('../ws/useGameSocket', () => ({
  useGameSocket: () => socket,
}))

import * as client from '../api/client'
import Game from './Game'

const mockedClient = vi.mocked(client)

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

// White's own one-sided RBC FEN (only White's pieces present).
const WHITE_OWN = '8/8/8/8/8/8/PPPPPPPP/RNBQKBNR'

function rbcSnapshot(over: Partial<SnapshotMessage> = {}): SnapshotMessage {
  return {
    type: 'snapshot' as const,
    protocol_version: 3,
    view: {
      own_fen: WHITE_OWN,
      side_to_move: 'white',
      your_color: 'white',
      phase: 'sense',
      last_sense: null,
      last_capture_square: null,
      status: 'ongoing',
    },
    status: 'ongoing' as const,
    your_color: 'white' as const,
    clock: { white_ms: 60_000, black_ms: 45_000 },
    ply: 0,
    side_to_move: 'white' as const,
    ...over,
  }
}

function snapshot(over: Partial<SnapshotMessage> = {}): SnapshotMessage {
  return {
    type: 'snapshot' as const,
    protocol_version: 3,
    view: {
      fen: START_FEN,
      side_to_move: 'white',
      legal_moves_uci: ['e2e4', 'd2d4'],
      status: 'ongoing',
      check: false,
      draw_offer: null,
    },
    status: 'ongoing' as const,
    your_color: 'white' as const,
    clock: { white_ms: 60_000, black_ms: 45_000 },
    ply: 0,
    side_to_move: 'white' as const,
    ...over,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  authState.session = { token: 'tok', userId: 'u1', address: '0xabc' }
  socket.snapshot = snapshot()
  socket.lastUpdate = null
  socket.rematchAccepted = null
  socket.state = 'open'
  mockedClient.getGame.mockResolvedValue({
    id: 'game-1',
    variant_id: 'standard',
    white: 'u1',
    black: 'u2',
    lifecycle: 'active',
    time_control: { type: 'real_time', initial_secs: 60, increment_secs: 0 },
    rated: true,
    created_at: '2024-01-01T00:00:00Z',
  })
  mockedClient.getGameMoves.mockResolvedValue({ game_id: 'game-1', moves: [] })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('Game page', () => {
  it('renders the board from the snapshot view, oriented to your color', () => {
    renderWithProviders(<Game />)
    const board = screen.getByTestId('mock-board')
    expect(board).toHaveAttribute('data-fen', START_FEN)
    expect(board).toHaveAttribute('data-orientation', 'white')
    // White to move and you are white → interactive.
    expect(board).toHaveAttribute('data-interactive', 'true')
  })

  it('is not interactive when it is not your turn', () => {
    socket.snapshot = snapshot({
      side_to_move: 'black',
      view: { ...(snapshot().view as object), side_to_move: 'black' },
    })
    renderWithProviders(<Game />)
    expect(screen.getByTestId('mock-board')).toHaveAttribute('data-interactive', 'false')
  })

  it('submits a move action when the board reports a move', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Game />)
    await user.click(screen.getByTestId('play-e2e4'))
    expect(socket.submit).toHaveBeenCalledWith({ type: 'move', uci: 'e2e4' })
  })

  it('renders both clocks from the snapshot', () => {
    renderWithProviders(<Game />)
    expect(screen.getByTestId('clock-white')).toHaveTextContent('1:00')
    expect(screen.getByTestId('clock-black')).toHaveTextContent('0:45')
  })

  it('ticks the clock for the side to move', () => {
    vi.useFakeTimers()
    renderWithProviders(<Game />)
    expect(screen.getByTestId('clock-white')).toHaveTextContent('1:00')
    act(() => {
      vi.advanceTimersByTime(2_000)
    })
    // White (side to move) counts down; black stays put.
    expect(screen.getByTestId('clock-white')).toHaveTextContent('0:58')
    expect(screen.getByTestId('clock-black')).toHaveTextContent('0:45')
  })

  it('resign and draw controls submit the right actions', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Game />)
    await user.click(screen.getByTestId('btn-resign'))
    expect(socket.submit).toHaveBeenCalledWith({ type: 'resign' })
    await user.click(screen.getByTestId('btn-offer-draw'))
    expect(socket.submit).toHaveBeenCalledWith({ type: 'offer_draw' })
  })

  it('shows accept/decline draw when the opponent has offered a draw', async () => {
    const user = userEvent.setup()
    socket.snapshot = snapshot({ view: { ...(snapshot().view as object), draw_offer: 'black' } })
    renderWithProviders(<Game />)
    await user.click(screen.getByTestId('btn-accept-draw'))
    expect(socket.submit).toHaveBeenCalledWith({ type: 'accept_draw' })
    await user.click(screen.getByTestId('btn-decline-draw'))
    expect(socket.submit).toHaveBeenCalledWith({ type: 'decline_draw' })
  })

  it('shows the result and a rematch offer button when finished', async () => {
    const user = userEvent.setup()
    socket.snapshot = snapshot({
      status: { finished: { winner: 'white', reason: 'checkmate' } },
      side_to_move: undefined,
    })
    renderWithProviders(<Game />)
    expect(screen.getByTestId('game-status')).toHaveTextContent('White wins')
    await user.click(screen.getByTestId('btn-rematch'))
    expect(socket.rematchOffer).toHaveBeenCalledTimes(1)
  })

  it('navigates to the new game when a rematch is accepted', async () => {
    socket.rematchAccepted = { type: 'rematch_accepted', game_id: 'game-2' }
    renderWithProviders(<Game />)
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/game/game-2'))
  })

  it('sends chat and echoes the sent line', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Game />)
    await user.type(screen.getByTestId('chat-input'), 'gg')
    await user.click(screen.getByTestId('chat-send'))
    expect(socket.chat).toHaveBeenCalledWith('gg')
    expect(screen.getByTestId('game-chat-log')).toHaveTextContent('gg')
  })

  it('renders moves from getGameMoves', async () => {
    mockedClient.getGameMoves.mockResolvedValue({
      game_id: 'game-1',
      moves: [
        {
          ply: 0,
          player: 'white',
          action: { type: 'move', uci: 'e2e4' },
          created_at: '2024-01-01T00:00:00Z',
        },
      ],
    })
    renderWithProviders(<Game />)
    await waitFor(() => expect(screen.getByTestId('game-moves')).toHaveTextContent('e2e4'))
  })

  it('prompts to connect when logged out', () => {
    authState.session = null
    renderWithProviders(<Game />)
    expect(screen.getByTestId('game-connect-prompt')).toBeInTheDocument()
    expect(screen.queryByTestId('mock-board')).not.toBeInTheDocument()
  })

  it('shows Claim draw button when can_claim_draw is true and submits claim_draw', async () => {
    const user = userEvent.setup()
    socket.snapshot = snapshot({
      view: { ...(snapshot().view as object), can_claim_draw: true },
    })
    renderWithProviders(<Game />)
    const btn = screen.getByTestId('btn-claim-draw')
    expect(btn).toBeInTheDocument()
    await user.click(btn)
    expect(socket.submit).toHaveBeenCalledWith({ type: 'claim_draw' })
  })

  it('does not show Claim draw button when can_claim_draw is false', () => {
    socket.snapshot = snapshot({
      view: { ...(snapshot().view as object), can_claim_draw: false },
    })
    renderWithProviders(<Game />)
    expect(screen.queryByTestId('btn-claim-draw')).not.toBeInTheDocument()
  })

  it('does not render the RBC board for a standard game', () => {
    renderWithProviders(<Game />)
    expect(screen.getByTestId('mock-board')).toBeInTheDocument()
    expect(screen.queryByTestId('mock-rbc-board')).not.toBeInTheDocument()
  })
})

describe('Game page — RBC', () => {
  beforeEach(() => {
    socket.snapshot = rbcSnapshot()
    mockedClient.getGame.mockResolvedValue({
      id: 'game-1',
      variant_id: 'rbc',
      white: 'u1',
      black: 'u2',
      lifecycle: 'active',
      time_control: { type: 'real_time', initial_secs: 60, increment_secs: 0 },
      rated: true,
      created_at: '2024-01-01T00:00:00Z',
    })
  })

  it('renders the RBC fog board with the current phase, not the standard board', () => {
    renderWithProviders(<Game />)
    const board = screen.getByTestId('mock-rbc-board')
    expect(board).toHaveAttribute('data-phase', 'sense')
    expect(board).toHaveAttribute('data-interactive', 'true')
    expect(screen.queryByTestId('mock-board')).not.toBeInTheDocument()
  })

  it('submits a sense action from the board', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Game />)
    await user.click(screen.getByTestId('do-sense'))
    expect(socket.submit).toHaveBeenCalledWith({ type: 'sense', square: 'e4' })
  })

  it('submits a move action from the board', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Game />)
    await user.click(screen.getByTestId('do-move'))
    expect(socket.submit).toHaveBeenCalledWith({ type: 'move', uci: 'e2e4' })
  })

  it('shows a phase-aware status line', () => {
    renderWithProviders(<Game />)
    expect(screen.getByTestId('game-status')).toHaveTextContent('Your turn — sense')
  })

  it('disables Pass during the sense phase and enables it in the move phase', () => {
    renderWithProviders(<Game />)
    expect(screen.getByTestId('btn-pass')).toBeDisabled()
  })

  it('submits a pass action in the move phase', async () => {
    const user = userEvent.setup()
    socket.snapshot = rbcSnapshot({
      view: { ...(rbcSnapshot().view as object), phase: 'move' },
    })
    renderWithProviders(<Game />)
    const pass = screen.getByTestId('btn-pass')
    expect(pass).toBeEnabled()
    await user.click(pass)
    expect(socket.submit).toHaveBeenCalledWith({ type: 'pass' })
  })

  it('reuses Resign for the RBC flow', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Game />)
    await user.click(screen.getByTestId('btn-resign'))
    expect(socket.submit).toHaveBeenCalledWith({ type: 'resign' })
  })

  it('does not offer draw controls in RBC', () => {
    renderWithProviders(<Game />)
    expect(screen.queryByTestId('btn-offer-draw')).not.toBeInTheDocument()
  })
})
