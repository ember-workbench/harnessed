import type { Assertable, MatcherResult, Query } from '@harnessed-ts/core'
import { addTargetChecks } from '@harnessed-ts/should'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
import { comparePixels } from './design-pixels'
import type { PixelResult } from './design-pixels'
import { PlaywrightQuery } from './playwright-query'

/**
 * Compares a screen with its design. `@harnessed-ts/playwright/design` registers
 * `toMatchDesign` and `toBeInState` with Playwright's `expect`, and `matchDesign`
 * and `inState` with `@harnessed-ts/should`:
 *
 * ```ts
 * import '@harnessed-ts/playwright/design'
 *
 * await expect(card).toMatchDesign('ui/checkout.html#pay=declined')
 * await card.should.matchDesign('ui/checkout.html#pay=declined', { mask: ['date'] })
 * ```
 *
 * A design is an HTML page. Its parts carry `data-region="<name>"`. For each
 * region, the screen must have the same region in the same place, at the same
 * size, with the same text, and its pixels may differ by at most `threshold`.
 */

/** Settings for every comparison. Each one can also be given to one call. */
export interface DesignConfig {
  /**
   * What a relative design ref resolves against: a folder path, or a URL. With
   * none, a ref resolves against the URL of the page under test.
   */
  base?: string
  /** The part of each region's pixels that may differ, from 0 to 1. Default: 0.01. */
  threshold?: number
  /** How far, in CSS pixels, a region may move or change size. Default: 2. */
  tolerance?: number
}

export interface DesignOptions extends DesignConfig {
  /**
   * The regions to leave out of the text and pixel checks: dates, numbers, avatars.
   * A design can mark one with `data-mask` too. The place of a masked region is
   * still checked.
   */
  mask?: readonly string[]
  /**
   * Where each region is on the screen, when the app has no `data-region` on it:
   * a query or a harness. The others are found by `data-region` in the host.
   */
  regions?: Readonly<Record<string, Assertable>>
  /** The element of the design page to compare with the host. Default: `[data-design-root]`, else `body`. */
  root?: string
  /** The viewport of the design page. Default: the viewport of the page under test. */
  viewport?: { width: number; height: number }
  /** The colour scheme of the design page. Default: the page's default. */
  theme?: 'light' | 'dark'
}

export type RegionProblem = 'missing' | 'moved' | 'resized' | 'text' | 'pixels'

export interface RegionResult {
  name: string
  pass: boolean
  masked: boolean
  /** The part of the pixels that differ, from 0 to 1. Not set when the pixels were not compared. */
  ratio?: number
  /** How far the region moved from its place in the design, in CSS pixels. */
  dx?: number
  dy?: number
  dw?: number
  dh?: number
  problems: RegionProblem[]
  /** One sentence for each problem. */
  notes: string[]
}

export interface DesignResult {
  ref: string
  pass: boolean
  threshold: number
  tolerance: number
  /** The pixel difference of the whole host against the whole design root. */
  ratio: number
  regions: RegionResult[]
  /** The failure message, or a short pass line. */
  message: string
  images: { design: Buffer; actual: Buffer; diff: Buffer }
}

const CONFIG = Symbol.for('harnessed.design.config.v1')
const shared = ((globalThis as { [CONFIG]?: DesignConfig })[CONFIG] ??= {})

/** Sets the defaults of every comparison, for example in a setup file. */
export function configureDesigns(config: DesignConfig): void {
  Object.assign(shared, config)
}

function playwrightOf(subject: Assertable): { page: Page; locator: Locator } {
  const query: Query = 'self' in subject ? subject.self : subject
  if (!(query instanceof PlaywrightQuery)) {
    throw new Error('harnessed: matchDesign needs a harness or a query of the Playwright driver.')
  }
  return query.playwright
}

/** A URL scheme. One letter before the colon is a Windows drive. */
const SCHEME = /^[a-z][a-z\d+.-]+:/i

/** Resolves a design ref against `base`, or against the URL of the page under test. */
export function resolveDesign(ref: string, base: string | undefined, pageUrl: string): string {
  if (SCHEME.test(ref)) return ref
  if (base === undefined) return new URL(ref, pageUrl).href
  const root = SCHEME.test(base)
    ? base
    : pathToFileURL(isAbsolute(base) ? base : `${process.cwd()}/${base}`).href
  return new URL(ref, root.endsWith('/') ? root : `${root}/`).href
}

/** Selects the elements whose `attribute` is `value`. JSON escapes quotes as CSS does. */
const attributeIs = (attribute: string, value: string): string =>
  `[${attribute}=${JSON.stringify(value)}]`

interface Box {
  x: number
  y: number
  width: number
  height: number
}

async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready
    // A spinner, a paused animation and one that follows the scroll never finish by
    // themselves. The screenshot stops them.
    const ending = document.getAnimations().filter(animation => {
      const end = animation.effect?.getComputedTiming().endTime
      return animation.playState === 'running' && typeof end === 'number' && end !== Infinity
    })
    await Promise.all(ending.map(a => a.finished.catch(() => undefined)))
  })
}

async function boxOf(locator: Locator): Promise<Box | undefined> {
  if ((await locator.count()) === 0 || !(await locator.first().isVisible())) return undefined
  return (await locator.first().boundingBox()) ?? undefined
}

async function shot(locator: Locator, mask: Locator[]): Promise<Buffer> {
  return locator
    .first()
    .screenshot({ animations: 'disabled', caret: 'hide', mask, maskColor: '#ff00ff' })
}

function words(text: string | null): string {
  return (text ?? '').replace(/\s+/g, ' ').trim()
}

function percent(ratio: number): string {
  return `${Math.round(ratio * 1000) / 10}%`
}

function direction(dx: number, dy: number): string {
  const parts: string[] = []
  if (dx !== 0) parts.push(`${Math.abs(dx)} px ${dx > 0 ? 'right' : 'left'}`)
  if (dy !== 0) parts.push(`${Math.abs(dy)} px ${dy > 0 ? 'down' : 'up'}`)
  return parts.join(' and ')
}

/** The text of a region, without the text of the masked regions in it. */
async function textOf(locator: Locator, masks: readonly Locator[]): Promise<string> {
  const region = await locator.first().elementHandle()
  if (region === null) return ''
  const frame = await region.ownerFrame()
  const masked = (await Promise.all(masks.map(mask => mask.elementHandles()))).flat()
  // Only an element of the same document can be in the region, or go to its script.
  const frames = await Promise.all(masked.map(element => element.ownerFrame()))
  return region.evaluate(
    (element, others) => {
      const inside = others.filter(other => other !== element && element.contains(other))
      const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      let text = ''
      while (texts.nextNode() !== null) {
        const node = texts.currentNode
        if (!inside.some(other => other.contains(node))) text += node.nodeValue ?? ''
      }
      return text
    },
    masked.filter((_, index) => frames[index] === frame),
  )
}

/** One of the two pages of a comparison. */
interface Side {
  /** The host on the screen, or the root of the design. */
  readonly whole: Locator
  region(name: string): Locator
}

interface Comparison {
  /** The page of the design. It also compares the pixels. */
  readonly page: Page
  readonly design: Side
  readonly app: Side
  readonly masked: ReadonlySet<string>
  readonly threshold: number
  readonly tolerance: number
}

/** The places of the design root and of the host, which the place of a region is relative to. */
interface Origins {
  readonly design: Box
  readonly app: Box
}

const masksOf = (side: Side, { masked }: Comparison): Locator[] =>
  [...masked].map(name => side.region(name))

/** Loads the design in its own page, and waits until both pages are at rest. */
async function openDesign(
  design: Page,
  url: string,
  page: Page,
  options: DesignOptions,
): Promise<void> {
  const viewport = options.viewport ?? page.viewportSize()
  if (viewport) await design.setViewportSize(viewport)
  if (options.theme) await design.emulateMedia({ colorScheme: options.theme })
  await design.goto(url, { waitUntil: 'load' })
  await Promise.all([settle(design), settle(page)])
}

async function rootOf(design: Page, ref: string, selector: string | undefined): Promise<Locator> {
  const rootSelector = selector ?? '[data-design-root]'
  let root = design.locator(rootSelector).first()
  if (selector === undefined && (await root.count()) === 0) root = design.locator('body')
  if ((await root.count()) === 0)
    throw new Error(`harnessed: the design ${ref} has no ${rootSelector}.`)
  return root
}

/** The regions of the design, each name one time, in the order of the page. */
async function regionsOf(root: Locator): Promise<{ name: string; masked: boolean }[]> {
  return root.evaluate((element: Element) => {
    const found: { name: string; masked: boolean }[] = []
    for (const node of element.querySelectorAll<HTMLElement>('[data-region]')) {
      const name = node.dataset.region ?? ''
      if (!found.some(f => f.name === name)) found.push({ name, masked: 'mask' in node.dataset })
    }
    return found
  })
}

const designSide = (root: Locator): Side => ({
  whole: root,
  region: name => root.locator(attributeIs('data-region', name)),
})

/** The regions on the screen: from the query that `regions` maps, else by `data-region`. */
function appSide(host: Locator, regions: DesignOptions['regions']): Side {
  return {
    whole: host,
    region(name) {
      const mapped = regions?.[name]
      return mapped ? playwrightOf(mapped).locator : host.locator(attributeIs('data-region', name))
    },
  }
}

function report(result: RegionResult, problem: RegionProblem, note: string): void {
  result.pass = false
  result.problems.push(problem)
  result.notes.push(`region "${result.name}" ${note}`)
}

function comparePlace(
  result: RegionResult,
  want: Box,
  got: Box,
  { origins, tolerance }: { origins: Origins; tolerance: number },
): void {
  const dx = Math.round(got.x - origins.app.x - (want.x - origins.design.x))
  const dy = Math.round(got.y - origins.app.y - (want.y - origins.design.y))
  const dw = Math.round(got.width - want.width)
  const dh = Math.round(got.height - want.height)
  Object.assign(result, { dx, dy, dw, dh })
  if (Math.abs(dx) > tolerance || Math.abs(dy) > tolerance) {
    report(result, 'moved', `moved ${direction(dx, dy)}`)
  }
  if (Math.abs(dw) > tolerance || Math.abs(dh) > tolerance) {
    report(result, 'resized', `changed size by ${dw} px wide and ${dh} px high`)
  }
}

async function compareText(result: RegionResult, comparison: Comparison): Promise<void> {
  const { design, app } = comparison
  const [want, got] = await Promise.all([
    textOf(design.region(result.name), masksOf(design, comparison)),
    textOf(app.region(result.name), masksOf(app, comparison)),
  ])
  if (words(want) !== words(got)) {
    report(result, 'text', `reads "${words(got)}", the design reads "${words(want)}"`)
  }
}

/** The pixels of a region on both sides, or of the whole host with no name. */
async function pixelsOf(comparison: Comparison, name?: string): Promise<PixelResult> {
  const { page, design, app } = comparison
  const part = (side: Side): Locator => (name === undefined ? side.whole : side.region(name))
  return comparePixels(
    page,
    await shot(part(design), masksOf(design, comparison)),
    await shot(part(app), masksOf(app, comparison)),
  )
}

const overLimit = (ratio: number, threshold: number): string =>
  `differs in ${percent(ratio)} of its pixels (limit ${percent(threshold)})`

async function compareRegion(
  name: string,
  comparison: Comparison,
  origins: Origins,
): Promise<RegionResult> {
  const { design, app, threshold, tolerance } = comparison
  const masked = comparison.masked.has(name)
  const result: RegionResult = { name, pass: true, masked, problems: [], notes: [] }
  const [want, got] = await Promise.all([boxOf(design.region(name)), boxOf(app.region(name))])
  if (!want) return result // A region that the design hides in this state.
  if (!got) {
    report(result, 'missing', 'is missing from the screen')
    return result
  }
  comparePlace(result, want, got, { origins, tolerance })
  if (masked) return result
  await compareText(result, comparison)
  const { ratio } = await pixelsOf(comparison, name)
  result.ratio = ratio
  if (ratio > threshold) report(result, 'pixels', overLimit(ratio, threshold))
  return result
}

/** The verdict on every region. With no regions, the whole screen is the one region. */
function verdictOf(
  ref: string,
  regions: readonly RegionResult[],
  ratio: number,
  threshold: number,
): Pick<DesignResult, 'pass' | 'message'> {
  const pass = regions.length > 0 ? regions.every(r => r.pass) : ratio <= threshold
  if (pass) return { pass, message: `the screen matches the design ${ref}` }
  const notes =
    regions.length > 0
      ? regions.flatMap(r => r.notes)
      : [`the screen ${overLimit(ratio, threshold)}`]
  return {
    pass,
    message: `the screen does not match the design ${ref}:\n  ${notes.join('\n  ')}`,
  }
}

/** What one call of `compareDesign` asks, with every default filled in. */
interface Settings {
  readonly base: string | undefined
  readonly threshold: number
  readonly tolerance: number
}

const settingsOf = (options: DesignOptions): Settings => ({
  base: options.base ?? shared.base,
  threshold: options.threshold ?? shared.threshold ?? 0.01,
  tolerance: options.tolerance ?? shared.tolerance ?? 2,
})

/** Compares each region of the design with the screen, in the order of the design. */
async function compareRegions(
  comparison: Comparison,
  names: readonly string[],
  ref: string,
): Promise<RegionResult[]> {
  const { design, app } = comparison
  const [rootBox, hostBox] = await Promise.all([boxOf(design.whole), boxOf(app.whole)])
  if (!rootBox || !hostBox)
    throw new Error(`harnessed: the host is not visible, so it cannot match ${ref}.`)
  const regions: RegionResult[] = []
  for (const name of names) {
    regions.push(await compareRegion(name, comparison, { design: rootBox, app: hostBox }))
  }
  return regions
}

/**
 * Compares the host of `subject` with the design at `ref`, and adds the design,
 * the screen and the diff to the report of the running Playwright test.
 */
export async function compareDesign(
  subject: Assertable,
  ref: string,
  options: DesignOptions = {},
): Promise<DesignResult> {
  const { page: appPage, locator: host } = playwrightOf(subject)
  const { base, threshold, tolerance } = settingsOf(options)
  const url = resolveDesign(ref, base, appPage.url())

  const page = await appPage.context().newPage()
  try {
    await openDesign(page, url, appPage, options)
    const root = await rootOf(page, ref, options.root)
    const found = await regionsOf(root)
    const names = found.map(n => n.name)
    const masked = new Set([
      ...(options.mask ?? []),
      ...found.filter(n => n.masked).map(n => n.name),
    ])
    const [design, app] = [designSide(root), appSide(host, options.regions)]
    const comparison: Comparison = { page, design, app, masked, threshold, tolerance }
    const regions = await compareRegions(comparison, names, ref)
    const { ratio, ...images } = await pixelsOf(comparison)
    const { pass, message } = verdictOf(ref, regions, ratio, threshold)
    const result = { ref, pass, threshold, tolerance, ratio, regions, message, images }
    await attach(result)
    return result
  } finally {
    await page.close()
  }
}

/**
 * The HTML report uses the end of an attachment name as a file extension. A `data:`
 * URL of a few hundred characters makes a file name that the disk refuses, and the
 * whole report fails.
 */
const LONGEST_NAME = 100

/** Adds the images and the JSON record to the running test. Outside a test, it does nothing. */
async function attach(result: DesignResult): Promise<void> {
  let info: ReturnType<typeof test.info>
  try {
    info = test.info()
  } catch {
    return
  }
  const { images, ...record } = result
  const name =
    result.ref.length > LONGEST_NAME ? `${result.ref.slice(0, LONGEST_NAME)}…` : result.ref
  await info.attach(`design: ${name}`, { body: images.design, contentType: 'image/png' })
  await info.attach(`actual: ${name}`, { body: images.actual, contentType: 'image/png' })
  await info.attach(`diff: ${name}`, { body: images.diff, contentType: 'image/png' })
  await info.attach(`design-match: ${name}`, {
    body: JSON.stringify(record, null, 2),
    contentType: 'application/json',
  })
}

/**
 * Reads the state of a machine from the host: the `data-state` of the element
 * with `data-machine` (the host itself, or the first one in it, or the one with
 * that name). Switchyard sets both attributes in test builds.
 */
export async function machineState(subject: Assertable, machine?: string): Promise<string | null> {
  const { locator: host } = playwrightOf(subject)
  const select = machine === undefined ? '[data-machine]' : attributeIs('data-machine', machine)
  const own = await host
    .first()
    .evaluate(
      (element: Element, sel: string) =>
        element.matches(sel) ? element.getAttribute('data-state') : undefined,
      select,
    )
  if (own !== undefined) return own
  const inner = host.locator(select).first()
  return (await inner.count()) === 0 ? null : inner.getAttribute('data-state')
}

/**
 * True when `actual`, the `data-state` of a machine, holds `state`. A parallel
 * machine lists one leaf for each region, with spaces between them. `state`
 * matches a leaf, or a parent of a leaf: `payment` matches `payment.refund.failed`.
 */
export function holdsState(actual: string | null, state: string): boolean {
  if (actual === null) return false
  if (actual === state) return true
  return actual.split(/\s+/).some(leaf => leaf === state || leaf.startsWith(`${state}.`))
}

export const designMatchers = {
  async toMatchDesign(
    subject: Assertable,
    ref: string,
    options?: DesignOptions,
  ): Promise<MatcherResult> {
    const result = await compareDesign(subject, ref, options)
    return {
      pass: result.pass,
      observed: { actual: result.regions, expected: ref },
      message: () =>
        result.pass ? `expected the screen not to match the design ${ref}` : result.message,
    }
  },

  async toBeInState(subject: Assertable, state: string, machine?: string): Promise<MatcherResult> {
    const actual = await machineState(subject, machine)
    const pass = holdsState(actual, state)
    const which = machine === undefined ? 'the machine' : `the machine "${machine}"`
    return {
      pass,
      observed: { actual, expected: state },
      message: () =>
        pass
          ? `expected ${which} not to be in "${state}"`
          : `expected ${which} to be in "${state}", but it was ${actual === null ? 'not found' : `in "${actual}"`}`,
    }
  },
}

// Registering on import is the point, as for `/matchers`.
expect.extend(designMatchers)
addTargetChecks({
  matchDesign: (subject, [ref, options]) =>
    designMatchers.toMatchDesign(subject, ref as string, options as DesignOptions | undefined),
  inState: (subject, [state, machine]) =>
    designMatchers.toBeInState(subject, state as string, machine as string | undefined),
})

declare module '@harnessed-ts/should' {
  interface TargetExtensions {
    /** The host matches the design at `ref`: each region in place, with its text and pixels. */
    matchDesign(ref: string, options?: DesignOptions): Promise<void>
    /** The machine in the host is in `state`. */
    inState(state: string, machine?: string): Promise<void>
  }
}

declare global {
  namespace PlaywrightTest {
    interface Matchers<R, T = unknown> {
      toMatchDesign(ref: string, options?: DesignOptions): T extends Assertable ? Promise<R> : never
      toBeInState(state: string, machine?: string): T extends Assertable ? Promise<R> : never
    }
  }
}

/** The words of the shared Gherkin steps, so each repo writes the same sentence. */
export const DESIGN_STEPS = {
  matches: 'the {string} matches the design {string}',
  inState: 'the {string} is in the state {string}',
} as const

type StepFn = (pattern: string, body: (...args: never[]) => Promise<void>) => unknown

/**
 * Registers the shared steps with a playwright-bdd `Then`. `find` turns the
 * name in the step into a harness, from the world of the scenario.
 *
 * ```ts
 * const { Then } = createBdd(test)
 * defineDesignSteps(Then, ({ world }, name) => world.screens[name])
 * ```
 */
export function defineDesignSteps<F>(
  Then: StepFn,
  find: (fixtures: F, name: string) => Assertable,
  options?: DesignOptions,
): void {
  Then(DESIGN_STEPS.matches, (async (fixtures: F, name: string, ref: string) => {
    await expect(find(fixtures, name)).toMatchDesign(ref, options)
  }) as never)
  Then(DESIGN_STEPS.inState, (async (fixtures: F, name: string, state: string) => {
    await expect(find(fixtures, name)).toBeInState(state)
  }) as never)
}
