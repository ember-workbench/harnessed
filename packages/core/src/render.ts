import { timeoutFor } from './config'
import type { EnvConfig } from './env'
import { globals } from './globals'
import { requireHostMeta } from './host-meta'
import type { ScopedHarness, ScopedHarnessConstructor } from './scoped-harness'
import { describeSelector } from './selector'

/**
 * What a renderer gives back: the env a harness is built with, after the target is
 * on screen and settled.
 */
export interface RenderResult<E extends EnvConfig = EnvConfig> {
  readonly env: E
}

/**
 * Puts a target on screen and returns the env that drives it. One per runtime:
 * `useEmberRender()` from `@harnessed-ts/ember` wraps the app's `<template>` render,
 * `useTestingLibrary()` from `@harnessed-ts/dom` wraps a Testing Library `render`, and so on.
 *
 * Core knows nothing about any renderer. A page-driving runner (Playwright,
 * Puppeteer, WebdriverIO, TestCafe) registers none: its tests reach a page with
 * `PageHarness.goto()`, not by rendering.
 */
export interface Renderer<Target = unknown, Options = unknown, E extends EnvConfig = EnvConfig> {
  /** Unique id, e.g. `ember` or `react`. Names the renderer in `render(…, { renderer })`. */
  readonly id: string
  render(target: Target, options: Options | undefined): Promise<RenderResult<E>>
}

export interface RegisterRendererOptions {
  /**
   * Make this the renderer a `render()` call uses when it names none. Without it,
   * the default is the only registered renderer, if there is exactly one.
   */
  default?: boolean
}

/**
 * Registers a renderer under its id. A second registration with the same id
 * replaces the first, so a module evaluated twice (ESM and CJS) does no harm.
 */
export function registerRenderer(renderer: Renderer, options: RegisterRendererOptions = {}): void {
  const slot = globals()
  slot.renderers.set(renderer.id, renderer)
  if (options.default === true) slot.defaultRenderer = renderer.id
}

export function registeredRenderers(): string[] {
  return [...globals().renderers.keys()].sort()
}

/** Removes every renderer. Intended for tests of this library. */
export function resetRenderers(): void {
  const slot = globals()
  slot.renderers.clear()
  slot.defaultRenderer = undefined
}

export interface RenderOptions<Options = unknown> {
  /** The id of the renderer to use. Needed only when more than one is registered. */
  renderer?: string
  /** Passed unchanged to the renderer, e.g. Testing Library's render options. */
  renderOptions?: Options
  /**
   * Wait until the harness's host is on screen before resolving, and fail if it
   * does not appear. Default `true`. Set `false` for a component whose host
   * appears later, for example after a request.
   */
  waitForHost?: boolean
  /** How long to wait for the host, in ms. Defaults to the configured timeout. */
  timeout?: number
}

const NO_RENDERER =
  "Register one in the test setup, with the runtime's own `render`: " +
  '`useEmberRender(render)` from `@harnessed-ts/ember`, `useTestingLibrary(render)` from ' +
  '`@harnessed-ts/dom`, `useVitestBrowserRender(render)` from `@harnessed-ts/vitest-browser` ' +
  'or `useAngularRender(render)` from `@harnessed-ts/angular`. A page-driving runner (Playwright, Puppeteer, WebdriverIO, ' +
  'TestCafe) cannot render: construct the page harness and call `goto()`.'

/** The renderer a call uses, or a readable refusal. */
export function rendererFor(id: string | undefined): Renderer {
  const slot = globals()
  const known = registeredRenderers()
  if (id !== undefined) {
    const named = slot.renderers.get(id)
    if (named === undefined) {
      const suffix = known.length === 0 ? NO_RENDERER : `Registered renderers: ${known.join(', ')}.`
      throw new Error(`harnessed: no renderer registered as "${id}". ${suffix}`)
    }
    return named
  }
  if (slot.defaultRenderer !== undefined) {
    const fallback = slot.defaultRenderer
    const chosen = slot.renderers.get(fallback)
    if (chosen !== undefined) return chosen
  }
  if (known.length === 1) return slot.renderers.get(known[0]!)!
  if (known.length === 0) throw new Error(`harnessed: render() found no renderer. ${NO_RENDERER}`)
  throw new Error(
    `harnessed: render() found more than one renderer (${known.join(', ')}). ` +
      'Name one with `{ renderer }`, or register one with `{ default: true }`.',
  )
}

/** Polls the host count. Every driver can count, so this works under each one. */
async function waitForHost(
  harness: ScopedHarness,
  HarnessClass: ScopedHarnessConstructor,
  timeout: number,
): Promise<void> {
  const deadline = Date.now() + timeout
  for (;;) {
    if ((await harness.count()) > 0) return
    if (Date.now() >= deadline) {
      const name = HarnessClass.name || 'Harness'
      const host = describeSelector(requireHostMeta(HarnessClass).host)
      throw new Error(
        `harnessed: ${name}.render() put the target on screen, but its host ` +
          `(${host}) did not appear within ${timeout}ms. ` +
          'Check that the rendered target contains the host, or pass `{ waitForHost: false }`.',
      )
    }
    await new Promise(resolve => setTimeout(resolve, 20))
  }
}

/**
 * Renders `target` with the active renderer and returns a harness bound to it.
 * The implementation behind `ComponentHarness.render()`.
 */
export async function renderHarness<T extends ScopedHarness>(
  HarnessClass: ScopedHarnessConstructor<T>,
  target: unknown,
  options: RenderOptions = {},
): Promise<T> {
  const renderer = rendererFor(options.renderer)
  const { env } = await renderer.render(target, options.renderOptions)
  const harness = new HarnessClass(env)
  if (options.waitForHost !== false)
    await waitForHost(harness, HarnessClass, timeoutFor(options.timeout))
  return harness
}
