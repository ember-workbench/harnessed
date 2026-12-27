# Playwright

```bash
npm i -D @harnessed-ts/core @harnessed-ts/playwright
```

Build the env from the test's `page`. Playwright's own transform compiles
decorators, so there is nothing to add to its config:

```ts
import { pw } from '@harnessed-ts/playwright'
import '@harnessed-ts/playwright/matchers' // toBeAbsent, toBeSelected, toReadAs
import { expect, test } from '@playwright/test'

test('checks out', async ({ page }) => {
  const checkout = new CheckoutPage(pw(page))
  await checkout.goto({ token: 'abc' }) // resolved against the config's baseURL
  const confirmation = await checkout.placeOrder()
  await expect(confirmation.heading).toReadAs('Thanks!')
})
```

Queries become Locators, so waiting and strictness are Playwright's own. The driver enters frames,
cross-origin frames included, with `frameLocator()`. `isVisible()` is Playwright's layout check, and
answers at once. For a Gherkin suite, see [Gherkin](../storybook-and-bdd/gherkin.md). For a
backend-free suite, see [`createApiStubs`](../mocking/create-api-stubs.md).

**Should style:** run `npm i -D @harnessed-ts/should`. Then import `@harnessed-ts/should/register`
from the test file, or from the module that declares your fixtures. Every harness and target gets a
`.should`. Await each assertion:

```ts
await form.error.should.be.null() // expect(await form.error()).toBeNull()
await form.error.should.not.be.null()
await page.banner.should.be.absent() // a @ChildHarness, or form.self
```

See [Should assertions](../writing-harnesses/should-assertions.md).

**Mocking:** call `mock(pw(page))` from `@harnessed-ts/playwright/mock` before `goto()`. See
[Mocking APIs](../mocking/mocking-apis.md).

## Use an external Chromium browser

Pass `pw(hostedPage)` to your existing harness when a test needs a page in a dedicated
Chromium browser. Set `TEST_BROWSER_CDP` to the browser-level CDP endpoint. Keep credentialed
endpoints out of source control and logs.

For a local trial, start Chrome with `--remote-debugging-port=9222` and set
`--user-data-dir` to a separate test directory. Use `http://127.0.0.1:9222` as the endpoint.

Save this fixture as `hosted-test.ts`:

```ts
import { chromium, test as base, type Browser, type Page } from '@playwright/test'

export const test = base.extend<{ hostedPage: Page }>({
  hostedPage: async ({}, use) => {
    const endpoint = process.env.TEST_BROWSER_CDP
    if (!endpoint) throw new Error('Set TEST_BROWSER_CDP to a test browser endpoint')

    let browser: Browser
    try {
      browser = await chromium.connectOverCDP(endpoint, { timeout: 10000 })
    } catch {
      throw new Error('Could not attach to the test browser')
    }

    try {
      const context = await browser.newContext({ serviceWorkers: 'block' })
      try {
        await use(await context.newPage())
      } finally {
        await context.close()
      }
    } finally {
      await browser.close()
    }
  },
})
```

Import `test` from `./hosted-test` in your spec and pass `pw(hostedPage)` to the harness.
The fixture closes its test context and disconnects after each test.

The Chromium browser must be able to reach the app URL. A remote browser's loopback address
refers to the remote machine. For a backend-free test, fulfill the document with
`hostedPage.route()`. Install API mocks on `pw(hostedPage)` before navigating.
