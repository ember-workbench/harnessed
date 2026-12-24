import { describe, expect, it, vi } from 'vitest'
import { bytes, chunked, json, networkError, noContent, status, text } from '../src'
import { answer, readRequest, toResponse } from '../src/fetch-glue'

describe('toResponse', () => {
  it('carries the status, the headers and the body', async () => {
    const response = toResponse(
      json({ a: 1 }, { status: 201, statusText: 'Made', headers: { 'X-Id': '7' } }),
    )
    expect([response.status, response.statusText]).toEqual([201, 'Made'])
    expect(response.headers.get('x-id')).toBe('7')
    expect(await response.json()).toEqual({ a: 1 })
    expect(toResponse(text('a')).statusText).toBe('')
    const data = toResponse(bytes(new Uint8Array([1, 2])))
    expect(new Uint8Array(await data.arrayBuffer())).toEqual(new Uint8Array([1, 2]))
  })

  it('sends each cookie as its own header', () => {
    const response = toResponse(text('', { cookies: { a: '1', b: '2' } }))
    expect(response.headers.getSetCookie()).toEqual(['a=1', 'b=2'])
  })

  it('has no body for a null body, or a status that forbids one', () => {
    expect(toResponse(status(200)).body).toBeNull()
    expect(toResponse(noContent()).body).toBeNull()
    for (const code of [204, 205, 304]) {
      expect(toResponse({ ...text('x'), status: code }).body, String(code)).toBeNull()
      expect(toResponse({ ...chunked(['x']), status: code }).body, String(code)).toBeNull()
    }
  })

  it('streams the chunks with their delays, or sends the whole body', async () => {
    const reply = chunked(['a', new Uint8Array([98])], { interval: 20 })
    const reader = toResponse(reply).body!.getReader()
    const started = Date.now()
    const pieces: string[] = []
    for (let piece = await reader.read(); !piece.done; piece = await reader.read())
      pieces.push(new TextDecoder().decode(piece.value))
    expect(pieces).toEqual(['a', 'b'])
    expect(Date.now() - started).toBeGreaterThanOrEqual(15)
    const whole = Date.now()
    expect(await toResponse(reply, false).text()).toBe('ab')
    expect(Date.now() - whole).toBeLessThan(15)
    expect(await toResponse(chunked([])).text()).toBe('')
  })
})

describe('readRequest and answer', () => {
  it('reads a request, with a null body when it has none', async () => {
    const url = 'http://x/a'
    const post = new Request(url, { method: 'POST', body: 'hi', headers: { 'X-Id': '7' } })
    expect(await readRequest(post, 'fetch')).toMatchObject({
      ...{ method: 'POST', url, kind: 'fetch', headers: { 'x-id': '7' } },
      body: new TextEncoder().encode('hi'),
    })
    expect(await readRequest(new Request(url, { method: 'POST' }), 'xhr')).toMatchObject({
      body: null,
    })
    expect(await readRequest(new Request(url), 'fetch')).toMatchObject({ body: null })
  })

  it('answers with a response, an error, or nothing', () => {
    const controller = { respondWith: vi.fn(), errorWith: vi.fn() }
    answer(controller, { kind: 'passthrough' })
    expect(controller.respondWith).not.toHaveBeenCalled()
    answer(controller, { kind: 'error', fault: networkError().fault as 'network-error' })
    expect((controller.respondWith.mock.lastCall![0] as Response).type).toBe('error')
    answer(controller, { kind: 'error', fault: 'abort' })
    expect(controller.errorWith.mock.lastCall![0]).toMatchObject({ name: 'AbortError' })
    answer(controller, { kind: 'reply', reply: text('x', { status: 418 }) })
    expect((controller.respondWith.mock.lastCall![0] as Response).status).toBe(418)
  })
})
