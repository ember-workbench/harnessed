import { configure, createQuery, frame, resetConfig, testId } from '@harnessed-ts/core'
import type { Query, Selector } from '@harnessed-ts/core'
import { dom } from '@harnessed-ts/dom'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'

/** What the dom driver answers from computed style, and its own edges: no other driver has them. */
function query(html: string, selector: Selector, scope: Selector[] = []): Query {
  document.body.innerHTML = html
  return createQuery(dom({ user: userEvent.setup() }), scope, selector)
}

afterEach(() => {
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
