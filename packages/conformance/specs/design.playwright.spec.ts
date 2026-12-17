import '@harnessed-ts/playwright/design'
import '@harnessed-ts/should/register'
import { pw } from '@harnessed-ts/playwright'
import { compareDesign, machineState, resolveDesign } from '@harnessed-ts/playwright/design'
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { OrderCardHarness } from '../fixture/harnesses/OrderCard.harness'
import { OrderPage } from '../fixture/harnesses/pages/order.page'

const FIXTURE = new URL('../fixture/design/', import.meta.url)
const TYPES: Record<string, string> = { html: 'text/html', css: 'text/css' }

// The design pages are static files, the same for each framework port. The framework runs serve
// their own app, so the context serves these files itself.
test.beforeEach(async ({ context }) => {
  await context.route('**/design/*', async route => {
    const name = new URL(route.request().url()).pathname.split('/').pop() ?? ''
    if (!/^order(\.mock)?\.(html|css)$/.test(name)) return route.fallback()
    await route.fulfill({
      body: readFileSync(new URL(name, FIXTURE)),
      contentType: TYPES[name.split('.').pop()!],
    })
  })
})

/**
 * matchDesign takes screenshots, so it is Playwright-only, like matcher registration.
 * The app page and its design share one stylesheet, so a match is exact.
 */
async function openCard(page: Page, search = ''): Promise<OrderCardHarness> {
  await page.goto(`/design/order.html${search}`)
  const order = new OrderPage(pw(page))
  await order.self.waitFor('visible')
  return order.card
}

test('a screen that matches its design passes', async ({ page }) => {
  const card = await openCard(page)
  await expect(card).toMatchDesign('order.mock.html#pay=unpaid')
})

test('the result names each region with its pixel difference', async ({ page }) => {
  const card = await openCard(page)
  const result = await compareDesign(card, 'order.mock.html#pay=unpaid')
  expect(result.pass).toBe(true)
  expect(result.regions.map(r => r.name)).toEqual(['head', 'number', 'total', 'action'])
  for (const region of result.regions) expect(region.ratio).toBeLessThanOrEqual(0.01)
})

test('a region that the app does not have fails, by name', async ({ page }) => {
  const card = await openCard(page)
  await card.placeOrder()
  await expect(expect(card).toMatchDesign('order.mock.html#pay=declined')).rejects.toThrow(
    /region "notice" is missing from the screen/,
  )
})

test('a region can map to a harness query instead of data-region', async ({ page }) => {
  const card = await openCard(page)
  await card.placeOrder()
  await expect(card).toMatchDesign('order.mock.html#pay=declined', {
    regions: { notice: card.notice },
  })
})

test('a region that moved fails with the distance', async ({ page }) => {
  const card = await openCard(page)
  await expect(expect(card).toMatchDesign('order.mock.html#pay=unpaid&look=moved')).rejects.toThrow(
    /region "action" (moved|changed size).*px/,
  )
})

test('a region whose text differs fails with both texts', async ({ page }) => {
  const card = await openCard(page, '?total=%2490.00')
  await expect(expect(card).toMatchDesign('order.mock.html#pay=unpaid')).rejects.toThrow(
    /region "total" reads "3 items\$90.00", the design reads "3 items\$86.40"/,
  )
})

test('a masked region is left out of the text and pixel checks', async ({ page }) => {
  const card = await openCard(page, '?number=9999')
  await expect(expect(card).toMatchDesign('order.mock.html#pay=unpaid')).rejects.toThrow(
    /region "number"/,
  )
  await expect(card).toMatchDesign('order.mock.html#pay=unpaid', { mask: ['number'] })
})

test('a colour change over the threshold fails on pixels, and passes a looser one', async ({
  page,
}) => {
  const card = await openCard(page)
  const ref = 'order.mock.html#pay=unpaid&look=recolor'
  await expect(expect(card).toMatchDesign(ref)).rejects.toThrow(
    /region "action" differs in [\d.]+% of its pixels \(limit 1%\)/,
  )
  await expect(card).toMatchDesign(ref, { threshold: 1 })
})

test('.not passes when the screen does not match', async ({ page }) => {
  const card = await openCard(page)
  await card.placeOrder()
  await expect(card).not.toMatchDesign('order.mock.html#pay=unpaid')
})

test('the design, the screen and the diff go into the report', async ({ page }, info) => {
  const card = await openCard(page)
  await expect(card).toMatchDesign('order.mock.html#pay=unpaid')
  const names = info.attachments.map(a => a.name)
  expect(names).toEqual(
    expect.arrayContaining([
      'design: order.mock.html#pay=unpaid',
      'actual: order.mock.html#pay=unpaid',
      'diff: order.mock.html#pay=unpaid',
      'design-match: order.mock.html#pay=unpaid',
    ]),
  )
  const json = info.attachments.find(a => a.name.startsWith('design-match'))
  const record = JSON.parse(String(json?.body)) as { pass: boolean; threshold: number }
  expect(record).toMatchObject({ pass: true, threshold: 0.01 })
})

test('should.matchDesign reads the same as the expect matcher', async ({ page }) => {
  const card = await openCard(page)
  await card.should.matchDesign('order.mock.html#pay=unpaid')
  await card.placeOrder()
  await card.should.not.matchDesign('order.mock.html#pay=unpaid')
})

test('machineState reads data-state of the machine host', async ({ page }) => {
  const card = await openCard(page)
  expect(await machineState(card)).toBe('unpaid')
  await card.placeOrder()
  expect(await machineState(card, 'payment')).toBe('declined')
  await expect(card).toBeInState('declined')
  await card.should.be.inState('declined')
})

test('toBeInState matches one leaf, or a parent, of a parallel machine', async ({ page }) => {
  const card = await openCard(page)
  await page
    .getByTestId('order-card')
    .evaluate(el => el.setAttribute('data-state', 'payment.refund.failed fulfilment.delivered'))
  await expect(card).toBeInState('fulfilment.delivered')
  await expect(card).toBeInState('payment.refund')
  await expect(card).toBeInState('payment')
  await expect(card).not.toBeInState('payment.ref')
  await expect(card).not.toBeInState('payment.refund.failed fulfilment')
  await card.should.be.inState('payment.refund.failed')
})

test('a design ref resolves against the page, a folder or a URL', () => {
  const page = 'http://localhost:5177/design/order.html'
  expect(resolveDesign('order.mock.html#pay=unpaid', undefined, page)).toBe(
    'http://localhost:5177/design/order.mock.html#pay=unpaid',
  )
  expect(resolveDesign('ui/a.html#x=1', '/repo/docs/designs', page)).toBe(
    'file:///repo/docs/designs/ui/a.html#x=1',
  )
  expect(resolveDesign('a.html', 'https://example.com/designs', page)).toBe(
    'https://example.com/designs/a.html',
  )
  expect(resolveDesign('file:///x/a.html', '/repo', page)).toBe('file:///x/a.html')
})
