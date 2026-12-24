import '@harnessed-ts/playwright/design'
import { createQuery, frame, role, testId } from '@harnessed-ts/core'
import type { Query } from '@harnessed-ts/core'
import { pw } from '@harnessed-ts/playwright'
import {
  compareDesign,
  configureDesigns,
  machineState,
  resolveDesign,
} from '@harnessed-ts/playwright/design'
import type { DesignOptions, DesignResult } from '@harnessed-ts/playwright/design'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

/** The rules of matchDesign one at a time, on pages small enough to write in the test. */
const STYLE = `<style>
  body { margin: 0; font: 16px monospace }
  main { min-height: 1px }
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

test('a masked region in a frame of another site does not stop the comparison', async ({
  page,
}) => {
  await page.route('http://pay.test/', route =>
    route.fulfill({ contentType: 'text/html', body: '<button>1 May</button>' }),
  )
  const host = await show(
    page,
    `${region('line', 'Due')}<iframe data-testid="frame" src="http://pay.test/"></iframe>`,
  )
  const date = createQuery(pw(page), [frame(testId('frame'))], role('button'))
  await date.waitFor('visible')
  const result = await compareDesign(
    host,
    design(`<main data-design-root>${region('line', 'Due')}</main>`),
    { mask: ['date'], regions: { date }, threshold: 1 },
  )
  expect(result.regions.map(r => [r.name, r.problems])).toEqual([['line', []]])
})

test('a name that two elements have is one region', async ({ page }) => {
  const twice = region('a') + region('a')
  expect((await compare(page, twice, twice)).regions.map(r => r.name)).toEqual(['a'])
})

test('a long ref is cut in the attachment names, which the HTML report uses as file names', async ({
  page,
}, info) => {
  const { ref } = await compare(page, region('a'), region('a'))
  expect(ref.length).toBeGreaterThan(200)
  expect(info.attachments.map(a => a.name)).toEqual(
    ['design', 'actual', 'diff', 'design-match'].map(kind => `${kind}: ${ref.slice(0, 100)}…`),
  )
  expect(JSON.parse(String(info.attachments[3]!.body))).toMatchObject({ ref })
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

test('each problem of a region has its own note, with the distance', async ({ page }) => {
  const placed = (left: number, top: number, width: number, height: number) =>
    `position: absolute; left: ${left}px; top: ${top}px; width: ${width}px; height: ${height}px`
  const { regions, message, pass } = await compare(
    page,
    region('a', '', placed(60, 45, 100, 20)) + region('b', '', placed(20, 100, 130, 10)),
    region('a', '', placed(50, 40, 100, 20)) + region('b', '', placed(23, 104, 100, 20)),
    { threshold: 1 },
  )
  expect(pass).toBe(false)
  expect(regions).toEqual([
    {
      ...{ name: 'a', pass: false, masked: false, dx: 10, dy: 5, dw: 0, dh: 0 },
      ratio: expect.any(Number),
      problems: ['moved'],
      notes: ['region "a" moved 10 px right and 5 px down'],
    },
    {
      ...{ name: 'b', pass: false, masked: false, dx: -3, dy: -4, dw: 30, dh: -10 },
      ratio: expect.any(Number),
      problems: ['moved', 'resized'],
      notes: [
        'region "b" moved 3 px left and 4 px up',
        'region "b" changed size by 30 px wide and -10 px high',
      ],
    },
  ])
  expect(Object.keys(regions[0]!).slice(0, 5)).toEqual([
    ...['name', 'pass', 'masked', 'problems', 'notes'],
  ])
  expect(message).toMatch(/^the screen does not match the design data:.*:\n {2}region "a" moved/)
})

test('one axis over the tolerance is a problem, and the tolerance is a limit', async ({ page }) => {
  const at = (dx: number, dy: number) =>
    region('a', '', `position: absolute; left: ${dx}px; top: ${dy}px`)
  const options = { threshold: 1, tolerance: 4 }
  const problems = async (screen: string) =>
    (await compare(page, screen, at(0, 0), options)).regions[0]?.problems
  expect(await problems(at(4, 4))).toEqual([])
  expect(await problems(at(5, 0))).toEqual(['moved'])
  expect(await problems(at(0, 5))).toEqual(['moved'])
  const tall = region('a', '', 'position: absolute; left: 0; top: 0; height: 25px')
  expect(await problems(tall)).toEqual(['resized'])
})

test('a region that the design hides is not compared', async ({ page }) => {
  const { regions, pass } = await compare(page, '<p>x</p>', region('a', '', 'display: none'), {
    threshold: 1,
  })
  expect(pass).toBe(true)
  expect(regions).toEqual([{ name: 'a', pass: true, masked: false, problems: [], notes: [] }])
})

test('a region that the design marks as masked is compared by its place only', async ({ page }) => {
  const masked = `<div data-region="a" data-mask>2 Jun</div>`
  const { regions, pass } = await compare(page, region('a', '1 May'), masked)
  expect(pass).toBe(true)
  expect(regions).toEqual([
    {
      ...{ name: 'a', pass: true, masked: true, problems: [], notes: [] },
      ...{ dx: 0, dy: 0, dw: 0, dh: 0 },
    },
  ])
  const moved = await compare(page, `<p>x</p>${region('a')}`, masked)
  expect(moved.regions[0]?.problems).toEqual(['moved'])
})

test('a design with no region is compared as a whole', async ({ page }) => {
  const box = (colour: string) => `<p style="margin: 0; height: 50px; background: ${colour}"></p>`
  const same = await compare(page, box('#000'), box('#000'))
  expect([same.pass, same.ratio, same.regions]).toEqual([true, 0, []])
  const other = await compare(page, box('#000'), box('#fff'))
  expect([other.pass, other.ratio]).toEqual([false, 1])
  expect(other.message).toContain('\n  the screen differs in 100% of its pixels (limit 1%)')
})

test('the design root is the option, else the marked element, else the body', async ({ page }) => {
  const host = await show(page, region('a'))
  const names = async (html: string, root?: string) =>
    (
      await compareDesign(host, design(html), { ...(root === undefined ? {} : { root }) })
    ).regions.map(r => r.name)
  const marked = `<main data-design-root>${region('b')}</main>`
  const other = `<section id="other">${region('c')}</section>`
  expect(await names(other)).toEqual(['c'])
  expect(await names(other + marked)).toEqual(['b'])
  expect(await names(marked + other, '#other')).toEqual(['c'])
  await expect(names(marked, '#none')).rejects.toThrow(
    /^harnessed: the design data:.* has no #none/,
  )
})

test('a host that is not visible has no answer, and the design page closes', async ({ page }) => {
  const host = await show(page, region('a'))
  await page.locator('main').evaluate((element: HTMLElement) => {
    element.hidden = true
  })
  await expect(compareDesign(host, design(region('a')))).rejects.toThrow(
    /^harnessed: the host is not visible, so it cannot match data:/,
  )
  expect(page.context().pages()).toHaveLength(1)
})

test('the design page takes the viewport and the theme', async ({ page }) => {
  const host = await show(page, region('a'))
  const html = `<style>
    @media (max-width: 400px) { [data-region='a'] { width: 50px } }
    @media (prefers-color-scheme: dark) { [data-region='a'] { height: 30px } }
  </style>${region('a').replace('style=""', '')}`
  const size = async (options?: DesignOptions) => {
    const [a] = (await compareDesign(host, design(html), options)).regions
    return [a?.dw, a?.dh]
  }
  expect(await size()).toEqual([0, 0])
  expect(await size({ viewport: { width: 300, height: 300 } })).toEqual([50, 0])
  expect(await size({ theme: 'dark' })).toEqual([0, -10])
  await page.setViewportSize({ width: 400, height: 400 })
  expect(await size()).toEqual([50, 0])
})

test('an option wins over the shared settings', async ({ page }) => {
  const text = [region('a', 'one'), region('a', 'one', 'background: #000')] as const
  configureDesigns({ threshold: 1, tolerance: 7 })
  try {
    const loose = await compare(page, ...text)
    expect([loose.pass, loose.threshold, loose.tolerance]).toEqual([true, 1, 7])
    const strict = await compare(page, ...text, { threshold: 0.5, tolerance: 1 })
    expect([strict.pass, strict.threshold, strict.tolerance]).toEqual([false, 0.5, 1])
  } finally {
    configureDesigns({ threshold: 0.01, tolerance: 2 })
  }
})
