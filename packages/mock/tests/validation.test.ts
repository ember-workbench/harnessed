import { buildSchema } from 'graphql'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { harHandlers, json, mock, networkError, openApi, passthrough, text, toHar } from '../src'
import type { ApiMock, OpenApiDocument } from '../src'
import { graphqlSchema } from '../src/graphql-schema'
import { toMockRequest } from '../src/request'
import { jsonOf, replyOf, send, testEnv } from './helpers'

const doc: OpenApiDocument = {
  openapi: '3.1.0',
  servers: [{ url: 'https://api.example.com/v1' }],
  paths: {
    '/users/{id}': {
      get: {
        responses: {
          200: {
            content: { 'application/json': { schema: { $ref: '#/components/schemas/User' } } },
          },
          404: { description: 'missing' },
        },
      },
    },
    '/users': {
      post: {
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name'],
                properties: { name: { type: 'string', minLength: 1 } },
              },
            },
          },
        },
        responses: {
          201: {
            content: { 'application/json': { schema: { $ref: '#/components/schemas/User' } } },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      User: {
        type: 'object',
        required: ['id', 'name'],
        additionalProperties: false,
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          age: { type: ['integer', 'null'] },
        },
      },
    },
  },
}

const UUID = '6f1c1f9e-3f4a-4b7e-9d43-2a0b7f3f1e11'
let api: ApiMock
afterEach(() => {
  vi.restoreAllMocks()
  return api.dispose().catch(() => {})
})

describe('OpenAPI validation', () => {
  it('accepts a reply that matches the document', async () => {
    api = mock(testEnv(), { openapi: doc })
    await api.get('/v1/users/:id').reply(json({ id: UUID, name: 'Ada', age: null }))
    await send({ url: 'https://api.example.com/v1/users/1' })
    expect(() => api.verify()).not.toThrow()
  })

  it('reports drift: bad types, extra fields, undocumented status, unknown path, invalid request', async () => {
    api = mock(testEnv(), { openapi: doc })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await api
      .get('/v1/users/:id')
      .reply(({ params }) =>
        params.id === '1' ? json({ id: 'nope', name: 1, extra: true }) : json({}, { status: 418 }),
      )
    await api.post('/v1/users').reply(json({ id: UUID, name: 'x' }, { status: 201 }))
    await api.get('/v1/teams').reply(json([]))
    await send({ url: 'https://api.example.com/v1/users/1' })
    await send({ url: 'https://api.example.com/v1/users/2' })
    await send({
      method: 'POST',
      url: 'https://api.example.com/v1/users',
      headers: { 'content-type': 'application/json' },
      body: '{"name":""}',
    })
    await send({ url: 'https://api.example.com/v1/teams' })
    let message = ''
    try {
      api.verify()
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toMatch(/at \/id: is not a valid uuid/)
    expect(message).toMatch(/at \/name: expected string, got integer/)
    expect(message).toMatch(/unexpected property "extra"/)
    expect(message).toMatch(/status 418 is not documented/)
    expect(message).toMatch(/request body at \/name: shorter than 1/)
    expect(message).toMatch(/no operation in the OpenAPI document matches GET \/v1\/teams/)
  })

  it('openApi() is usable directly with options', async () => {
    api = mock(testEnv(), { validators: [openApi(doc, { strict: false, validate: 'responses' })] })
    await api.get('/v1/teams').reply(json([]))
    await send({ url: 'https://api.example.com/v1/teams' })
    expect(() => api.verify()).not.toThrow()
  })
})

describe('openApi(), one rule at a time', () => {
  const schema = { type: 'integer' }
  const content = { 'application/json': { schema } }
  const document: OpenApiDocument = {
    openapi: '3.0.0',
    servers: [{ url: '/v1/' }],
    paths: {
      '/a/{id}': {
        parameters: [{ name: 'page', in: 'query', required: true }],
        get: {
          parameters: [
            { $ref: '#/components/parameters/sort' },
            { name: 'opt', in: 'query' },
            { name: 'id', in: 'path', required: true },
          ],
          responses: { 200: { content }, '4XX': { content: { 'text/plain': {} } } },
        },
      },
      '/a/me': { get: { responses: { default: { content: { '*/*': { schema } } } } } },
      '/b': {
        post: { requestBody: { $ref: '#/components/requestBodies/b' } },
        put: { requestBody: { content: { 'text/plain': {} } }, responses: { 200: {} } },
      },
    },
    components: {
      parameters: { sort: { name: 'sort', in: 'query', required: true } },
      requestBodies: { b: { required: true, content } },
    },
  }
  const request = (method: string, url: string, body: string | null = null) =>
    toMockRequest(
      {
        method,
        url: `http://any${url}`,
        headers: { 'content-type': 'application/json' },
        body,
      },
      {},
      undefined,
    )
  const both = openApi(document)

  it('checks the query parameters of the path and of the operation', () => {
    const get = (url: string) => both.validateRequest!(request('GET', url))
    expect(get('/v1/a/1')).toEqual([
      'GET /a/{id}: required query parameter "page" is missing',
      'GET /a/{id}: required query parameter "sort" is missing',
    ])
    expect(get('/v1/a/1?page=1&sort=')).toEqual([])
    expect(get('/v1/a/me')).toEqual([])
    expect(get('/a/1')).toEqual(['no operation in the OpenAPI document matches GET /a/1'])
  })

  it('checks the request body', () => {
    const send = (method: string, body: string | null) =>
      both.validateRequest!(request(method, '/v1/b', body))
    expect(send('POST', null)).toEqual(['POST /b: request body is required'])
    expect(send('POST', '')).toEqual(['POST /b: request body is required'])
    expect(send('POST', '"x"')).toEqual(['POST /b request body at /: expected integer, got string'])
    expect(send('POST', '1')).toEqual([])
    expect(send('PUT', null)).toEqual([])
    expect(send('PUT', '"x"')).toEqual([])
  })

  it('checks the reply by its status, a range or the default', () => {
    const reply = (url: string, ...args: Parameters<typeof json>) =>
      both.validateReply!(request('GET', url), json(...args))
    expect(reply('/v1/a/1', 'x')).toEqual([
      'GET /a/{id} 200 response at /: expected integer, got string',
    ])
    expect(reply('/v1/a/1', 1)).toEqual([])
    expect(reply('/v1/a/1', 'x', { status: 404 })).toEqual([])
    expect(reply('/v1/a/1', 'x', { status: 500 })).toEqual([
      'GET /a/{id}: status 500 is not documented',
    ])
    expect(reply('/v1/a/me', 'x', { status: 500 })).toEqual([
      'GET /a/me 500 response at /: expected integer, got string',
    ])
    expect(reply('/v1/none', 1)).toEqual([
      'no operation in the OpenAPI document matches GET /v1/none',
    ])
    const get = request('GET', '/v1/a/1')
    expect(both.validateReply!(get, text('x'))).toEqual([])
    expect(both.validateReply!(get, { ...json(1), body: '{' })).toEqual([
      'GET /a/{id} 200: body is not valid JSON',
    ])
    expect(both.validateReply!(get, { ...json(1), body: null })).toEqual([
      'GET /a/{id} 200 response at /: expected integer, got null',
    ])
    expect(both.validateReply!(get, networkError())).toEqual([])
    expect(both.validateReply!(get, passthrough())).toEqual([])
    expect(both.validateReply!(request('POST', '/v1/b', '1'), json(1))).toEqual([
      'POST /b: status 200 is not documented',
    ])
  })

  it('checks one side, and lets an unknown path through when it is not strict', () => {
    const unknown = request('GET', '/none')
    const requests = openApi(document, { validate: 'requests' })
    const replies = openApi(document, { validate: 'responses', strict: false })
    expect(requests.validateReply!(unknown, json(1))).toEqual([])
    expect(requests.validateRequest!(unknown)).toHaveLength(1)
    expect(replies.validateRequest!(request('GET', '/v1/a/1'))).toEqual([])
    expect(replies.validateReply!(unknown, json(1))).toEqual([])
  })
})

describe('GraphQL schema validation', () => {
  it('reads each result, and names the operation or says "operation"', async () => {
    const validator = graphqlSchema(buildSchema('type Query { a: Int!, b: Int }'))
    const check = (query: string, body: string | null, operationName?: string) =>
      validator.validateReply!(
        toMockRequest(
          {
            method: 'POST',
            url: 'http://x/graphql',
            headers: {},
            body: JSON.stringify({ query, operationName }),
          },
          {},
          undefined,
        ),
        { ...json(null), body },
      )
    expect(await check('{ a }', 'not json')).toEqual([
      'GraphQL operation: the mocked result is not JSON',
    ])
    expect(await check('query A { a }', 'not json')).toEqual([
      'GraphQL A: the mocked result is not JSON',
    ])
    expect(await check('{ a ', '{"data":{}}')).toEqual([])
    expect(await check('{ a }', null)).toEqual([])
    expect(await check('{ a }', '{"errors":[]}')).toEqual([])
    expect(await check('{ a }', '{"data":null}')).toEqual([])
    expect(await check('{ a }', '{"data":{}}')).toEqual([
      'GraphQL operation result at a: Cannot return null for non-nullable field Query.a.',
    ])
    expect(await check('query A { a } query B { b }', '{"data":{"b":1}}', 'B')).toEqual([])
    expect(await check('query A { b } query B { b }', '{"data":{"b":1}}', 'C')).toEqual([
      'GraphQL C result: Unknown operation named "C".',
    ])
    const plain = toMockRequest({ method: 'GET', url: 'http://x/', headers: {}, body: null }, {}, 0)
    expect(validator.validateRequest!(plain)).toEqual([])
    expect(await validator.validateReply!(plain, json(1))).toEqual([])
    expect(
      validator.validateRequest!({
        ...plain,
        graphql: {
          query: '{ a ',
          operationName: undefined,
          operationType: 'query',
          variables: {},
        },
      }),
    ).toEqual([expect.stringMatching(/^GraphQL syntax error: Syntax Error/)])
  })

  const sdl = `type Query { user(id: ID!): User }  type User { id: ID!, age: Int, name: String! }`
  const post = (query: string, variables = {}) =>
    send({
      method: 'POST',
      url: 'http://x/graphql',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query, variables }),
    })

  it('passes a valid result, including aliases', async () => {
    api = mock(testEnv(), { validators: [graphqlSchema(sdl)] })
    await api.graphql.query('GetUser', json({ data: { me: { id: '1', name: 'Ada', age: 3 } } }))
    await post('query GetUser { me: user(id: "1") { id name age } }')
    expect(() => api.verify()).not.toThrow()
  })

  it('fails a result whose types or nullability are wrong, and an invalid operation', async () => {
    api = mock(testEnv(), { validators: [graphqlSchema(sdl)] })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await api.graphql.query('GetUser', ({ graphql }) =>
      json({
        data: {
          user:
            graphql!.variables['id'] === '1'
              ? { id: '1', name: 'Ada', age: 'old' }
              : { id: '2', name: null },
        },
      }),
    )
    await post('query GetUser($id: ID!) { user(id: $id) { id name age } }', { id: '1' })
    await post('query GetUser($id: ID!) { user(id: $id) { id name } }', { id: '2' })
    await post('query GetUser { user(id: "1") { nope } }')
    expect(() => api.verify()).toThrow(
      /at user.age: Int cannot represent[\s\S]*Cannot return null for non-nullable field User.name[\s\S]*Cannot query field "nope"/,
    )
  })
})

describe('HAR', () => {
  it('round-trips exchanges and replays them in recorded order', async () => {
    const har = toHar([
      {
        request: { method: 'GET', url: 'https://x.test/api/n', headers: {}, body: null },
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json' },
        body: '1',
        startedAt: 0,
        durationMs: 1,
      },
      {
        request: { method: 'GET', url: 'https://x.test/api/n', headers: {}, body: null },
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json' },
        body: '2',
        startedAt: 1,
        durationMs: 1,
      },
      {
        request: { method: 'GET', url: 'https://x.test/logo.png', headers: {}, body: null },
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'image/png' },
        body: new Uint8Array([137, 80]),
        startedAt: 2,
        durationMs: 1,
      },
    ])
    expect(har.log.entries[2]!.response.content.encoding).toBe('base64')
    api = mock(testEnv())
    await api.fromHar(har)
    expect(jsonOf(await send({ url: 'https://x.test/api/n' }))).toBe(1)
    expect(jsonOf(await send({ url: 'https://x.test/api/n' }))).toBe(2)
    expect(jsonOf(await send({ url: 'https://x.test/api/n' }))).toBe(2)
    expect(replyOf(await send({ url: 'https://x.test/logo.png' })).body).toEqual(
      new Uint8Array([137, 80]),
    )
    expect(harHandlers(har, { filter: url => url.includes('/api/') })).toHaveLength(2)
  })

  it('records observed exchanges through the dispatcher', async () => {
    api = mock(testEnv())
    const recording = await api.recordHar()
    const { currentDispatcher } = await import('./helpers')
    currentDispatcher().observe({
      request: { method: 'GET', url: 'https://x.test/a', headers: {}, body: null },
      status: 204,
      statusText: '',
      headers: {},
      body: null,
      startedAt: 0,
      durationMs: 0,
    })
    const har = await recording.stop()
    expect(har.log.entries.map(entry => entry.request.url)).toEqual(['https://x.test/a'])
  })
})

describe('HAR anyOrigin', () => {
  it('replays a recording made on another host', async () => {
    const har = toHar([
      {
        request: { method: 'GET', url: 'https://staging.test/api/n?x=1', headers: {}, body: null },
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json' },
        body: '7',
        startedAt: 0,
        durationMs: 1,
      },
    ])
    api = mock(testEnv())
    await api.fromHar(har, { anyOrigin: true })
    expect(jsonOf(await send({ url: 'http://localhost:5173/api/n?x=1' }))).toBe(7)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await send({ url: 'http://localhost:5173/api/n?x=2' })).kind).toBe('error')
    expect(() => api.verify()).toThrow(/no mock answered/)
  })
})
