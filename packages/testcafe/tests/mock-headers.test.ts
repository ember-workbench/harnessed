import { describe, expect, it } from 'vitest'
import { mockHeaders } from '../src/mock-headers'

const one = { 'content-type': 'text/plain', 'set-cookie': 'first=1; Path=/' }
const two = { 'content-type': 'text/plain', 'set-cookie': 'first=1\nsecond=2' }

describe('mockHeaders', () => {
  it('gives the proxy each cookie of a reply as its own header', () => {
    expect(mockHeaders(two, false)).toEqual({
      'content-type': 'text/plain',
      'set-cookie': ['first=1', 'second=2'],
    })
  })

  it('refuses several cookies under native automation, which leaves such a request open', () => {
    expect(() => mockHeaders(two, true)).toThrow(/sets 2 cookies.*only one in a reply/)
  })

  it.each([true, false])('leaves a reply with one cookie or none as it is (native: %s)', native => {
    expect(mockHeaders(one, native)).toEqual(one)
    expect(mockHeaders({}, native)).toEqual({})
  })
})
