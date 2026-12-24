import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { harHandlers, json, mock, mockMatchers, openApi, text } from '../src'
import type { ApiMock, ExchangeValidator, Har, MockOptions } from '../src'
import { graphqlSchema } from '../src/graphql-schema'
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
