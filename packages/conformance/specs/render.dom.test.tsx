import { registerRenderer, resetRenderers } from '@harnessed-ts/core'
import { testingLibrary, useTestingLibrary } from '@harnessed-ts/dom'
import { render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { LoginForm } from '../fixture/components/LoginForm'
import { LoginFormHarness } from '../fixture/harnesses/LoginForm.harness'

/**
 * `Harness.render()` under the Testing Library adapter: one call renders a React
 * element, scopes the harness to the render's `baseElement`, and waits for the host.
 */
afterEach(resetRenderers)

describe('Harness.render with testingLibrary(render)', () => {
  it('renders an element and returns a harness bound to it', async () => {
    useTestingLibrary(render)
    const form = await LoginFormHarness.render(<LoginForm />)

    expect(await form.heading()).toBe('Sign in')
    await form.fillIn({ email: 'ada@example.com', password: 'guess' })
    expect(await form.values()).toMatchObject({ email: 'ada@example.com', password: 'guess' })
    await form.submitIt()
    expect(await form.status()).toBe('done')
  })

  it('passes props through the element', async () => {
    useTestingLibrary(render)
    const form = await LoginFormHarness.render(<LoginForm error="Wrong password" />)
    expect(await form.errorText()).toBe('Wrong password')
  })

  it('scopes each harness to its own render with scope: container', async () => {
    useTestingLibrary(render, { scope: 'container' })
    const first = await LoginFormHarness.render(<LoginForm error="first" />)
    const second = await LoginFormHarness.render(<LoginForm error="second" />)
    expect(await first.errorText()).toBe('first')
    expect(await second.errorText()).toBe('second')
  })

  it('picks a renderer by id when several are registered', async () => {
    registerRenderer(testingLibrary(render, { id: 'react' }))
    registerRenderer({
      id: 'other',
      render: () => Promise.reject(new Error('not this one')),
    })
    const form = await LoginFormHarness.render(<LoginForm />, { renderer: 'react' })
    expect(await form.heading()).toBe('Sign in')
  })

  it('fails, naming the host, when the element does not render it', async () => {
    useTestingLibrary(render)
    await expect(LoginFormHarness.render(<p>nothing</p>, { timeout: 100 })).rejects.toThrow(
      /did not appear within 100ms/,
    )
  })
})
