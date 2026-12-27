# Ember

```bash
npm i -D @harnessed-ts/core @harnessed-ts/ember @harnessed-ts/qunit @harnessed-ts/should
npm i -D @testing-library/dom @testing-library/user-event
npm i -D @babel/plugin-proposal-decorators @babel/plugin-transform-typescript @babel/plugin-transform-class-static-block
```

Or copy the source of the driver and the QUnit assertions into your app, in place of
`@harnessed-ts/ember` and `@harnessed-ts/qunit`, so that you can change them
([Copy the source](../getting-started/copy.md)):

```bash
npx @harnessed-ts/cli add ember qunit
```

Add `@harnessed-ts/core/babel` to the app's Babel config (see
[Required setup](../getting-started/installation.md#required-setup)). Then build envs with
`ember()`. Queries resolve through the shared resolver. Clicks and fills go through
`@ember/test-helpers`. Keys, hover, focus and selects go through user-event, as in the Testing
Library driver. Every interaction returns once the app has settled.

```ts
// tests/test-helper.ts
import { render } from '@ember/test-helpers'
import { useEmberRender } from '@harnessed-ts/ember'
import { install } from '@harnessed-ts/qunit'
import '@harnessed-ts/should/register'
install(QUnit)
useEmberRender(render) // for LoginFormHarness.render(<template>…</template>)

// a rendering test, in one call
const form = await LoginFormHarness.render(<template><LoginForm /></template>)

// the same rendering test, in two steps
await render(<template><LoginForm /></template>)
const form = new LoginFormHarness(ember())
await form.signInAs('ada@example.com', 'hunter2')
await form.error.should.be.null()

// an application test: goto() drives the router
const checkout = new CheckoutPage(ember())
await checkout.goto({ token })
```

| Runner              | How                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ember-qunit         | as above; `assert.harness(x)` from `@harnessed-ts/qunit`                                                                                                                                                                                                                                                                                                                              |
| ember-exam          | use ember-exam's `start` in `test-helper` as usual; harnesses keep no state between tests                                                                                                                                                                                                                                                                                             |
| Vitest browser mode | [`ember-vitest`](https://github.com/NullVoxPopuli/ember-vitest)'s `renderingTest` / `applicationTest`, describe/it, and `chai.use(harnessedChai)` from `@harnessed-ts/chai`. An app built with Embroider needs two Vitest workarounds — see [`test-apps/ember-vite/vitest.config.mts`](https://github.com/ember-workbench/harnessed/blob/main/test-apps/ember-vite/vitest.config.mts) |
| ember-mocha         | not supported: its last release depends on `@ember/test-helpers` 1.x. For BDD-style Ember tests, use Vitest browser mode as above                                                                                                                                                                                                                                                     |

Classic and Embroider + Vite builds, Ember 5.12 and later.

**Should style**, under ember-qunit, ember-exam and Vitest browser mode alike: run
`npm i -D @harnessed-ts/should`. Then import `@harnessed-ts/should/register` in
`tests/test-helper.ts`, beside `install(QUnit)`.

A failed assertion throws an error. QUnit and Vitest both report the error as a failure. Under
QUnit, `install(QUnit)` also counts each passed check as an assertion. So a test that has only
`.should` checks obeys QUnit's rule that a test makes at least one assertion. A test that calls
`assert.expect(n)` keeps its own count:

```ts
await form.errorText.should.be.null()
await form.should.not.be.absent()
```

See [Should assertions](../writing-harnesses/should-assertions.md).

Where Ember differs from the other drivers:

- **Queries start at the test's root element** (`#ember-testing`), for scoped and `{ global: true }`
  fields alike. They do not start at `document.body`, which also holds QUnit's report. Render
  portals (`{{in-element}}`, modal containers) inside the root element, or pass `ember({ root })`.
- **`isVisible()` is a layout check**, as in a browser driver: the tests run in a
  real browser.
- **The URL members need a router.** `goto()` works in application tests. In a rendering test, and
  before an application test's first visit, `currentUrl` and `assertPathname()` refuse at once. They
  do not read as `/`.

**Mocking:** use `setupMocks(hooks)` and `mock(ember())` from `@harnessed-ts/ember/mock`. This mock
is a layer over Mirage, so Mirage still gets each request that no mock answers. See
[Mocking APIs](../mocking/mocking-apis.md).
