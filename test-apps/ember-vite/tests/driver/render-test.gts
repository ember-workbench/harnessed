import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { registeredRenderers } from '@harnessed-ts/core'
import LoginForm from 'test-app-ember-vite/components/fixture/login-form'
import { LoginFormHarness } from '../harness/login-form.harness'

/**
 * `Harness.render()` under the ember renderer: one call renders a `<template>`,
 * settles, waits for the host and returns a bound harness.
 */
module('Ember driver | Harness.render', function (hooks) {
  setupRenderingTest(hooks)

  test('the test helper registers the ember renderer', function (assert) {
    assert.true(registeredRenderers().includes('ember'))
  })

  test('renders a template and returns a harness bound to it', async function (assert) {
    const form = await LoginFormHarness.render(<template><LoginForm /></template>)

    assert.strictEqual(await form.count(), 1)
    assert.strictEqual(await form.button.text(), 'Sign in')
    await form.signInAs('ada@example.com')
    assert.strictEqual(await form.button.text(), 'Signed in')
  })

  test('passes arguments through the template closure', async function (assert) {
    const error = 'Wrong password'
    const form = await LoginFormHarness.render(<template><LoginForm @error={{error}} /></template>)

    assert.strictEqual(await form.error.text(), 'Wrong password')
  })

  test('fails, naming the host, when the template does not render it', async function (assert) {
    await assert.rejects(
      LoginFormHarness.render(<template><p>nothing here</p></template>, { timeout: 100 }),
      /host \(testId\(login-form\)\) did not appear within 100ms/,
    )
  })
})
