import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useGameSocket, type UseGameSocketOptions } from './useGameSocket'
import type { WebSocketLike } from './GameSocket'
import type { ServerMessage } from './protocol'

const OPEN = 1
const CLOSED = 3

class MockWebSocket implements WebSocketLike {
  static instances: MockWebSocket[] = []
  readonly url: string
  readonly protocols: string[]
  readyState = 0
  readonly sent: string[] = []
  onopen: ((this: WebSocketLike, ev: unknown) => void) | null = null
  onclose: ((this: WebSocketLike, ev: { code: number; reason: string }) => void) | null = null
  onerror: ((this: WebSocketLike, ev: unknown) => void) | null = null
  onmessage: ((this: WebSocketLike, ev: { data: unknown }) => void) | null = null

  constructor(url: string, protocols: string[] = []) {
    this.url = url
    this.protocols = protocols
    MockWebSocket.instances.push(this)
  }
  send(data: string): void {
    this.sent.push(data)
  }
  close(): void {
    this.readyState = CLOSED
  }
  open(): void {
    this.readyState = OPEN
    this.onopen?.call(this, {})
  }
  deliverMessage(message: ServerMessage): void {
    this.onmessage?.call(this, { data: JSON.stringify(message) })
  }
}

function latest(): MockWebSocket {
  return MockWebSocket.instances[MockWebSocket.instances.length - 1]
}

const options: UseGameSocketOptions = {
  baseUrl: 'ws://example.test',
  webSocketFactory: (url, protocols) => new MockWebSocket(url, protocols),
}

function Harness({ gameId, token }: { gameId: string | null; token: string | null }) {
  const { state, snapshot, lastUpdate, submit } = useGameSocket(gameId, token, options)
  return (
    <div>
      <span data-testid="state">{state}</span>
      <span data-testid="ply">{snapshot ? snapshot.ply : 'none'}</span>
      <span data-testid="update">{lastUpdate ? 'yes' : 'no'}</span>
      <button onClick={() => submit({ type: 'move', uci: 'e2e4' })}>move</button>
    </div>
  )
}

beforeEach(() => {
  MockWebSocket.instances = []
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useGameSocket', () => {
  it('stays closed without a game id or token', () => {
    render(<Harness gameId={null} token={null} />)
    expect(screen.getByTestId('state').textContent).toBe('closed')
    expect(MockWebSocket.instances).toHaveLength(0)
  })

  it('connects, opens, and exposes the snapshot and updates', () => {
    render(<Harness gameId="g1" token="t1" />)
    expect(screen.getByTestId('state').textContent).toBe('connecting')
    expect(latest().url).toBe('ws://example.test/ws/game/g1')
    expect(latest().protocols).toEqual(['mcs.v1', 'mcs.token.t1'])

    act(() => latest().open())
    expect(screen.getByTestId('state').textContent).toBe('open')

    act(() =>
      latest().deliverMessage({
        type: 'snapshot',
        protocol_version: 3,
        view: null,
        status: 'ongoing',
        your_color: 'white',
        ply: 4,
      }),
    )
    expect(screen.getByTestId('ply').textContent).toBe('4')

    act(() =>
      latest().deliverMessage({
        type: 'update',
        view: null,
        event: { events: [], status: 'ongoing' },
      }),
    )
    expect(screen.getByTestId('update').textContent).toBe('yes')
  })

  it('closes the socket on unmount', () => {
    const { unmount } = render(<Harness gameId="g1" token="t1" />)
    const ws = latest()
    act(() => ws.open())
    unmount()
    expect(ws.readyState).toBe(CLOSED)
  })
})
