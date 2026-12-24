import { registerRenderer } from '@harnessed-ts/core'
import type { RegisterRendererOptions, Renderer } from '@harnessed-ts/core'
import { userEvent } from '@testing-library/user-event'
import type { UserEvent } from '@testing-library/user-event'
import { dom } from './env'
import type { DomEnv } from './env'

/**
 * The part of a Testing Library `render` result this adapter reads. React, Vue,
 * Solid, Svelte and Preact all return it.
 */
export interface TestingLibraryRenderResult {
  readonly baseElement: Element
  readonly container?: Element
}

/** Any Testing Library `render`: `@testing-library/react`, `/vue`, `/svelte`, `/solid`. */
export type TestingLibraryRender<Target, Options> = (
  target: Target,
  options?: Options,
) => TestingLibraryRenderResult | Promise<TestingLibraryRenderResult>

export interface TestingLibraryRendererOptions extends RegisterRendererOptions {
  /** The renderer id. Default `testing-library`. Name it for the framework, e.g. `react`. */
  id?: string
  /** Builds the `user` each render gets. Default `() => userEvent.setup()`. */
  user?: () => UserEvent
  /**
   * Where the harness's queries start. `baseElement` (the default, usually
   * `document.body`) also finds portals. `container` scopes each harness to its
   * own render, so two renders in one test do not see each other.
   */
  scope?: 'baseElement' | 'container'
  /** Passed to `dom()`: awaited after every interaction. */
  afterAction?: () => Promise<void>
}

/**
 * Wraps a Testing Library `render` as a harnessed renderer. Build one in the test
 * setup and register it:
 *
 * ```ts
 * import { render } from '@testing-library/react'
 * import { registerRenderer } from '@harnessed-ts/core'
 * import { testingLibrary } from '@harnessed-ts/dom'
 *
 * registerRenderer(testingLibrary(render))
 * ```
 *
 * Then `await LoginFormHarness.render(<LoginForm />)` renders, and scopes the
 * harness to the render's `baseElement`, as `dom({ container: baseElement })` does.
 * Cleanup stays with Testing Library.
 */
export function testingLibrary<Target, Options>(
  render: TestingLibraryRender<Target, Options>,
  {
    id = 'testing-library',
    user = () => userEvent.setup(),
    scope = 'baseElement',
    afterAction,
  }: TestingLibraryRendererOptions = {},
): Renderer<Target, Options, DomEnv> {
  return {
    id,
    async render(target, options) {
      const result = await render(target, options)
      const root =
        scope === 'container' ? (result.container ?? result.baseElement) : result.baseElement
      return {
        env: dom({
          user: user(),
          container: root as HTMLElement,
          ...(afterAction === undefined ? {} : { afterAction }),
        }),
      }
    },
  }
}

/** `testingLibrary()` and `registerRenderer()` in one call. */
export function useTestingLibrary<Target, Options>(
  render: TestingLibraryRender<Target, Options>,
  options: TestingLibraryRendererOptions = {},
): void {
  registerRenderer(testingLibrary(render, options) as Renderer, options)
}
