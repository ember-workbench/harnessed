/**
 * Whether `actual` is the wanted text, or matches the wanted pattern. `search`
 * ignores `lastIndex`, so a pattern with the g flag answers the same each time.
 */
export function matchesText(actual: string, wanted: string | RegExp): boolean {
  return typeof wanted === 'string' ? actual === wanted : actual.search(wanted) !== -1
}
