import { json, mock, resetMocks } from '@harnessed-ts/puppeteer/mock'
import { afterEach, describe, expect, it } from 'vitest'
import { FIXTURE_URL } from './fixture-url'
import { useBrowser } from './session'

const session = useBrowser()

afterEach(() => resetMocks())

/** What the mock transport of this driver promises beyond the shared catalog. */
describe('puppeteer mock transport', () => {
  it('lets the page load again after the mocks are gone', async () => {
    const page = session.page()
    const api = mock(session.env())
    await api.get('/api/ping').reply(() => json({ ok: true }))
    await page.goto(FIXTURE_URL)
    await resetMocks()
    const response = await page.goto(FIXTURE_URL, { timeout: 5000 })
    // 304 when the browser has the page in its cache.
    expect([200, 304]).toContain(response?.status())
  })

  it('mocks sockets again on the same page after the mocks are gone', async () => {
    const page = session.page()
    const first = mock(session.env())
    first.ws('**/live')
    await first.ready()
    await resetMocks()

    const second = mock(session.env())
    second.ws('**/live').onConnection(socket => socket.send('second'))
    await second.ready()
    await page.goto(FIXTURE_URL)
    const heard = await page.evaluate(
      () =>
        new Promise(resolve => {
          const socket = new WebSocket(`${location.origin.replace('http', 'ws')}/live`)
          socket.onmessage = event => resolve(event.data)
        }),
    )
    expect(heard).toBe('second')
  })

  it('records an exchange whose response is still being read when the recording stops', async () => {
    const page = session.page()
    const api = mock(session.env(), { onUnhandled: 'bypass' })
    const har = await api.recordHar()
    await page.goto(FIXTURE_URL)
    await page.evaluate(() => fetch('/', { method: 'POST', body: 'x'.repeat(200_000) }))
    const recorded = JSON.stringify(await har.stop())
    expect(recorded).toContain('x'.repeat(200_000))
  })
})
