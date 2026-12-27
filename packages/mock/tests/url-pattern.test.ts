import { describe, expect, it } from 'vitest'
import { compilePattern } from '../src'

const match = (pattern: string | RegExp, url: string, base?: string) =>
  compilePattern(pattern, base).match(new URL(url))

describe('compilePattern', () => {
  it('matches a relative path on any origin, with params', () => {
    expect(match('/users/:id', 'http://localhost/users/7')).toEqual({ id: '7' })
    expect(match('/users/:id', 'https://api.example.com/users/ada%20b')).toEqual({ id: 'ada b' })
    expect(match('/users/:id', 'http://localhost/users/7/posts')).toBeNull()
  })

  it('ignores the query string and a trailing slash', () => {
    expect(match('/users', 'http://localhost/users/?page=2')).toEqual({})
  })

  it('takes OpenAPI-style {params}', () => {
    expect(match('/users/{id}/posts/{post}', 'http://x/users/1/posts/2')).toEqual({
      id: '1',
      post: '2',
    })
  })

  it('pins the origin of an absolute pattern', () => {
    expect(match('https://api.example.com/users', 'https://api.example.com/users')).toEqual({})
    expect(match('https://api.example.com/users', 'https://other.example.com/users')).toBeNull()
    expect(match('https://*.example.com/users', 'https://eu.example.com/users')).toEqual({})
  })

  it('globs: * within a segment, ** across them', () => {
    expect(match('/api/*/items', 'http://x/api/v1/items')).toEqual({})
    expect(match('/api/*/items', 'http://x/api/v1/v2/items')).toBeNull()
    expect(match('/api/**', 'http://x/api/v1/v2/items')).toEqual({})
    expect(match('/api/**', 'http://x/api')).toEqual({})
    expect(match('**/graphql', 'http://x/v2/graphql')).toEqual({})
    expect(match('/api/**', 'http://x/apix')).toBeNull()
  })

  it('tests a RegExp against the whole URL, named groups as params', () => {
    expect(match(/\/users\/(?<id>\d+)$/, 'http://x/users/12')).toEqual({ id: '12' })
    expect(match(/\/users\/\d+$/, 'http://x/users/ab')).toBeNull()
  })

  it('resolves relative patterns against a baseUrl', () => {
    expect(
      match('/users', 'https://api.example.com/v2/users', 'https://api.example.com/v2'),
    ).toEqual({})
    expect(match('/users', 'http://localhost/v2/users', 'https://api.example.com/v2')).toBeNull()
  })

  it('reads each kind of segment, and any other character as itself', () => {
    expect(match('/a/:id.json', 'http://x/a/7.json')).toEqual({ id: '7' })
    expect(match('/a/:x_1-:y', 'http://x/a/1-2')).toEqual({ x_1: '1', y: '2' })
    expect(match('/a.b', 'http://x/aXb')).toBeNull()
    expect(match('/a/:1', 'http://x/a/:1')).toEqual({})
    expect(match('/a/{1}', 'http://x/a/%7B1%7D')).toBeNull()
    expect(match('/(a)', 'http://x/(a)')).toEqual({})
    expect(match('/a/**/z', 'http://x/a/b/c/z')).toEqual({})
    expect(match('/a**', 'http://x/abc/d')).toEqual({})
    expect(match('/a/***', 'http://x/a/b/c')).toEqual({})
    expect(match('/', 'http://x')).toEqual({})
    expect(match('/users/', 'http://x/users')).toEqual({})
    expect(match('users', 'http://x/users')).toEqual({})
    expect(match('*', 'http://x/users')).toBeNull()
  })

  it('drops the query and the hash of a pattern, and keeps it as written for messages', () => {
    expect(match('/a?b=1', 'http://x/a?b=2')).toEqual({})
    expect(match('/a#b', 'http://x/a')).toEqual({})
    expect(compilePattern('/a?b=1').source).toBe('/a?b=1')
    expect(compilePattern(/a/g).source).toBe('/a/g')
    expect(compilePattern('users', 'https://api.test/v2/').source).toBe('https://api.test/v2/users')
  })

  it('pins an origin with or without a path, and globs in its host', () => {
    expect(match('https://a.test', 'https://a.test/')).toEqual({})
    expect(match('https://a.test', 'https://a.test/b')).toBeNull()
    expect(match('HTTPS://A.test/b', 'https://a.test/b')).toEqual({})
    expect(match('https://*.a.test/b', 'https://x.y.a.test/b')).toBeNull()
    expect(match('https://**.a.test/b', 'https://x.y.a.test/b')).toEqual({})
    expect(match('https://a.test/b', 'https://aXtest/b')).toBeNull()
    expect(match('https://a.test/b', 'https://b.test/b', 'https://b.test')).toBeNull()
  })

  it('resolves each relative form against a baseUrl', () => {
    const base = 'https://api.test/v2/'
    expect(match('users', 'https://api.test/v2/users', base)).toEqual({})
    expect(match('**/graphql', 'https://api.test/v2/x/graphql', base)).toEqual({})
    expect(match('/users', 'https://api.test/users', base)).toBeNull()
  })

  it('finds a match again with a global pattern, and gives no groups as no params', () => {
    const pattern = compilePattern(/users/g)
    const url = new URL('http://x/users')
    expect([pattern.match(url), pattern.match(url)]).toEqual([{}, {}])
  })
})
