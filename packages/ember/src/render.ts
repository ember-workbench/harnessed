import { registerRenderer } from '@harnessed-ts/core'
import type { RegisterRendererOptions, Renderer } from '@harnessed-ts/core'
import { ember } from './env'
import type { EmberEnv } from './env'

/** `render` from `@ember/test-helpers`: a `<template>` or a component, and options. */
export type EmberRender<Target, Options> = (target: Target, options?: Options) => Promise<void>

export interface EmberRendererOptions extends RegisterRendererOptions {
  /** The renderer id. Default `ember`. */
  id?: string
  /** Where queries start. Defaults to the test's root element. */
  root?: Element
}

/**
 * Wraps `render` from `@ember/test-helpers` as a harnessed renderer.
 *
 * The app passes its own `render` in, rather than this package importing one.
 * `render` reads the rendering context `setupRenderingTest` set up, and that
 * context is module state: a second copy of `@ember/test-helpers` (pnpm makes one
 * per peer set) would not see it.
 *
 * ```ts
 * // tests/test-helper.ts
 * import { render } from '@ember/test-helpers'
 * import { useEmberRender } from '@harnessed-ts/ember'
 *
 * useEmberRender(render)
 *
 * // a rendering test
 * const form = await LoginFormHarness.render(<template><LoginForm /></template>)
 * ```
 *
 * `render()` settles before it resolves, as a bare `await render(…)` does.
 */
export function emberRenderer<Target, Options>(
  render: EmberRender<Target, Options>,
  { id = 'ember', root }: EmberRendererOptions = {},
): Renderer<Target, Options, EmberEnv> {
  return {
    id,
    async render(target, options) {
      await render(target, options)
      return { env: ember(root === undefined ? {} : { root }) }
    },
  }
}

/** `emberRenderer()` and `registerRenderer()` in one call. */
export function useEmberRender<Target, Options>(
  render: EmberRender<Target, Options>,
  options: EmberRendererOptions = {},
): void {
  registerRenderer(emberRenderer(render, options) as Renderer, options)
}
