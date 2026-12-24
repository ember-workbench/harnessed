import '@harnessed-ts/playwright/design'
import { createQuery, frame, role, testId } from '@harnessed-ts/core'
import type { Query } from '@harnessed-ts/core'
import { pw } from '@harnessed-ts/playwright'
import { compareDesign, machineState, resolveDesign } from '@harnessed-ts/playwright/design'
import type { DesignOptions, DesignResult } from '@harnessed-ts/playwright/design'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

/** The rules of matchDesign one at a time, on pages small enough to write in the test. */
const STYLE = `<style>
  body { margin: 0; font: 16px monospace }
  [data-region] { width: 100px; height: 20px; background: #ddd }
  .spin { animation: spin 1s linear infinite }
  @keyframes spin { to { opacity: 0.99 } }
</style>`

const design = (html: string): string => `data:text/html,${encodeURIComponent(STYLE + html)}`

async function show(page: Page, html: string): Promise<Query> {
  await page.setContent(`${STYLE}<main data-testid="host">${html}</main>`)
  return createQuery(pw(page), [], testId('host'))
}

/** Compares `screen` with `mock`, each the content of its root. */
async function compare(
  page: Page,
  screen: string,
  mock: string,
  options?: DesignOptions,
): Promise<DesignResult> {
  return compareDesign(await show(page, screen), design(`<main data-design-root>${mock}</main>`), {
    ...options,
  })
}

const region = (name: string, text = '', style = ''): string =>
  `<div data-region="${name}" style="${style}">${text}</div>`

test('an animation that never ends does not stop the comparison', async ({ page }) => {
  test.setTimeout(15_000)
  const paused = `<i style="animation: spin 1s paused">x</i>`
  const html = `<i class="spin">x</i>${paused}${region('a')}`
  expect((await compare(page, html, html)).pass).toBe(true)
})

test('a region name can hold a quote', async ({ page }) => {
  const html = `<div data-region='the "a" part'>x</div>`
  const result = await compare(page, html, html, { mask: ['the "b" part'] })
  expect(result.regions.map(r => [r.name, r.pass])).toEqual([['the "a" part', true]])
})

test('a machine name can hold a quote', async ({ page }) => {
  const host = await show(page, `<i data-machine='the "a"' data-state="on"></i>`)
  expect(await machineState(host, 'the "a"')).toBe('on')
})

test('a masked region that a query maps is left out of the text around it', async ({ page }) => {
  const part = (inner: string) => `<div data-region="line">Due <b ${inner}</b></div>`
  const host = await show(page, part('data-testid="date">1 May'))
  const date = createQuery(pw(page), [], testId('date'))
  const mock = design(`<main data-design-root>${part('data-region="date">2 Jun')}</main>`)
  const options = { mask: ['date'], threshold: 1 }
  const mapped = await compareDesign(host, mock, { ...options, regions: { date } })
  expect(mapped.regions.map(r => [r.name, r.problems])).toEqual([
    ['line', []],
    ['date', []],
  ])
  const missing = await compareDesign(host, mock, options)
  expect(missing.regions.map(r => [r.name, r.problems])).toEqual([
    ['line', ['text']],
    ['date', ['missing']],
  ])
})

test('a masked region in a frame does not break the text of a region outside it', async ({
  page,
}) => {
  const host = await show(page, `<div data-region="line">Due</div><iframe srcdoc="<i>x</i>">`)
  const inFrame = createQuery(pw(page), [frame(testId('frame'))], role('button'))
  await page.locator('iframe').evaluate((element: HTMLIFrameElement) => {
    element.dataset.testid = 'frame'
    element.srcdoc = '<button>1 May</button>'
  })
  await inFrame.waitFor('visible')
  const result = await compareDesign(
    host,
    design(`<main data-design-root>${region('line', 'Due')}</main>`),
    { mask: ['date'], regions: { date: inFrame }, threshold: 1 },
  )
  expect(result.regions.map(r => [r.name, r.problems])).toEqual([['line', []]])
})

test('a folder on a Windows drive is a path, not a URL', () => {
  expect(resolveDesign('a.html', 'C:/designs', 'http://localhost/')).toMatch(/^file:\/\/.*a\.html$/)
})

test('an animation that ends is waited for', async ({ page }) => {
  const moved = region('a', '', 'transform: translateX(50px)')
  const moving = region('a', '', 'animation: slide 700ms both')
  const slide = '<style>@keyframes slide { to { transform: translateX(50px) } }</style>'
  expect((await compare(page, slide + moving, moved)).regions[0]?.dx).toBe(0)
})
