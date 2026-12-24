# Cypress

```bash
npm i -D @harnessed-ts/core @harnessed-ts/cypress @harnessed-ts/should \
  @testing-library/dom @testing-library/user-event
```

Register the commands and the should assertions in your support file
(`cypress/support/e2e.ts`, or `component.ts` for component tests). Import the should assertions
after the commands:

```ts
import '@harnessed-ts/cypress/support'
import '@harnessed-ts/should/register' // adds .should to every harness
```

Cypress enqueues commands and does not await them. A promise cannot enqueue a command. So a harness
runs inside a single command, as ordinary promises against the application under test:

```ts
it('signs in', () => {
  cy.visitPage(LoginPage) // cy.visit(page.urlFor()), then waits for expectReady()
  cy.harness(LoginFormHarness, async form => {
    await form.fillIn({ email: 'ada@example.com', password: 'hopper' })
    await form.submitIt()
    await form.should.readAs(/Welcome/)
  })
})
```

- `cy.harness(Cls, fn?, options?)` constructs the harness and awaits `fn`. It yields the value that
  the callback resolves to. Without `fn`, it yields the harness. When `fn` resolves nothing, the
  previous subject passes through, as with `cy.then` (`undefined` at the start of a chain).
  `cy.harnessEnv(env => …)` gives you the env, so you can build several harnesses at once. The
  command log shows each harness action.
- `options.timeout` covers the whole callback. It defaults to four times
  `defaultTimeout`, since one flow is several waits in a row.
- Inside the callback, use only `await` and harness methods. Never use `cy.*`.
- `cy.visitPage(Page, params?)` is the Cypress-native way in. In e2e tests, `page.goto()` also works
  inside the callback. It resolves a relative URL against `baseUrl` (or, without one, against the
  page that the AUT is on). In component tests it refuses, because the spec frame is the page.
- Component tests: `cy.mount(<LoginForm />)`, then `cy.harness(LoginFormHarness, …)`.
  Mount with `cypress/react`. If you compile your own harnesses, add
  `harnessedDecorators()` from `@harnessed-ts/core/vite` to the dev server's Vite
  config.

**Differences under Cypress:**

- **Interactions** are `@testing-library/user-event` events by default:
  synthetic, with `isTrusted` false, in every browser.
- **Trusted input.** Pass `{ realEvents: true }` to get real browser input through the Chrome
  DevTools Protocol. This covers click, hover, fill, clear, check and press. It needs a
  Chromium-family browser (Chrome, Edge or Electron). In other browsers, the driver refuses it by
  name. As under Playwright, `fill` sets the value of a date, time, datetime-local, month, week,
  color or range input directly. It then fires `input` and `change`, because these inputs take no
  typing.
- **`selectOption` under `realEvents`** still goes through user-event, because
  CDP input cannot operate a native `<select>` popup.
- **`press` under `realEvents`** takes single characters and the named keys (for example Enter, Tab
  and the arrows), not chords.
- **`isVisible()`** uses the shared layout rule, as under Playwright: a non-empty box that
  `visibility` does not hide. The rule judges a `display: contents` node by what it contains.
  Content inside a hidden frame counts as hidden. An `opacity: 0` node counts as visible.
- **Frames**: the driver enters a frame only when the frame is same-origin, as under the dom driver.

**Should style:** assert inside the `cy.harness` callback, like any harness call:

```ts
cy.harness(LoginFormHarness, async form => {
  await form.submitIt()
  await form.error.should.not.be.null()
  await form.should.not.be.absent()
})
```

Under Cypress, a should assertion **retries**, as Cypress's own `.should` does. It reads again until
it passes or `defaultTimeout` runs out. Then it reports the last reading. The support file turns on
this behaviour with `retryAssertions`. See
[Should assertions](../writing-harnesses/should-assertions.md).

**Chai style:** Cypress bundles Chai. To assert with Chai instead, run
`npm i -D @harnessed-ts/chai` and add the harness assertions in the support file:

```ts
import { harnessedChai } from '@harnessed-ts/chai'

chai.use(harnessedChai) // adds absent, selected, readAs
```

**Mocking:** add `import '@harnessed-ts/cypress/mock'` to the support file. Then use
`cy.mock(api => …)`. See [Mocking APIs](../mocking/mocking-apis.md).
