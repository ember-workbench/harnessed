import { describe, expect, it } from 'vitest'
import { deepEqual, show, sizeOf } from '../src/format'

describe('show', () => {
  it('prints values that have no JSON form', () => {
    function named() {}
    expect(show(undefined)).toBe('undefined')
    expect(show(named)).toBe('named')
    expect(show(() => 1)).toBe('a function')
    expect(show(5n)).toBe('5n')
    expect(show(Symbol('s'))).toBe('Symbol(s)')
    expect(show(/a+/g)).toBe('/a+/g')
    expect(show(new Date(0))).toBe('1970-01-01T00:00:00.000Z')
    expect(show(new TypeError('bad'))).toBe('TypeError: bad')
  })

  it('prints other values as JSON, and a circular value as a string', () => {
    const circular: Record<string, unknown> = {}
    circular.self = circular
    expect(show('a')).toBe('"a"')
    expect(show({ a: [1, null] })).toBe('{"a":[1,null]}')
    expect(show(circular)).toBe('[object Object]')
  })
})

describe('show of a date that is not valid', () => {
  it('prints it and does not throw', () => {
    expect(show(new Date(NaN))).toBe('Invalid Date')
  })
})

describe('deepEqual', () => {
  it('compares primitives and rejects mixed kinds', () => {
    expect(deepEqual(1, 1)).toBe(true)
    expect(deepEqual(NaN, NaN)).toBe(true)
    expect(deepEqual(1, 2)).toBe(false)
    expect(deepEqual(null, {})).toBe(false)
    expect(deepEqual({}, null)).toBe(false)
    expect(deepEqual([], {})).toBe(false)
  })

  it('compares Date and RegExp by content', () => {
    expect(deepEqual(new Date(1), new Date(1))).toBe(true)
    expect(deepEqual(new Date(1), new Date(2))).toBe(false)
    expect(deepEqual(/a/g, /a/g)).toBe(true)
    expect(deepEqual(/a/g, /a/i)).toBe(false)
  })

  it('compares an error, a URL and its parameters by their text', () => {
    expect(deepEqual(new Error('a'), new Error('a'))).toBe(true)
    expect(deepEqual(new Error('a'), new Error('b'))).toBe(false)
    const coded = (code: string) => Object.assign(new Error('a'), { code })
    expect(deepEqual(coded('x'), coded('x'))).toBe(true)
    expect(deepEqual(coded('x'), coded('y'))).toBe(false)
    expect(deepEqual(new URL('http://a.test/'), new URL('http://a.test/'))).toBe(true)
    expect(deepEqual(new URL('http://a.test/'), new URL('http://b.test/'))).toBe(false)
    expect(deepEqual(new URLSearchParams('q=1'), new URLSearchParams('q=2'))).toBe(false)
  })

  it('takes two dates that are not valid as equal', () => {
    expect(deepEqual(new Date(NaN), new Date(NaN))).toBe(true)
    expect(deepEqual(new Date(NaN), new Date(0))).toBe(false)
  })

  it('pairs each member of a Set one time', () => {
    const twice = new Set([{ n: 1 }, { n: 1 }])
    expect(deepEqual(twice, new Set([{ n: 1 }, { n: 2 }]))).toBe(false)
    expect(deepEqual(twice, new Set([{ n: 1 }, { n: 1 }]))).toBe(true)
  })

  it('compares Map and Set by content', () => {
    expect(deepEqual(new Map([['a', { n: 1 }]]), new Map([['a', { n: 1 }]]))).toBe(true)
    expect(deepEqual(new Map([['a', 1]]), new Map([['a', 2]]))).toBe(false)
    expect(deepEqual(new Map([['a', 1]]), new Map([['b', 1]]))).toBe(false)
    expect(deepEqual(new Map([['a', 1]]), new Map())).toBe(false)
    expect(deepEqual(new Set([{ n: 1 }]), new Set([{ n: 1 }]))).toBe(true)
    expect(deepEqual(new Set([{ n: 1 }]), new Set([{ n: 2 }]))).toBe(false)
    expect(deepEqual(new Set([1]), new Set([1, 2]))).toBe(false)
  })

  it('compares arrays and plain objects by keys', () => {
    expect(deepEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true)
    expect(deepEqual({ a: 1 }, { a: 2 })).toBe(false)
    expect(deepEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false)
    expect(deepEqual({ a: undefined }, { b: undefined })).toBe(false)
    expect(deepEqual([1, 2], [1, 2, 3])).toBe(false)
  })
})

describe('sizeOf', () => {
  it('reads length or size, else undefined', () => {
    expect(sizeOf('abc')).toBe(3)
    expect(sizeOf([1])).toBe(1)
    expect(sizeOf(new Map([[1, 1]]))).toBe(1)
    expect(sizeOf(new Set([1, 2]))).toBe(2)
    expect(sizeOf({})).toBeUndefined()
  })
})

describe('show of a function whose name is not a string', () => {
  it('answers the name as it is, as before', () => {
    const noName = (): number => 1
    Object.defineProperty(noName, 'name', { value: undefined })
    expect(show(noName)).toBeUndefined()
    const nullName = (): number => 1
    Object.defineProperty(nullName, 'name', { value: null })
    expect(show(nullName)).toBeNull()
  })
})
