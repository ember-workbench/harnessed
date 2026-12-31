import { configure, createQuery, frame, resetConfig, testId } from '@harnessed-ts/core'
import type { Query, Selector } from '@harnessed-ts/core'
import { dom } from '@harnessed-ts/dom'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

/** What the dom driver answers from computed style, and its own edges: no other driver has them. */
function query(html: string, selector: Selector, scope: Selector[] = []): Query {
  document.body.innerHTML = html
  return createQuery(dom({ user: userEvent.setup() }), scope, selector)
}

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
  resetConfig()
})

const target = testId('target')
const P = '<p data-testid="target">text</p>'

describe('dom driver: isVisible', () => {
  it.each([
    ['nothing around it', P, true],
    ['display: none on it', '<p data-testid="target" style="display: none">x</p>', false],
    ['display: none above it', `<div style="display: none">${P}</div>`, false],
    ['visibility: hidden above it', `<div style="visibility: hidden">${P}</div>`, false],
    ['opacity: 0 above it', `<div style="opacity: 0">${P}</div>`, false],
    ['the hidden attribute above it', `<div hidden style="display: block">${P}</div>`, false],
    [
      'visibility: visible in a hidden parent',
      '<div style="visibility: hidden"><p data-testid="target" style="visibility: visible">x</p></div>',
      true,
    ],
  ])('with %s', async (_, html, visible) => {
    expect(await query(html, target).isVisible()).toBe(visible)
  })

  it.each([
    ['', true],
    ['display: none', false],
    ['visibility: hidden', false],
  ])('in an iframe with the style "%s"', async (style, visible) => {
    const inFrame = query(`<iframe data-testid="frame" style="${style}"></iframe>`, target, [
      frame(testId('frame')),
    ])
    const inner = document.querySelector('iframe')?.contentDocument
    inner!.body.innerHTML = '<p data-testid="target" style="visibility: visible">x</p>'
    expect(await inFrame.isVisible()).toBe(visible)
  })
})

describe('dom driver: isVisible, when the DOM gives a CSS keyword and not the inherited value', () => {
  const nested = (style: string, parent: string) =>
    `<div style="visibility: ${parent}"><div style="visibility: ${style}">` +
    `<p data-testid="target" style="visibility: ${style}">x</p></div></div>`

  // jsdom before 30 gives `inherit`, and jsdom 20 and happy-dom give `unset`.
  // The jsdom of this repo gives the inherited value, so the test puts the text back.
  it.each(['inherit', 'unset'])('asks the parent for "%s"', async keyword => {
    const real = window.getComputedStyle.bind(window)
    vi.spyOn(window, 'getComputedStyle').mockImplementation(element => {
      const style = real(element)
      if ((element as HTMLElement).style.visibility !== keyword) return style
      return { ...style, display: style.display, opacity: style.opacity, visibility: keyword }
    })
    expect(await query(nested(keyword, 'hidden'), target).isVisible()).toBe(false)
    expect(await query(nested(keyword, 'visible'), target).isVisible()).toBe(true)
  })

  it.each(['revert', 'revert-layer', 'collapse'])('asks the parent for "%s"', async keyword => {
    expect(await query(nested(keyword, 'hidden'), target).isVisible()).toBe(false)
    expect(await query(nested(keyword, 'visible'), target).isVisible()).toBe(true)
  })

  it('stops at the first element that is visible', async () => {
    const shown = `<div style="visibility: hidden">${nested('revert', 'visible')}</div>`
    expect(await query(shown, target).isVisible()).toBe(true)
    const initial = `<div style="visibility: hidden">${nested('revert', 'initial')}</div>`
    expect(await query(initial, target).isVisible()).toBe(true)
  })
})

describe('dom driver: a test id that is not a plain name', () => {
  it.each<[string, (bad: Query) => Promise<unknown>]>([
    ['isVisible', bad => bad.isVisible({ timeout: 100 })],
    ['count', bad => bad.count()],
    ['waitFor', bad => bad.waitFor('hidden', { timeout: 5000 })],
  ])('is refused at once by %s, as a target and in the scope', async (_, ask) => {
    configure({ testIdAttribute: 'data-test-*' })
    const started = Date.now()
    await expect(ask(query(P, testId('not a name')))).rejects.toThrow(/harnessed: /)
    await expect(ask(query(P, target, [testId('not a name')]))).rejects.toThrow(/harnessed: /)
    expect(Date.now() - started).toBeLessThan(1000)
  })
})

describe('dom driver: all()', () => {
  it('keeps the env, and finds the replacement of a node that left the page', async () => {
    const row = (name: string) => `<button data-testid="target">${name}</button>`
    document.body.innerHTML = `${row('a')}${row('b')}`
    let settled = 0
    const env = dom({
      user: userEvent.setup(),
      afterAction: async () => {
        settled += 1
      },
    })
    const second = (await createQuery(env, [], target).all())[1]!
    await second.click()
    expect(settled).toBe(1)
    expect(await second.text()).toBe('b')
    document.body.innerHTML = `${row('c')}${row('d')}`
    expect(await second.text()).toBe('d')
  })
})

describe('dom driver: hover, focus and blur', () => {
  it('moves the pointer and the focus, not only finds the target', async () => {
    const field = query('<input data-testid="target">', target)
    const input = document.querySelector('input')!
    const seen: string[] = []
    for (const type of ['mouseover', 'focus', 'blur']) {
      input.addEventListener(type, () => seen.push(type))
    }
    await field.hover()
    expect(seen).toEqual(['mouseover'])
    await field.focus()
    expect(document.activeElement).toBe(input)
    await field.blur()
    expect(document.activeElement).toBe(document.body)
    expect(seen).toEqual(['mouseover', 'focus', 'blur'])
  })
})
