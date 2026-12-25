import { afterEach, describe, expect, it } from 'vitest'
import { harHandlers, mock, toHar } from '../src'
import type { ApiMock, Har, ObservedExchange } from '../src'
import { replyOf, send, testEnv } from './helpers'

let api: ApiMock | undefined
afterEach(async () => {
  await api?.dispose().catch(() => {})
})

const exchange = (over: Partial<ObservedExchange> = {}): ObservedExchange => ({
  request: {
    method: 'get',
    url: 'http://x/a?b=1&b=2#frag',
    headers: { accept: '*/*' },
    body: null,
  },
  status: 200,
  statusText: 'OK',
  headers: {},
  body: null,
  startedAt: 0,
  durationMs: 12,
  ...over,
})
const contentOf = (body: ObservedExchange['body'], type?: string) =>
  toHar([exchange({ body, headers: type === undefined ? {} : { 'content-type': type } })]).log
    .entries[0]!.response.content

describe('toHar', () => {
  it('writes every field of an exchange', () => {
    const observed = exchange({
      request: {
        method: 'post',
        url: 'http://x/a?b=1&b=2#frag',
        headers: { 'content-type': 'text/plain' },
        body: 'héllo',
      },
      status: 302,
      statusText: 'Found',
      headers: { location: '/b', 'content-type': 'text/html' },
      body: '<p>',
    })
    expect(toHar([observed])).toEqual({
      log: {
        version: '1.2',
        creator: { name: '@harnessed-ts/mock', version: '1' },
        entries: [
          {
            startedDateTime: '1970-01-01T00:00:00.000Z',
            time: 12,
            request: {
              method: 'POST',
              url: 'http://x/a?b=1&b=2#frag',
              httpVersion: 'HTTP/1.1',
              headers: [{ name: 'content-type', value: 'text/plain' }],
              queryString: [
                { name: 'b', value: '1' },
                { name: 'b', value: '2' },
              ],
              headersSize: -1,
              bodySize: 5,
              cookies: [],
              postData: { mimeType: 'text/plain', text: 'héllo' },
            },
            response: {
              status: 302,
              statusText: 'Found',
              httpVersion: 'HTTP/1.1',
              headers: [
                { name: 'location', value: '/b' },
                { name: 'content-type', value: 'text/html' },
              ],
              content: { size: 3, mimeType: 'text/html', text: '<p>' },
              redirectURL: '/b',
              headersSize: -1,
              bodySize: 3,
              cookies: [],
            },
            cache: {},
            timings: { send: 0, wait: 12, receive: 0 },
          },
        ],
      },
    })
  })

  it('leaves out what an exchange does not have', () => {
    const { request, response } = toHar([exchange()]).log.entries[0]!
    expect('postData' in request).toBe(false)
    expect(request.bodySize).toBe(0)
    expect(response.redirectURL).toBe('')
    const body = new Uint8Array([104, 105])
    const sent = exchange({ request: { ...exchange().request, headers: {}, body } })
    expect(toHar([sent]).log.entries[0]!.request.postData).toEqual({ mimeType: '', text: 'hi' })
  })

  it('writes a body as text, or as base64 when its type is not text', () => {
    const bytes = new Uint8Array([123, 125])
    expect(contentOf(null, 'text/css')).toEqual({ size: 0, mimeType: 'text/css' })
    expect(contentOf('{}')).toEqual({ size: 2, mimeType: '', text: '{}' })
    for (const mimeType of [
      'text/css',
      'application/json; charset=utf-8',
      'application/xml',
      'application/javascript',
      'application/vnd.api+json',
      'application/atom+xml',
    ])
      expect(contentOf(bytes, mimeType)).toEqual({ size: 2, mimeType, text: '{}' })
    for (const mimeType of ['', 'image/png', 'application/pdf'])
      expect(contentOf(bytes, mimeType)).toEqual({
        size: 2,
        mimeType,
        text: 'e30=',
        encoding: 'base64',
      })
  })
})

describe('harHandlers', () => {
  const entry = (method: string, url: string, response: object = {}, postData?: string) => ({
    request: { method, url, ...(postData === undefined ? {} : { postData: { text: postData } }) },
    response: { status: 200, headers: [], content: { mimeType: 'text/plain' }, ...response },
  })
  const har = (...entries: object[]) => ({ log: { entries } }) as unknown as Har
  const text = (value: string) => ({ content: { mimeType: 'text/plain', text: value } })
  const replay = async (recorded: Har, options?: Parameters<typeof harHandlers>[1]) => {
    api = mock(testEnv(), { onUnhandled: 'bypass' })
    await api.fromHar(recorded, options)
  }
  const bodyOf = async (request: Parameters<typeof send>[0]) => {
    const result = await send(request)
    return result.kind === 'reply' ? replyOf(result).body : result.kind
  }

  it('builds one definition for each entry, the first on top', () => {
    const definitions = harHandlers(
      har(
        entry('get', 'http://x/a.b#one', text('1')),
        entry('get', 'http://x/a.b', text('2')),
        entry('POST', 'http://x/a.b', { status: 201 }),
      ),
    )
    expect(
      definitions.map(({ name, method, pattern, times }) => [name, method, String(pattern), times]),
    ).toEqual([
      ['HAR POST http://x/a.b', 'POST', '/^http:\\/\\/x\\/a\\.b$/', undefined],
      ['HAR get http://x/a.b', 'GET', '/^http:\\/\\/x\\/a\\.b$/', undefined],
      ['HAR get http://x/a.b', 'GET', '/^http:\\/\\/x\\/a\\.b$/', 1],
    ])
    expect(definitions[0]!.respond).toMatchObject({ status: 201, body: null })
  })

  it('decodes base64, and leaves out the headers of the transfer', () => {
    const [definition] = harHandlers(
      har(
        entry('GET', 'http://x/a', {
          headers: [
            { name: 'Content-Length', value: '2' },
            { name: 'content-encoding', value: 'br' },
            { name: 'Transfer-Encoding', value: 'chunked' },
            { name: 'X-Id', value: '7' },
          ],
          content: { mimeType: 'image/png', text: 'aGk=', encoding: 'base64' },
        }),
      ),
    )
    expect(definition!.respond).toMatchObject({
      headers: { 'content-type': 'image/png', 'x-id': '7' },
      body: new Uint8Array([104, 105]),
    })
    const [untyped] = harHandlers(har(entry('GET', 'http://x/a', { content: { mimeType: '' } })))
    expect((untyped!.respond as { headers: object }).headers).toEqual({})
  })

  it('replays the entries of a URL in order, then the last one again', async () => {
    const url = 'http://x/a'
    await replay(har(entry('GET', url, text('1')), entry('GET', url, text('2'))))
    expect([await bodyOf({ url }), await bodyOf({ url }), await bodyOf({ url })]).toEqual([
      '1',
      '2',
      '2',
    ])
  })

  it('matches the body too with url+body', async () => {
    const url = 'http://x/a'
    await replay(
      har(
        entry('POST', url, text('one'), '1'),
        entry('POST', url, text('two'), '2'),
        entry('POST', url, text('none')),
      ),
      { match: 'url+body' },
    )
    const post = (body: string | null) => bodyOf({ method: 'POST', url, body })
    expect([await post('2'), await post('1'), await post(null), await post('3')]).toEqual([
      'two',
      'one',
      'none',
      'passthrough',
    ])
    expect(await post('2')).toBe('two')
  })

  it('ignores the origin with anyOrigin, and drops what the filter refuses', async () => {
    await replay(
      har(entry('GET', 'https://staging.x/a?b=1', text('a')), entry('GET', 'https://x/c.js')),
      { anyOrigin: true, filter: url => !url.endsWith('.js') },
    )
    expect(await bodyOf({ url: 'http://localhost:1/a?b=1' })).toBe('a')
    expect(await bodyOf({ url: 'http://localhost:1/a?b=2' })).toBe('passthrough')
    expect(await bodyOf({ url: 'https://x/c.js' })).toBe('passthrough')
  })
})

describe('fromHar with a request that got no response', () => {
  it('fails it, for the 0 of a browser and the -1 of Playwright', () => {
    for (const status of [0, -1]) {
      const response = { status, headers: [], content: {} }
      const har = {
        log: {
          entries: [{ request: { method: 'GET', url: 'http://x/a', headers: [] }, response }],
        },
      } as unknown as Har
      expect(harHandlers(har)[0]!.respond, String(status)).toMatchObject({ fault: 'network-error' })
    }
  })
})
