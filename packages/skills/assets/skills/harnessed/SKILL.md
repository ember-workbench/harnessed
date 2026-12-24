---
name: harnessed
description: Write tests that drive components and pages through Harnessed harnesses and assert with the @harnessed-ts/should matchers, under Ember, Testing Library, Playwright and the other drivers. Use when you write or change a component, integration, acceptance or end-to-end test, or a test sample in a guide or README.
---

# Harnessed

A harness is a class that drives a component as a person does, through methods named for what
the component does. A page is a harness for a screen. The test calls the methods of the harness
and does not know the markup. The same harness runs under each driver.

Guide: https://ember-workbench.dev/harnessed/guide/

To write a new harness or page, install the authoring skill and its templates:

```bash
npx @harnessed-ts/claude install
```

## Install

Ember, with QUnit:

```bash
npm i -D @harnessed-ts/core @harnessed-ts/ember @harnessed-ts/qunit @harnessed-ts/should
```

```ts
// tests/test-helper.ts
import { install } from '@harnessed-ts/qunit'
import '@harnessed-ts/should/register'
install(QUnit)
```

Import `@harnessed-ts/should/register` one time, in the test setup file. Then each harness and
each target has `.should`. See https://ember-workbench.dev/harnessed/guide/frameworks/ember and
https://ember-workbench.dev/harnessed/guide/getting-started/installation.

## Build the env with the driver of the runner

A test imports a driver only to build the env. Then it makes harnesses and pages.

| Runner          | Driver                                     |
| --------------- | ------------------------------------------ |
| Ember (QUnit)   | `ember()` from `@harnessed-ts/ember`       |
| Testing Library | `dom({ user })` from `@harnessed-ts/dom`   |
| Playwright      | `pw(page)` from `@harnessed-ts/playwright` |

```gts
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'

await render(<template><LoginForm /></template>)
const form = new LoginFormHarness(ember())
await form.signInAs('ada@example.com', 'hunter2')
await form.error.should.be.null()
```

```ts
import { pw } from '@harnessed-ts/playwright'

const checkout = new CheckoutPage(pw(page))
await checkout.goto({ token: 'abc' })
const confirmation = await checkout.placeOrder()
await confirmation.heading.should.readAs('Thanks!')
```

Other runners (Cypress, WebdriverIO, Vitest browser mode, node:test and more):
https://ember-workbench.dev/harnessed/guide/getting-started/support-matrix.

## Assert with should

```ts
await form.error.should.be.null() // calls error() when the check runs
await grid.labelAt(1).should.equal('Medium') // call a method with arguments first
await page.banner.should.be.absent() // a @ChildHarness, or form.self
await form.should.not.be.absent() // the host of the harness
```

- Await each assertion. An assertion that you do not await can not fail the test. The
  `harnessed/await-should` rule of `@harnessed-ts/eslint-plugin` finds a missing `await`.
- A terminal is always a call: `be.null()`, not `be.null`.
- Do not assert on an action. `form.submit.should…` submits again on each retry.
- Use the called form (`form.attempts().should.equal(3)`) when you want the type check.
- The words: `equal`, `eql`, `match`, `include`, `above`, `below`, `length`, `null()`,
  `true()`, `false()`, and on targets `absent()`, `selected()`, `readAs(x)`.
- With `retryAssertions` on, a check reads again until it passes or the time runs out.

See https://ember-workbench.dev/harnessed/guide/writing-harnesses/should-assertions.

## Compare a screen with its design (Playwright)

```ts
import '@harnessed-ts/playwright/design'

await card.should.matchDesign('ui/checkout.html#pay=declined', { mask: ['orderNumber'] })
await card.should.be.inState('declined')
```

- The design is an HTML page with `data-region` parts. Each region must be in the same place, at
  the same size, with the same text. Its pixels may differ by at most 1%.
- Mask a region whose text changes in each run (a date, a number). Do not raise the threshold to
  make a test pass: correct the screen, or correct the design.
- When the app has no `data-region`, map the region to a child harness: `{ regions: { notice: card.notice } }`.

See https://ember-workbench.dev/harnessed/guide/writing-harnesses/design-matching.

## Rules for a test

- If a component has a harness, use it. Do not use `find`, `click`, `fillIn`, `querySelector`, qunit-dom, `screen.getByRole` or `page.locator` for something that a harness covers.
- If the harness does not have a method that you need, add a public method to the harness. Do not
  work around it.
- A test enters through a page. Make a component harness directly only in a test that renders the
  component itself.
- Do not cast a harness to reach a protected member.
- Mock the backend with `mock(env)` (`@harnessed-ts/mock`, or `@harnessed-ts/ember/mock` and
  `@harnessed-ts/playwright/mock`), not with the interception of the runner. Set the mocks before
  the page loads. See https://ember-workbench.dev/harnessed/guide/mocking/mocking-apis.
- Plain logic with no UI can use the assertions of the test runner.

## Workbench rules

- **Tests:** each component, integration and acceptance test, and each test sample in a guide or
  README, uses a harness and the `.should` matchers.
- **Demo UI:** a demo, a story or a guide example uses the components of Joinery
  (`@ember-joinery/ember`), not a raw `<button>`, `<input>`, `<select>` or `<table>`. Its tests
  use the Joinery harnesses.
- **Closed sets:** a closed set of string values in Ember code is a Real Enums class from
  `@real-enums/core`, not a string union.
