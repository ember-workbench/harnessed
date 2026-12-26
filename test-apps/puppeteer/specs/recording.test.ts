import { EventEmitter } from 'node:events'
import { puppeteer } from '@harnessed-ts/puppeteer'
import { mock, resetMocks } from '@harnessed-ts/puppeteer/mock'
import type { Page } from 'puppeteer'
import { afterEach, describe, expect, it } from 'vitest'

afterEach(() => resetMocks())

/** A page with no browser: it gives the transport the responses that a test emits. */
class FakePage extends EventEmitter {
  async setRequestInterception(): Promise<void> {}

  /** A response whose body Puppeteer gives when `body` settles. */
  respond(path: string, body: Promise<Buffer>): void {
    const request = {
      method: () => 'GET',
      url: () => `http://app.test${path}`,
      headers: () => ({}),
      postData: () => undefined,
    }
    this.emit('response', {
      request: () => request,
      status: () => 200,
      statusText: () => 'OK',
      headers: () => ({ 'content-type': 'text/plain' }),
      buffer: () => body,
    })
  }
}

async function record() {
  const page = new FakePage()
  const har = await mock(puppeteer(page as unknown as Page), {
    onUnhandled: 'bypass',
  }).recordHar()
  return { page, har }
}

const later = (text: string, ms: number): Promise<Buffer> =>
  new Promise(resolve => setTimeout(() => resolve(Buffer.from(text)), ms))
const never = (): Promise<Buffer> => new Promise(() => {})

describe('har.stop()', () => {
  it('does not wait without end for a response that stays open', { timeout: 5000 }, async () => {
    const { page, har } = await record()
    page.respond('/events', never())
    page.respond('/slow', later('slow body', 100))
    const { entries } = (await har.stop()).log
    expect(entries.map(entry => [entry.request.url, entry.response.content.text])).toEqual([
      ['http://app.test/slow', 'slow body'],
    ])
  })

  it('stops at once when each body is read', async () => {
    const { page, har } = await record()
    page.respond('/slow', later('slow body', 50))
    const started = Date.now()
    expect((await har.stop()).log.entries).toHaveLength(1)
    expect(Date.now() - started).toBeLessThan(800)
  })
})
