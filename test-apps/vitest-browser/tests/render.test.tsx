import { resetRenderers } from '@harnessed-ts/core'
import { useVitestBrowserRender } from '@harnessed-ts/vitest-browser'
import { LoginForm } from '@harnessed-ts/conformance/fixture'
import { LoginFormHarness } from '@harnessed-ts/conformance'
import { cleanup, render } from 'vitest-browser-react/pure'
import { afterEach, describe, expect, it } from 'vitest'

afterEach(async () => {
  await cleanup()
  resetRenderers()
})

/** `Harness.render()` under Vitest browser mode, in a real browser. */
describe('Harness.render with useVitestBrowserRender(render)', () => {
  it('renders an element and returns a harness bound to it', async () => {
    useVitestBrowserRender(render)
    const form = await LoginFormHarness.render(<LoginForm error="Wrong password" />)

    expect(await form.heading()).toBe('Sign in')
    expect(await form.errorText()).toBe('Wrong password')
  })
})
