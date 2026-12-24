import { registerRenderer } from '@harnessed-ts/core'
import type { RegisterRendererOptions, Renderer } from '@harnessed-ts/core'
import { vitestBrowser } from './env'
import type { VitestBrowserEnv } from './env'

/** The part of a `vitest-browser-*` render result this adapter reads. */
export interface VitestBrowserRenderResult {
  readonly baseElement: Element
}

/** Any `vitest-browser-react`, `-vue` or `-svelte` `render`. */
export type VitestBrowserRender<Target, Options> = (
  target: Target,
  options?: Options,
) => VitestBrowserRenderResult | Promise<VitestBrowserRenderResult>

export interface VitestBrowserRendererOptions extends RegisterRendererOptions {
  /** The renderer id. Default `vitest-browser`. */
  id?: string
}

/**
 * Wraps a `vitest-browser-*` `render` as a harnessed renderer:
 *
 * ```ts
 * import { render } from 'vitest-browser-react'
 * import { useVitestBrowserRender } from '@harnessed-ts/vitest-browser'
 *
 * useVitestBrowserRender(render)
 * ```
 *
 * The harness is scoped to the render's `baseElement`, as
 * `vitestBrowser({ container: baseElement })` does.
 */
export function vitestBrowserRenderer<Target, Options>(
  render: VitestBrowserRender<Target, Options>,
  { id = 'vitest-browser' }: VitestBrowserRendererOptions = {},
): Renderer<Target, Options, VitestBrowserEnv> {
  return {
    id,
    async render(target, options) {
      const { baseElement } = await render(target, options)
      return { env: vitestBrowser({ container: baseElement as HTMLElement }) }
    },
  }
}

/** `vitestBrowserRenderer()` and `registerRenderer()` in one call. */
export function useVitestBrowserRender<Target, Options>(
  render: VitestBrowserRender<Target, Options>,
  options: VitestBrowserRendererOptions = {},
): void {
  registerRenderer(vitestBrowserRenderer(render, options) as Renderer, options)
}
