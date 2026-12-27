/**
 * Whether `actual` is the wanted text, or matches the wanted pattern. A search
 * ignores `lastIndex`, so a pattern with the g flag answers the same each time.
 * It is the pattern's own: `actual.search(1)` makes a pattern of the 1, and finds it in "10".
 */
export function matchesText(actual: string, wanted: string | RegExp): boolean {
  return typeof wanted === 'string' ? actual === wanted : wanted[Symbol.search](actual) !== -1
}

/** Whether each wanted field is there, and equal to its value or matched by it. */
export function matchesFields(
  actual: Record<string, string>,
  wanted: Record<string, string | RegExp>,
): boolean {
  return Object.entries(wanted).every(([key, value]) => {
    const found = actual[key]
    return found !== undefined && matchesText(found, value)
  })
}

/** `matchesFields` for headers, which a request keeps under lower-case names. */
export function matchesHeaders(
  actual: Record<string, string>,
  wanted: Record<string, string | RegExp>,
): boolean {
  return Object.entries(wanted).every(([key, value]) => {
    const found = actual[key.toLowerCase()]
    return found !== undefined && matchesText(found, value)
  })
}
