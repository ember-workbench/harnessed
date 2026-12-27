/** The text of a value that has no JSON form, or undefined for any other value. */
function showPlain(value: unknown): string | undefined {
  if (value === undefined) return 'undefined'
  if (typeof value === 'bigint') return `${value}n`
  if (typeof value === 'symbol') return String(value)
  return undefined
}

/** The text of an object that JSON does not print well, or undefined for any other value. */
function showInstance(value: unknown): string | undefined {
  if (value instanceof RegExp) return String(value)
  if (value instanceof Date)
    return Number.isNaN(value.getTime()) ? String(value) : value.toISOString()
  if (value instanceof Error) return `${value.name}: ${value.message}`
  return undefined
}

/** A value as a failure message prints it: strings quoted, structures as JSON. */
export function show(value: unknown): string {
  // A function is answered with its `name` as it is, also when that is not a string.
  if (typeof value === 'function') return value.name === '' ? 'a function' : value.name
  const special = showPlain(value) ?? showInstance(value)
  if (special !== undefined) return special
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    // Circular structures cannot be stringified.
    return String(value)
  }
}

function mapsEqual(a: Map<unknown, unknown>, b: Map<unknown, unknown>): boolean {
  return (
    a.size === b.size && [...a].every(([key, value]) => b.has(key) && deepEqual(value, b.get(key)))
  )
}

function setsEqual(a: Set<unknown>, b: Set<unknown>): boolean {
  if (a.size !== b.size) return false
  const unpaired = [...b]
  return [...a].every(item => {
    const index = unpaired.findIndex(other => deepEqual(item, other))
    if (index === -1) return false
    unpaired.splice(index, 1)
    return true
  })
}

function keysEqual(a: object, b: object): boolean {
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  return keys.every(
    key => Object.prototype.hasOwnProperty.call(b, key) && deepEqual(left[key], right[key]),
  )
}

/** Types whose own keys say nothing about their content: their text does. */
const TEXTUAL = [RegExp, Error, URL, URLSearchParams]

/** Compare two objects of the same prototype by content. */
function objectsEqual(a: object, b: object): boolean {
  if (a instanceof Date) return Object.is(a.getTime(), (b as Date).getTime())
  if (a instanceof Map) return mapsEqual(a, b as Map<unknown, unknown>)
  if (a instanceof Set) return setsEqual(a, b as Set<unknown>)
  if (TEXTUAL.some(type => a instanceof type) && String(a) !== String(b)) return false
  return keysEqual(a, b)
}

/** Structural equality: arrays, plain objects, Map, Set, Date, RegExp, Error and URL by content. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false
  return objectsEqual(a, b)
}

/** `length` of a string or array, `size` of a Map or Set, otherwise undefined. */
export function sizeOf(value: unknown): number | undefined {
  if (typeof value === 'string' || Array.isArray(value)) return value.length
  if (value instanceof Map || value instanceof Set) return value.size
  return undefined
}
