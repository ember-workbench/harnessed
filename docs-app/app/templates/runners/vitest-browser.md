# Vitest browser mode

```bash
npm i -D @harnessed-ts/core @harnessed-ts/vitest-browser @harnessed-ts/should @testing-library/dom
npm i -D @vitest/browser-playwright vitest-browser-react   # or your provider and renderer
```

The test runs in the browser beside your components. So harnesses resolve in the page with the same
resolver as the dom driver. They act through the provider's `userEvent`: Playwright's click, fill
and select, with real events.

```ts
// vitest.config.ts
export default defineConfig({
  plugins: [harnessedDecorators(), react()],
  test: {
    browser: { enabled: true, provider: playwright(), instances: [{ browser: 'chromium' }] },
  },
})
```

```tsx
import { vitestBrowser } from '@harnessed-ts/vitest-browser'
import '@harnessed-ts/vitest-browser/matchers'
import '@harnessed-ts/should/register' // once, in the test setup file
import { render } from 'vitest-browser-react'

await render(<LoginForm />)
const form = new LoginFormHarness(vitestBrowser())
await form.signInAs('ada@example.com', 'hunter2')
await form.error.should.be.null()
```

To render and construct in one call, register the renderer once in the setup file. See
[Render a harness](../writing-harnesses/rendering.md).

```tsx
import { useVitestBrowserRender } from '@harnessed-ts/vitest-browser'
import { render } from 'vitest-browser-react'

useVitestBrowserRender(render)
const form = await LoginFormHarness.render(<LoginForm />)
```

`vitestBrowser({ container })` scopes queries to one tree. The default is `document.body`, where
portals land.

Differences from the dom driver:

- **`isVisible()`** is Playwright's layout check: a non-empty box that `visibility`
  does not hide. `opacity: 0` reads as visible here and hidden under jsdom.
- **Actions wait for actionability**, as Playwright's do. A click on a disabled or hidden element
  waits, then fails. It does not act at once.
- **Frames need the Playwright provider.** The driver reaches a framed element through
  `page.frameLocator()`. Only that provider implements this method.
- **No navigation.** This is component testing, as with the dom driver. The driver refuses a page's
  `goto()` and URL members. `urlFor()` still works.
- The driver adds one locator method, `harnessedSelector`, through `locators.extend`, to chain into
  frames. It is not for use in tests.

**Should style:** run `npm i -D @harnessed-ts/should`. Then import `@harnessed-ts/should/register`
from your Vitest setup file. Every harness and target gets a `.should`. Await each assertion:

```ts
await form.error.should.be.null() // expect(await form.error()).toBeNull()
await form.error.should.not.be.null()
await page.banner.should.be.absent() // a @ChildHarness, or form.self
```

See [Should assertions](../writing-harnesses/should-assertions.md).

**Mocking:** call `mock(vitestBrowser())` from `@harnessed-ts/vitest-browser/mock` before `render`.
See [Mocking APIs](../mocking/mocking-apis.md).
