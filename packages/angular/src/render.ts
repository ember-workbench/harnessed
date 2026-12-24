import { registerRenderer } from '@harnessed-ts/core'
import type { RegisterRendererOptions, Renderer } from '@harnessed-ts/core'
import { angular } from './env'
import type { AngularEnv, AngularFixture } from './env'

/** The part of a `@testing-library/angular` render result this adapter reads. */
export interface AngularRenderResult {
  readonly fixture: AngularFixture
}

/** `render` from `@testing-library/angular` or `@testing-library/angular/zoneless`. */
export type AngularRender<Target, Options> = (
  target: Target,
  options?: Options,
) => AngularRenderResult | Promise<AngularRenderResult>

export interface AngularRendererOptions extends RegisterRendererOptions {
  /** The renderer id. Default `angular`. */
  id?: string
}

/**
 * Wraps `@testing-library/angular`'s `render` as a harnessed renderer:
 *
 * ```ts
 * import { render } from '@testing-library/angular/zoneless'
 * import { useAngularRender } from '@harnessed-ts/angular'
 *
 * useAngularRender(render)
 * const form = await LoginFormHarness.render(LoginForm, {
 *   renderOptions: { inputs: { email: 'ada@example.com' } },
 * })
 * ```
 */
export function angularRenderer<Target, Options>(
  render: AngularRender<Target, Options>,
  { id = 'angular' }: AngularRendererOptions = {},
): Renderer<Target, Options, AngularEnv> {
  return {
    id,
    async render(target, options) {
      const { fixture } = await render(target, options)
      return { env: angular({ fixture }) }
    },
  }
}

/** `angularRenderer()` and `registerRenderer()` in one call. */
export function useAngularRender<Target, Options>(
  render: AngularRender<Target, Options>,
  options: AngularRendererOptions = {},
): void {
  registerRenderer(angularRenderer(render, options) as Renderer, options)
}
