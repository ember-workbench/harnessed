import type { PageApiOptions } from '@harnessed-ts/resolve/inject'
import { afterEach, describe, expect, it } from 'vitest'
import { browserPlatform, currentHref, pageCall, pickTarget } from '../src/page-functions'
import type { PageResult } from '../src/page-functions'

const NAME = '__harnessedTest'

// What the driver sends with every call. A `now` lookup answers at once, so the
// timeout is never waited on.
const OPTIONS: PageApiOptions = { testIdAttribute: 'data-testid', timeout: 0 }

/** A window holding a resolver whose `oneNow` fails as given, as the page would. */
function installResolver(oneNow: () => never): void {
  const page: Record<string, unknown> = { location: { href: 'http://test/' } }
  page.parent = page
  page[NAME] = { oneNow, visible: () => true }
  ;(globalThis as Record<string, unknown>).window = page
}

function ask(op: 'visible' | 'hidden'): PageResult {
  return pageCall({
    name: NAME,
    source: null,
    op,
    scope: [],
    selector: { by: 'testId', id: 'card' },
    options: OPTIONS,
    arg: null,
    lookup: 'now',
  }) as PageResult
}

afterEach(() => {
  delete (globalThis as Record<string, unknown>).window
})

describe('pageCall visible / hidden', () => {
  it('answers an index past the last match as absent', () => {
    installResolver(() => {
      throw new Error('harnessed: index 5 is out of range — 3 node(s) match testId(card).')
    })
    expect(ask('visible').value).toBe(false)
    expect(ask('hidden').value).toBe(true)
  })

  it('lets a selector the resolver refuses through, rather than answering it as absent', () => {
    const refused = () => {
      throw new TypeError('Role "button" cannot have "level" property.')
    }
    installResolver(refused)
    expect(() => ask('visible')).toThrow(/cannot have "level"/)
    expect(() => ask('hidden')).toThrow(/cannot have "level"/)
  })
})

describe('the functions that run in the page', () => {
  // TestCafe compiles an object spread to `_objectSpread`, a helper outside the function, so the
  // page throws "_objectSpread is not defined".
  it.each([pageCall, pickTarget, currentHref, browserPlatform])('%o has no object spread', fn => {
    expect(fn.toString()).not.toMatch(/[{,]\s*\.\.\./)
  })
})
