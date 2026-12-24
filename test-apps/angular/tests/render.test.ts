import { inputBinding } from '@angular/core'
import { resetRenderers } from '@harnessed-ts/core'
import { useAngularRender } from '@harnessed-ts/angular'
import { render } from '@testing-library/angular/zoneless'
import { afterEach, describe, expect, it } from 'vitest'
import { Greeting } from '../src/app/boundary/greeting'
import { GreetingHarness } from '../src/app/boundary/greeting.harness'

/**
 * `Harness.render()` under the Angular adapter: the component and Testing
 * Library's render options go in, a harness bound to the fixture comes out.
 */
afterEach(resetRenderers)

describe('Harness.render with useAngularRender(render)', () => {
  it('renders a component with its inputs and returns a bound harness', async () => {
    useAngularRender(render)
    const greeting = await GreetingHarness.render(Greeting, {
      renderOptions: {
        bindings: [inputBinding('name', () => 'Ada')],
        waitForStableOnRender: true,
      },
    })
    expect(await greeting.heading()).toBe('Hello, Ada')
  })
})
