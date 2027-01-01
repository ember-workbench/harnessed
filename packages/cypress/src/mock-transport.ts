import { registerMockTransport, resetMocks, wsShimScript, WsBridge } from '@harnessed-ts/mock'
import type { Dispatcher, InstalledTransport, MockReply, RawRequest } from '@harnessed-ts/mock'
import type { CyHttpMessages } from 'cypress/types/net-stubbing'
import { CYPRESS_DRIVER } from './driver-id'
import type { CypressEnv } from './env'

/**
 * How mocks reach Cypress. A harness runs inside one promise (see commands.ts),
 * where no `cy` command can be enqueued — so `mock(env)` cannot call
 * `cy.intercept` itself. Instead one catch-all intercept is registered before
 * every test, and hands each request to whichever mock is live. With no mock
 * live it lets the request through untouched.
 */
let live: Dispatcher | undefined

const POST_GLOBAL = '__harnessedWsPost'

/**
 * Requests this transport aborted, by method and URL, with when. Destroying a
 * request closes the browser's connection to Cypress's proxy, and Chromium
 * resends an idempotent request whose reused connection closed before any
 * response. That resend is the aborted request, not a new one: it is aborted
 * too rather than dispatched, or a hang() released by reset would come back
 * as an unhandled request once the handlers are gone.
 */
const aborted = new Map<string, number>()
const RESEND_WINDOW_MS = 1000

function kindOf(resourceType: string): RawRequest['kind'] {
  if (resourceType === 'fetch') return 'fetch'
  if (resourceType === 'xhr') return 'xhr'
  if (resourceType === 'document') return 'document'
  return 'other'
}

function bodyOf(body: unknown): RawRequest['body'] {
  if (body === undefined || body === null || body === '') return null
  if (typeof body === 'string') return body
  if (body instanceof ArrayBuffer) return new Uint8Array(body)
  if (ArrayBuffer.isView(body)) return new Uint8Array(body.buffer, body.byteOffset, body.byteLength)
  // Cypress hands a JSON body over already parsed.
  return JSON.stringify(body)
}

function rawRequest(request: CyHttpMessages.IncomingHttpRequest): RawRequest {
  return {
    method: request.method,
    url: request.url,
    headers: Object.fromEntries(
      Object.entries(request.headers).map(([name, value]) => [
        name,
        Array.isArray(value) ? value.join(', ') : value,
      ]),
    ),
    body: bodyOf(request.body),
    kind: kindOf(request.resourceType),
  }
}

/** Whether a request is the resend of one this transport aborted a moment ago. */
function isResend(key: string): boolean {
  const abortedAt = aborted.get(key)
  return abortedAt !== undefined && Date.now() - abortedAt < RESEND_WINDOW_MS
}

function replyBody(body: MockReply['body']) {
  if (body === null) return ''
  return typeof body === 'string' ? body : Cypress.Buffer.from(body)
}

async function answer(
  request: CyHttpMessages.IncomingHttpRequest,
  dispatcher: Dispatcher,
): Promise<void> {
  const key = `${request.method} ${request.url}`
  if (isResend(key)) {
    // Aborting the resend closes the connection again, and the browser may
    // resend again (Electron does several times), so each one renews the mark.
    aborted.set(key, Date.now())
    request.destroy()
    return
  }
  const result = await dispatcher.dispatch(rawRequest(request))
  if (result.kind === 'passthrough') return
  if (result.kind === 'error') {
    if (result.fault === 'abort') aborted.set(key, Date.now())
    request.destroy()
    return
  }
  const { status, headers, body } = result.reply
  request.reply({ statusCode: status, headers, body: replyBody(body) })
}

function interceptAll(): void {
  cy.intercept({ url: '**' }, async request => {
    if (live !== undefined) await answer(request, live)
  }).as('harnessed-mock')
}

/** Puts the WebSocket shim into each new AUT document while a mock has sockets. */
function shimSockets(win: Window): void {
  const dispatcher = live
  if (dispatcher === undefined || !dispatcher.hasWebSockets()) return
  // The AUT shares the spec's origin, so the bridge talks to it directly.
  const page = win as unknown as Record<string, unknown> & { eval(code: string): unknown }
  const bridge = new WsBridge(dispatcher, async raw => {
    ;(page['__harnessedWs'] as (message: string) => void)(raw)
  })
  page[POST_GLOBAL] = (raw: string) => bridge.receive(raw)
  page.eval(wsShimScript(POST_GLOBAL))
}

let hooked = false

/**
 * Registers the catch-all intercept before each test, and ends every mock
 * after it, reporting anything left unverified as that test's failure.
 * Importing `@harnessed-ts/cypress/mock` calls it; it runs once however many
 * times it is imported.
 */
export function registerMockHooks(): void {
  if (hooked) return
  hooked = true
  beforeEach(() => {
    aborted.clear()
    interceptAll()
  })
  // Mocha waits for the returned promise; no cy command is enqueued here.
  afterEach(() => resetMocks())
  Cypress.on('window:before:load', shimSockets)
}

registerMockTransport(CYPRESS_DRIVER, {
  // Buffered: `req.reply` sends the body in one piece.
  capabilities: { streaming: false, websockets: true, harRecord: false },
  // The AUT window is one object for the whole run; each test's mock is ended
  // after it, so the next test's `mock(env)` starts a fresh one.
  key: env => (env as CypressEnv).window,
  async install(env, dispatcher): Promise<InstalledTransport> {
    if (!hooked) {
      throw new Error(
        "harnessed: mocking under Cypress needs its hooks. Import '@harnessed-ts/cypress/mock' from your support file.",
      )
    }
    live = dispatcher
    return {
      async dispose() {
        if (live === dispatcher) live = undefined
      },
      // Component tests mount without navigating, so no `window:before:load`
      // follows; the document already there gets the shim now.
      async webSocketsChanged() {
        shimSockets((env as CypressEnv).window)
      },
    }
  },
})
