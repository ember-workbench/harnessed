import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { wsShim } from '../src/ws-shim'

/** The socket the page gets, with the test in the place of the bridge. */
class FakeCloseEvent extends Event {
  readonly code: number
  readonly reason: string
  readonly wasClean: boolean
  constructor(type: string, init: { code: number; reason: string; wasClean: boolean }) {
    super(type)
    this.code = init.code
    this.reason = init.reason
    this.wasClean = init.wasClean
  }
}

/** The network's own socket, for a URL that no mock takes. */
class RealSocket extends EventTarget {
  static last: RealSocket | undefined
  readyState = 1
  protocol = 'chat'
  binaryType = 'blob'
  readonly sent: unknown[] = []
  readonly closed: unknown[] = []
  readonly args: unknown[]
  constructor(...args: unknown[]) {
    super()
    this.args = args
    RealSocket.last = this
  }
  send(data: unknown): void {
    this.sent.push(data)
  }
  close(...args: unknown[]): void {
    this.closed.push(args)
  }
}

interface Page {
  WebSocket: typeof WebSocket
  __harnessedWs: (raw: string) => void
}

let page: Page
let posted: Record<string, unknown>[]
const settle = () => new Promise(resolve => setTimeout(resolve, 5))
const tell = async (message: object): Promise<void> => {
  page.__harnessedWs(JSON.stringify(message))
  await settle()
}

/** A socket, and each event it sent, as a line. */
function open(...args: [string, string?]) {
  const socket = new page.WebSocket(...args)
  const events: string[] = []
  const log = (event: Event) => {
    const { data, code, reason } = event as MessageEvent & CloseEvent
    events.push([event.type, data, code, reason].filter(part => part !== undefined).join(' '))
  }
  for (const type of ['open', 'message', 'close', 'error']) socket.addEventListener(type, log)
  return { socket, events }
}

beforeEach(() => {
  posted = []
  RealSocket.last = undefined
  const window = {
    WebSocket: RealSocket,
    location: { href: 'http://app.test/page' },
    post: (raw: string) => posted.push(JSON.parse(raw) as Record<string, unknown>),
  }
  vi.stubGlobal('window', window)
  vi.stubGlobal('CloseEvent', FakeCloseEvent)
  wsShim('post')
  page = window as unknown as Page
})
afterEach(() => vi.unstubAllGlobals())

describe('wsShim', () => {
  it('installs one time', () => {
    const { WebSocket } = page
    wsShim('post')
    expect(page.WebSocket).toBe(WebSocket)
  })

  it('connects, opens, and carries messages both ways', async () => {
    const { socket, events } = open('/live')
    const onmessage = vi.fn()
    socket.onmessage = onmessage
    expect(posted).toEqual([{ type: 'connect', id: 1, url: 'ws://app.test/live' }])
    expect(() => socket.send('early')).toThrow('WebSocket is not open')
    await tell({ type: 'message', id: 1, data: 'before open' })
    await tell({ type: 'accept', id: 1 })
    expect(socket.readyState).toBe(1)
    socket.send('hi')
    expect(posted.at(-1)).toEqual({ type: 'message', id: 1, data: 'hi' })
    await tell({ type: 'message', id: 1, data: 'yo' })
    await tell({ type: 'message', id: 9, data: 'to nobody' })
    expect(events).toEqual(['open', 'message yo'])
    expect(onmessage).toHaveBeenCalledOnce()
  })

  it('closes from the server, with 1000 when it gives no code', async () => {
    const first = open('/a')
    const second = open('/b')
    await tell({ type: 'close', id: 1, code: 4001, reason: 'bye' })
    await tell({ type: 'close', id: 2 })
    await tell({ type: 'close', id: 2 })
    expect(first.events).toEqual(['close 4001 bye'])
    expect(second.events).toEqual(['close 1000 '])
    expect(second.socket.readyState).toBe(3)
  })

  it('sends no event inside close(), and one close event after it', async () => {
    const { socket, events } = open('/a')
    await tell({ type: 'accept', id: 1 })
    socket.close(4000, 'done')
    socket.close()
    expect([socket.readyState, events]).toEqual([2, ['open']])
    page.__harnessedWs(JSON.stringify({ type: 'close', id: 1, code: 1000 }))
    await settle()
    expect([socket.readyState, events]).toEqual([3, ['open', 'close 4000 done']])
    expect(posted.slice(1)).toEqual([{ type: 'close', id: 1, code: 4000, reason: 'done' }])
  })

  it('does not open a socket that the app closed first', async () => {
    const mocked = open('/a')
    const real = open('/b')
    page.__harnessedWs(JSON.stringify({ type: 'accept', id: 1 }))
    page.__harnessedWs(JSON.stringify({ type: 'passthrough', id: 2 }))
    mocked.socket.close()
    real.socket.close()
    await settle()
    expect(mocked.events).toEqual(['close 1000 '])
    expect(real.events).toEqual(['close 1000 '])
    expect(RealSocket.last).toBeUndefined()
  })

  it('stands in front of the real socket for a URL that no mock takes', async () => {
    const { socket, events } = open('wss://feed.test/x', 'chat')
    const plain = open('/plain')
    await tell({ type: 'passthrough', id: 1 })
    const real = RealSocket.last!
    expect(real.args).toEqual(['wss://feed.test/x', 'chat'])
    real.dispatchEvent(new Event('open'))
    real.dispatchEvent(new MessageEvent('message', { data: 'live' }))
    real.dispatchEvent(new Event('error'))
    socket.send('hi')
    socket.close(1001, 'later')
    expect([real.sent, real.closed]).toEqual([['hi'], [[1001, 'later']]])
    real.readyState = 3
    real.dispatchEvent(new FakeCloseEvent('close', { code: 1001, reason: 'later', wasClean: true }))
    expect(events).toEqual(['open', 'message live', 'error', 'close 1001 later'])
    expect([socket.readyState, socket.protocol]).toEqual([3, 'chat'])
    await tell({ type: 'passthrough', id: 2 })
    expect(RealSocket.last!.args).toEqual(['ws://app.test/plain'])
    expect(plain.events).toEqual([])
  })
})
