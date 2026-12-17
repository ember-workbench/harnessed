# @harnessed-ts/playwright

Playwright driver for `@harnessed-ts/core`, plus two extras this setup earned:

- `createApiStubs` — **deprecated**, removed in the next minor: it is now built
  on `mock()` from `@harnessed-ts/playwright/mock`, which does the same under
  every runner. It fulfils API requests from an in-memory object, with a flag to
  hit the real backend instead.
- `withWorld` (`@harnessed-ts/playwright/bdd`) — **deprecated**, removed in the
  next minor: import it from `@harnessed-ts/gherkin/playwright-bdd`, beside the
  page registry and `{page}` parameter type. It adds a scenario-scoped bag for
  the pages a Gherkin scenario builds up.

```ts
import { pw } from '@harnessed-ts/playwright'
import '@harnessed-ts/playwright/matchers'

const form = new LoginFormHarness(pw(page))
```

**Mocking:** `import { mock, withMocks } from '@harnessed-ts/playwright/mock'` mocks through `page.route` and `page.routeWebSocket`; `withMocks(test)` adds a `mocks` fixture. See [Mocking APIs](https://github.com/ember-workbench/harnessed#mocking-apis).

**Design matching:** `import '@harnessed-ts/playwright/design'` adds `expect(card).toMatchDesign('ui/checkout.html#pay=declined')` and `card.should.matchDesign(…)`. Each `data-region` of the design must be in the same place, at the same size, with the same text, and its pixels may differ by at most 1%. The design, the screen and the diff go into the Playwright report. See [Design matching](https://ember-workbench.dev/harnessed/guide/writing-harnesses/design-matching.md).

Full guide, the cross-driver guarantees, and the API: the
[harnessed README](https://github.com/ember-workbench/harnessed#readme).

MIT © Joe Gaudet, Jay Seo
