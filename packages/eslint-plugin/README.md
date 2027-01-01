# @harnessed-ts/eslint-plugin

Eleven rules that turn the harness authoring conventions into a gate. Harnesses
speak in behaviours, never in the vocabulary of a test runner or the DOM, so a
new variant of the app needs new harnesses, not new tests.

```js
import harnessed from '@harnessed-ts/eslint-plugin'
export default [harnessed.configs.recommended] // or .strict
```

ESLint 8.57 with a legacy `.eslintrc` takes the eslintrc configs instead, with
the rules named under `@harnessed-ts/`:

```json
{ "extends": ["plugin:@harnessed-ts/legacy-recommended"] }
```

- `no-page-or-screen-in-harness` — the one violation that silently destroys the
  abstraction. Exempts a page's `waitForReady()`.
- `require-host` — a concrete harness or page with no `@Harness({ host })`
- `require-wait-for-ready` — a page with a missing or empty readiness check
- `no-reach-through-cast` — `(harness as unknown as { page }).page`
- `no-raw-locator-in-test` — a raw runner or DOM query in a test where a harness
  should be used: `page.locator`/`getBy*`/`$`, Testing Library's `screen.*`,
  `within`, and `fireEvent`, `cy.get`/`cy.contains`/`cy.xpath`, Ember's
  `find` and selector-string actions, WebdriverIO's `$`/`$$`, TestCafe
  `Selector(…)`, Nightwatch's `browser.element(…)`/`browser.element.find*` and
  selector-string commands, Angular's `nativeElement.querySelector` and
  `By.css`, Vue Test Utils' `wrapper.find`/`findAll`/`get`,
  `document.querySelector`. It looks in `tests/`, `test/`, `e2e/`, `cypress/`,
  `nightwatch/` and `__tests__/` (`testDirs` changes that; a project that keeps
  specs beside its components, as Angular's does, lists `src`). Storybook stories
  files (`*.stories.*`, Ember's `.gjs` and `.gts` included) count as tests
  wherever they live: `canvas.getBy*`, `within` from `storybook/test`, and
  `canvasElement.querySelector`
- `no-runner-import-in-harness` — a harness importing a runner or a driver, or
  using `document`, `window`, `cy`, `browser`, `$`, or `$$`. Only `@harnessed-ts/core`,
  `@harnessed-ts/page`, and `@harnessed-ts/route` are allowed from the harnessed
  scope, so a new driver is covered without a rule change. Exempts a page's
  `waitForReady()`; `allow` takes exceptions.
- `harness-public-surface` — a public element field, or a public method that
  returns a `Query`, locator, or element, or takes a selector in. A
  `@ChildHarness` may stay public: it is a harness.
- `behavioural-method-names` — a public harness method named for a mechanic
  (`clickSubmit`, `fillEmail`) or a DOM noun (`submitButton`) instead of intent.
  A warning in both configs; `verbs`, `nouns`, and `allow` tune it.
- `no-component-harness-in-test` — a test constructing a component harness
  directly instead of entering through a page. Runtime-agnostic: `testFiles`
  globs default to `*.spec.*`, `*.test.*`, `*.cy.*`, `*.steps.*`, and `steps/`;
  a file that calls `render()` or `mount()` is exempt. `strict` only.
- `no-raw-intercept` — a runner's own request interception in a test where
  `mock(env)` from `@harnessed-ts/mock` should be used: Playwright's
  `page.route`/`routeWebSocket`/`routeFromHAR`, `cy.intercept`, Puppeteer's
  `setRequestInterception`, WebdriverIO's `browser.mock`, TestCafe's
  `RequestMock`, MSW's `setupServer`/`setupWorker`. A warning in `recommended`,
  an error in `strict`.
- `await-mock-install` — a floating `.reply()`, `.use()`, `.fromHar()` or
  `graphql.query()` on a harnessed mock. They resolve once the runner is
  intercepting; left unawaited, a request fired straight after can go
  unanswered. Only chains that start at `mock(…)`, a variable holding one, or
  something named `mocks` are checked, so `nock(…).get(…).reply(…)` is left alone.
- `await-should` — a floating terminal on a `@harnessed-ts/should` chain, such as
  `form.error.should.be.null()`. Every terminal returns a promise, so an
  un-awaited one cannot fail the test. A chain that ends in a word or a flag,
  such as `await form.error.should.not`, checks nothing, and is reported too. Only a `should` that is chained on is
  checked, so Cypress's `cy.get(…).should('be.visible')` is left alone.
  `strict` only: Chai's should interface (`res.body.should.have.property('id')`)
  reads the same and is synchronous.

Full guide, the cross-driver guarantees, and the API: the
[harnessed README](https://github.com/ember-workbench/harnessed#readme).

MIT © Joe Gaudet, Jay Seo
