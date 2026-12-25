import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  Api,
  ApiHarness,
  delayed,
  file,
  Get,
  harHandlers,
  http,
  json,
  mock,
  mockMatchers,
  networkError,
  openApi,
  passthrough,
  status,
  text,
} from '../src'
import type { ApiMock, ExchangeValidator, Har, MockOptions, RecordedCall } from '../src'
import { graphqlSchema } from '../src/graphql-schema'
import { partialMatch } from '../src/handler'
import type { RequestExpectation } from '../src/matchers'
import { toMockRequest } from '../src/request'
import { replyOf, send, testEnv } from './helpers'

/** What one request meets on its way through the handlers, one rule at a time. */
let api: ApiMock

function fresh(options?: MockOptions): ApiMock {
  api = mock(testEnv(), options)
  return api
}

const bodyOf = async (request: Parameters<typeof send>[0]) => replyOf(await send(request)).body

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(async () => {
  vi.restoreAllMocks()
  await api?.dispose().catch(() => {})
})

describe('a pattern with the g flag', () => {
  it('matches each request, not every other one', async () => {
    fresh()
    const route = await api
      .get('/api/x')
      .withQuery({ q: /a/g })
      .withHeaders({ mode: /b/g })
      .reply(text('ok'))
    const request = { url: 'http://x/api/x?q=xa', headers: { mode: 'xb' } }
    for (let i = 0; i < 3; i++) expect(await bodyOf(request)).toBe('ok')
    expect(api.calls(/api/g)).toHaveLength(3)
    const expected = { query: { q: /a/g }, headers: { mode: /b/g } }
    expect((await mockMatchers.toHaveBeenRequestedWith(route, expected)).pass).toBe(true)
    expect((await mockMatchers.toHaveBeenRequestedWith(route, expected)).pass).toBe(true)
  })

  it('matches each body and each GraphQL operation', async () => {
    fresh()
    await api.post('/api/x').withBody({ name: /da/g }).reply(text('ok'))
    await api.graphql.query(/User/g, json({ data: null }))
    const headers = { 'content-type': 'application/json' }
    for (let i = 0; i < 2; i++) {
      expect(
        await bodyOf({ method: 'POST', url: 'http://x/api/x', headers, body: '{"name":"Ada"}' }),
      ).toBe('ok')
      const body = '{"query":"query GetUser { a }"}'
      expect(await bodyOf({ method: 'POST', url: 'http://x/graphql', headers, body })).toBe(
        '{"data":null}',
      )
    }
  })
})

describe('an expected value that is not a string or a pattern', () => {
  it('is an error, and never matches a part of the text', async () => {
    fresh()
    const route = await api.get('/api/x').reply(text('ok'))
    await bodyOf({ url: 'http://x/api/x?page=10' })
    for (const page of [1, undefined, null]) {
      const expected = { query: { page: page as never } }
      await expect(mockMatchers.toHaveBeenRequestedWith(route, expected)).rejects.toThrow(TypeError)
    }
  })
})

describe('a request that is hard to read', () => {
  it('is answered when its variables parameter is not JSON', async () => {
    fresh()
    await api.get('/search').reply(({ query }) => text(query['variables']!))
    expect(await bodyOf({ url: 'http://x/search?query=shoes&variables=red' })).toBe('red')
  })

  it('keeps a param as it is when its escape is not valid', async () => {
    fresh()
    await api.get('/users/:id').reply(({ params }) => text(params.id))
    expect(await bodyOf({ url: 'http://x/users/50%' })).toBe('50%')
    expect(await bodyOf({ url: 'http://x/users/a%20b' })).toBe('a b')
  })
})

describe('code of the test that throws', () => {
  it('in a predicate: verify() reports it, and the next handler answers', async () => {
    fresh()
    await api.post('/api/x').reply(text('beneath'))
    await api
      .post('/api/x')
      .where(({ body }) => (body as { id: number }).id === 1)
      .reply(text('one'))
    expect(await bodyOf({ method: 'POST', url: 'http://x/api/x' })).toBe('beneath')
    expect(() => api.verify()).toThrow(/POST \/api\/x threw while matching POST http:\/\/x\/api\/x/)
  })

  it('in a validator: verify() names it, and the reply is sent', async () => {
    const broken = () => {
      throw new Error('no schema')
    }
    fresh({ validators: [{ name: 'mine', validateReply: broken }] })
    await api.get('/api/x').reply(text('ok'))
    expect(await bodyOf({ url: 'http://x/api/x' })).toBe('ok')
    expect(() => api.verify()).toThrow(/mine threw while validating the reply.*no schema/)
  })
})

describe('a reply schema that throws', () => {
  it('is reported by verify(), and the reply is sent', async () => {
    fresh()
    const validate = () => {
      throw new Error('bad refine')
    }
    await api
      .get('/api/x')
      .returns({ '~standard': { version: 1, vendor: 'test', validate } })
      .reply(json(1))
    expect(await bodyOf({ url: 'http://x/api/x' })).toBe('1')
    expect(() => api.verify()).toThrow(/GET \/api\/x reply: the schema threw: bad refine/)
  })
})

describe('a reply with no body', () => {
  it('is not checked against the reply schema', async () => {
    fresh()
    const validate = vi.fn(() => ({ issues: [{ message: 'never' }] }))
    await api
      .get('/api/x')
      .returns({ '~standard': { version: 1, vendor: 'test', validate } })
      .reply(status(204))
    await send({ url: 'http://x/api/x' })
    expect(validate).not.toHaveBeenCalled()
  })
})

describe('.once() with requests at the same time', () => {
  it('answers one of them', async () => {
    fresh()
    await api.get('/api/x').reply(text('always'))
    const once = await api
      .get('/api/x')
      .once()
      .reply(async () => {
        await new Promise(resolve => setTimeout(resolve, 5))
        return text('first')
      })
    const url = 'http://x/api/x'
    const bodies = await Promise.all([bodyOf({ url }), bodyOf({ url }), bodyOf({ url })])
    expect(bodies.sort()).toEqual(['always', 'always', 'first'])
    expect([once.remaining, once.callCount]).toEqual([0, 1])
  })

  it('is not used up by a request that it declines, or that fails', async () => {
    fresh()
    await api.get('/api/x').reply(text('beneath'))
    const answers: string[] = []
    const once = await api
      .get('/api/x')
      .once()
      .reply(() => (answers.length === 0 ? undefined : text(answers[0]!)))
    expect(await bodyOf({ url: 'http://x/api/x' })).toBe('beneath')
    expect(once.remaining).toBe(1)
    answers.push('once')
    expect(await bodyOf({ url: 'http://x/api/x' })).toBe('once')
    expect(await bodyOf({ url: 'http://x/api/x' })).toBe('beneath')
  })
})

describe('validators', () => {
  const problems = (validator: ExchangeValidator, reply: ReturnType<typeof json>, body = '') =>
    validator.validateReply!(
      toMockRequest(
        { method: 'POST', url: 'http://x/graphql', headers: {}, body: body || null },
        {},
        undefined,
      ),
      reply,
    )

  it('GraphQL: a result that is JSON null has no data to check', async () => {
    const schema = graphqlSchema('type Query { a: Int }')
    expect(await problems(schema, json(null), '{"query":"{ a }"}')).toEqual([])
  })

  it('OpenAPI: reads properties by their own names, and a pattern that needs no u flag', async () => {
    const schema = {
      type: 'object',
      required: ['toString'],
      properties: { code: { type: 'string', pattern: '^a\\_b$' } },
      additionalProperties: false,
    }
    const doc = {
      openapi: '3.1.0',
      paths: {
        '/graphql': {
          post: { responses: { 200: { content: { 'application/json': { schema } } } } },
        },
      },
    }
    const at = 'POST /graphql 200 response at'
    expect(await problems(openApi(doc), json({ code: 'a_b', constructor: 1 }))).toEqual([
      `${at} /: missing required property "toString"`,
      `${at} /: unexpected property "constructor"`,
    ])
    expect(await problems(openApi(doc), json({ code: 'ab', toString: 1 }))).toEqual([
      `${at} /code: does not match ^a\\_b$`,
      `${at} /: unexpected property "toString"`,
    ])
  })
})

describe('fromHar', () => {
  const har = (response: object): Har =>
    ({
      log: {
        entries: [
          {
            request: { method: 'GET', url: 'http://x/a' },
            response: { status: 200, headers: [], content: { mimeType: '' }, ...response },
          },
        ],
      },
    }) as unknown as Har

  it('replays each cookie of a response', () => {
    const headers = [
      { name: 'Set-Cookie', value: 'a=1' },
      { name: 'Vary', value: 'Accept' },
      { name: 'set-cookie', value: 'b=2' },
      { name: 'vary', value: 'Origin' },
    ]
    expect(harHandlers(har({ headers }))[0]!.respond).toMatchObject({
      headers: { 'set-cookie': 'a=1\nb=2', vary: 'Accept, Origin' },
    })
  })

  it('replays a request that failed as a network error', async () => {
    fresh()
    await api.fromHar(har({ status: 0 }))
    expect(await send({ url: 'http://x/a' })).toEqual({ kind: 'error', fault: 'network-error' })
  })
})

describe('api.use()', () => {
  @Api({ base: '/api/things' })
  class ThingsApi extends ApiHarness {
    @Get('/a') a() {
      return text('a')
    }
    @Get('/b') b() {
      return text('b')
    }
  }
  const at = (path: string) => bodyOf({ url: `http://x${path}` })

  it('takes nested lists, a class with and without overrides, an instance and MSW handlers', async () => {
    fresh()
    const msw = { info: { header: 'GET /msw' }, run: async () => ({ response: new Response('m') }) }
    await api.use([[http.get('/x', text('x'))], msw])
    expect(await at('/x')).toEqual(new TextEncoder().encode('m'))
    await api.use([ThingsApi, { a: text('A') }, http.get('/y', text('y'))] as never)
    expect([await at('/api/things/a'), await at('/api/things/b'), await at('/y')]).toEqual([
      'A',
      'b',
      'y',
    ])
    await api.use(new ThingsApi())
    expect(await at('/api/things/a')).toBe('a')
  })

  it('takes a handler after a class as a handler, not as its overrides', async () => {
    fresh()
    await api.use(ThingsApi, http.get('/api/things/a', text('handler')))
    expect(await at('/api/things/a')).toBe('handler')
    class OtherApi extends ApiHarness {
      a = 1
      override handlers() {
        return [http.get('/other', text('other'))] as never
      }
    }
    await api.use(ThingsApi, new OtherApi())
    expect([await at('/api/things/a'), await at('/other')]).toEqual(['a', 'other'])
    await expect(api.use(ThingsApi, null as never)).rejects.toThrow(/does not understand/)
  })

  it.each([[null], ['text'], [5], [{}], [() => 1]])('refuses %s', async item => {
    fresh()
    await expect(api.use(item as never)).rejects.toThrow(
      /^harnessed: api\.use\(\) was given something it does not understand: \[object \w+\]\. It takes/,
    )
  })

  it('puts defaults beneath what is there, in their order', async () => {
    fresh()
    await api.use(http.get('/a', text('test')))
    await api.useDefaults(http.get('/a', text('1')), http.get('/b', text('1')))
    await api.useDefaults(http.get('/b', text('0')), http.get('/c', text('c')))
    expect([await at('/a'), await at('/b'), await at('/c')]).toEqual(['test', '1', 'c'])
    await api.useDefaults(http.get('/d', text('first')), http.get('/d', text('last')))
    expect(await at('/d')).toBe('last')
  })
})

describe('configure()', () => {
  const doc = { openapi: '3.1.0', paths: {} }
  const mine = (name: string): ExchangeValidator => ({
    name,
    validateRequest: () => [name],
  })
  const problems = async () => {
    await api.get('/api/x').reply(text('x'))
    await send({ url: 'http://x/api/x' })
    const error = vi.mocked(console.error)
    return error.mock.calls.splice(0).map(([message]) => String(message))
  }
  const missing = 'harnessed: no operation in the OpenAPI document matches GET /api/x'

  it('checks the OpenAPI document before the other validators', async () => {
    fresh({ openapi: doc, validators: [mine('a')] })
    expect(await problems()).toEqual([missing, 'harnessed: a', missing])
    api.configure({ validators: [mine('b')] })
    expect(await problems()).toEqual([missing, 'harnessed: b', missing])
    api.configure({ openapi: { document: doc, options: { strict: false } } })
    expect(await problems()).toEqual(['harnessed: b'])
    api.configure({ latency: 0 })
    expect(await problems()).toEqual(['harnessed: b'])
  })

  it('reads the scope again when the base URL changes', async () => {
    fresh({ scope: ['/api/**'], onUnhandled: 'error' })
    api.configure({ baseUrl: 'http://y/v1' })
    expect((await send({ url: 'http://x/api/a' })).kind).toBe('passthrough')
    expect((await send({ url: 'http://y/v1/api/a' })).kind).toBe('error')
  })
})

describe('reset() while a handler runs', () => {
  it('leaves the request to the unhandled policy when the handler declines', async () => {
    fresh({ onUnhandled: 'bypass' })
    await api.get('/a').reply(text('beneath'))
    await api.get('/a').reply(async () => {
      await new Promise(resolve => setTimeout(resolve, 5))
      return undefined
    })
    const pending = send({ url: 'http://x/a' })
    await new Promise(resolve => setTimeout(resolve, 1))
    api.reset()
    expect(await pending).toEqual({ kind: 'passthrough' })
  })
})

describe('delays', () => {
  it('adds the latency, the delay of the handler and the delay of the reply', async () => {
    fresh({ latency: 20 })
    await api
      .get('/a')
      .delay(20)
      .reply(delayed(text('a'), 20))
    const started = Date.now()
    expect(await bodyOf({ url: 'http://x/a' })).toBe('a')
    expect(Date.now() - started).toBeGreaterThanOrEqual(55)
  })
})

describe('the log', () => {
  const at = expect.any(Number)
  const call = { method: 'POST', headers: { 'x-id': '7' }, query: { b: '2' }, at }
  const raw = { method: 'post', headers: { 'X-Id': '7' }, body: 'hi' }

  it('keeps who answered, and with what', async () => {
    fresh()
    await api.post('/a/:id').reply(text('x', { status: 201 }))
    await api.post('/down').reply(networkError())
    await api.post('/real').reply(passthrough())
    for (const path of ['/a/1', '/down', '/real', '/none'])
      await send({ ...raw, url: `http://x${path}?b=1&b=2` })
    api.offline()
    await send({ ...raw, url: 'http://x/a/1?b=2' })
    await send({ ...raw, url: 'http://x/image?b=2', kind: 'other' })
    expect(api.calls()).toEqual([
      {
        ...call,
        url: 'http://x/a/1?b=1&b=2',
        body: 'hi',
        params: { id: '1' },
        handler: 'POST /a/:id',
        status: 201,
      },
      {
        ...call,
        url: 'http://x/down?b=1&b=2',
        body: 'hi',
        params: {},
        handler: 'POST /down',
        status: undefined,
      },
      {
        ...call,
        url: 'http://x/real?b=1&b=2',
        body: 'hi',
        params: {},
        handler: 'POST /real',
        status: 0,
      },
      {
        ...call,
        url: 'http://x/none?b=1&b=2',
        body: 'hi',
        params: {},
        handler: undefined,
        status: undefined,
      },
      {
        ...call,
        url: 'http://x/a/1?b=2',
        body: undefined,
        params: {},
        handler: undefined,
        status: undefined,
      },
    ])
  })

  it('answers with 500 for a file that is not there', async () => {
    fresh()
    await api.get('/f').reply(file('/no/such/file.txt'))
    const reply = replyOf(await send({ url: 'http://x/f' }))
    expect([reply.status, reply.body]).toEqual([500, null])
    expect(api.lastCall()?.status).toBe(500)
    expect(() => api.verify()).toThrow(/^harnessed: ENOENT/)
  })

  it('answers with the message of a handler that throws', async () => {
    fresh()
    await api.get('/a').reply(() => {
      throw new Error('kaput')
    })
    expect(replyOf(await send({ url: 'http://x/a' }))).toMatchObject({
      status: 500,
      body: 'kaput',
      headers: { 'content-type': 'text/plain' },
    })
  })
})

describe('partialMatch', () => {
  it.each([
    [{ a: 1, b: 2 }, { a: 1 }, true],
    [{ a: 1 }, { a: 1, b: 2 }, false],
    [{ a: { b: [1, 2] } }, { a: { b: [1, 2] } }, true],
    [[1, 2, 3], [1, 2], false],
    [[{ a: 1, b: 2 }], [{ a: 1 }], true],
    [{ 0: 1 }, [1], false],
    ['abc', /b/, true],
    [5, /5/, false],
    [NaN, NaN, true],
    [null, {}, false],
    ['a', { length: 1 }, false],
    [{ a: null }, { a: null }, true],
    [1, '1', false],
  ])('%j holds %j: %s', (value, subset, holds) => {
    expect(partialMatch(value, subset)).toBe(holds)
  })
})

describe('toHaveBeenRequestedWith', () => {
  const calls = [
    { method: 'GET', url: 'http://x/', body: { a: 1 }, query: { q: 'x' }, headers: { m: 'f' } },
  ] as unknown as RecordedCall[]
  it.each<[RequestExpectation, boolean]>([
    [{}, true],
    [{ body: { a: 1 } }, true],
    [{ body: { a: 2 } }, false],
    [{ query: { q: 'x' }, headers: { M: /F/i } }, true],
    [{ query: { q: 'y' } }, false],
    [{ query: { z: /.*/ } }, false],
    [{ headers: { m: 'x' } }, false],
    [{ headers: { z: /.*/ } }, false],
  ])('%j: %s', async (expected, pass) => {
    expect((await mockMatchers.toHaveBeenRequestedWith(calls, expected)).pass).toBe(pass)
  })
})
