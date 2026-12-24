/** Characters that user-event's `keyboard()` reads as syntax, so a literal one is doubled. */
const SYNTAX = new Set(['{', '['])

/**
 * A Playwright key or chord (`Enter`, `Control+k`, `Shift+ArrowRight`) in user-event's
 * `keyboard()` syntax. The modifiers of a chord are held down around its last key.
 *
 * @param key - The key or chord, as Playwright names it.
 * @param platform - `navigator.platform`, for `ControlOrMeta`: Meta on macOS, Control elsewhere.
 */
export function userEventKeys(key: string, platform: string): string {
  // `+` alone, or a trailing `++`, is the plus key itself rather than a separator.
  const keys = (key.length > 1 ? key.split(/\+(?!$)/) : [key]).map(part =>
    part === 'ControlOrMeta' ? (/Mac/.test(platform) ? 'Meta' : 'Control') : part,
  )
  const last = keys.pop() as string
  const typed = last.length === 1 ? (SYNTAX.has(last) ? last + last : last) : `{${last}}`
  const down = keys.map(modifier => `{${modifier}>}`).join('')
  const up = [...keys]
    .reverse()
    .map(modifier => `{/${modifier}}`)
    .join('')
  return down + typed + up
}
