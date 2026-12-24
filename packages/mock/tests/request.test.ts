import { describe, expect, it } from 'vitest'
import { parseBody, parseGraphQL, toMockRequest } from '../src/request'

const bytes = (value: string) => new TextEncoder().encode(value)

describe('parseBody', () => {
  it.each([
    [null, 'application/json', null],
    ['', 'text/plain', null],
    [new Uint8Array(), undefined, null],
    ['{"a":1}', 'application/vnd.api+JSON', { a: 1 }],
    [bytes('[1]'), undefined, [1]],
    [' {"a":1}', undefined, { a: 1 }],
    ['{"a":1}', 'text/plain', '{"a":1}'],
    ['{bad', 'application/json', '{bad'],
    ['1', undefined, '1'],
    ['a=1&b=2&a=3&a=4', 'application/x-www-form-urlencoded', { a: ['1', '3', '4'], b: '2' }],
    ['plain', 'text/plain', 'plain'],
  ])('reads %j with the type %s', (raw, type, parsed) => {
    expect(parseBody(raw, type)).toEqual(parsed)
  })

  it('reads the fields of a multipart body', () => {
    const part = (head: string, value: string) =>
      `--B\r\nContent-Disposition: form-data${head}\r\n\r\n${value}\r\n`
    const body = `${part('; name="a"', '1')}${part('; name="f"; filename="x"', 'file\r\n')}${part('', 'no name')}${part('; name="a"', '2')}--B--\r\n`
    const parsed = { a: ['1', '2'], f: 'file\r\n' }
    expect(parseBody(body, 'multipart/form-data; boundary=B')).toEqual(parsed)
    expect(parseBody(body, 'Multipart/Form-Data; boundary="B"')).toEqual(parsed)
    expect(parseBody(body, 'multipart/form-data')).toEqual({})
  })
})

describe('parseGraphQL', () => {
  const from = (method: string, search: string, body: unknown = null) =>
    parseGraphQL(method, new URL(`http://x/graphql${search}`), body)

  it('reads a GET query string', () => {
    const search = `?${new URLSearchParams({
      query: 'query A { a } query B { b }',
      operationName: 'B',
      variables: '{"n":1}',
    })}`
    expect(from('GET', search)).toEqual({
      query: 'query A { a } query B { b }',
      operationName: 'B',
      operationType: 'query',
      variables: { n: 1 },
    })
    expect(from('GET', '?query={a}')).toEqual({
      query: '{a}',
      operationName: undefined,
      operationType: 'query',
      variables: {},
    })
    expect(from('POST', '?query={a}')).toBeUndefined()
    expect(from('GET', '?q=1', { query: '{a}' })).toMatchObject({ query: '{a}' })
  })

  it.each([
    ['mutation Save($a: Int) { save }', 'mutation', 'Save'],
    ['subscription { a }', 'subscription', undefined],
    ['fragment F on A { a }\nquery Q { a }', 'query', 'Q'],
    [' { a }', 'query', undefined],
    ['shoes', undefined, undefined],
  ])('reads the operation of %j', (query, operationType, operationName) => {
    const variables = { a: 1 }
    expect(from('POST', '', { query, variables })).toEqual({
      query,
      operationType,
      operationName,
      variables,
    })
  })

  it('takes the name of the header when operationName is empty', () => {
    expect(from('POST', '', { query: 'query Q { a }', operationName: '' })).toMatchObject({
      operationName: 'Q',
    })
    expect(from('POST', '', { query: 'query Q { a }', operationName: null })).toMatchObject({
      operationName: 'Q',
      variables: {},
    })
  })

  it.each([[null], ['text'], [{ a: 1 }], [{ query: 1 }], [[]]])(
    'is undefined for the body %j',
    body => {
      expect(from('POST', '', body)).toBeUndefined()
    },
  )
})

describe('toMockRequest', () => {
  it('reads the raw request one time, with lower-case headers', () => {
    const state = {}
    const raw = {
      method: 'post',
      url: 'http://x/a?b=1&b=2',
      headers: { 'Content-Type': 'application/json' },
      body: bytes('{"query":"{ a }"}'),
    }
    const request = toMockRequest(raw, { id: '1' }, state)
    expect(request).toMatchObject({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      params: { id: '1' },
      query: { b: '2' },
      body: { query: '{ a }' },
      graphql: { query: '{ a }' },
    })
    expect(request.state).toBe(state)
    expect(request.rawBody).toBe(raw.body)
    expect(request.text()).toBe('{"query":"{ a }"}')
    expect(request.json()).toEqual({ query: '{ a }' })
  })
})
