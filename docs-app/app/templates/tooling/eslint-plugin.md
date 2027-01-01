# ESLint plugin

**`@harnessed-ts/eslint-plugin`** turns the authoring rules into a gate. Harness methods name
behaviours. They never use the terms of a test runner or the DOM. Tests depend only on the public
methods of harnesses and pages. So a new variant of the app (for example, a native build) needs new
harnesses, not new tests.

```js
import harnessed from '@harnessed-ts/eslint-plugin'
export default [harnessed.configs.recommended]
```

ESLint 8.57 with a legacy `.eslintrc` also works. The eslintrc configs are `legacy-recommended` and
`legacy-strict`. The rule names start with `@harnessed-ts/`:

```json
{
  "extends": ["plugin:@harnessed-ts/legacy-recommended"]
}
```

or one rule at a time:

```json
{
  "plugins": ["@harnessed-ts"],
  "rules": { "@harnessed-ts/no-raw-locator-in-test": "error" }
}
```

| Rule                           | Catches                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `no-page-or-screen-in-harness` | a harness that uses the driver's own query API: `this.page`, a bare `page`'s queries (Puppeteer's `page.$`, Vitest browser's `page.getByRole`), `screen`, `cy.get`, Ember's `find`, WebdriverIO's `$`, TestCafe's `Selector`. This drops the scope chain, and it leaks the coupling that the harness exists to contain. Exempts a page's `waitForReady()`.                                                                                                                                                                                                                                                                                             |
| `require-host`                 | a concrete harness or page with no `@Harness({ host })`. Without the rule, it throws at runtime in the test that runs first                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `require-wait-for-ready`       | a page with a missing or empty `waitForReady()`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `no-reach-through-cast`        | `(harness as unknown as { page }).page`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `no-raw-locator-in-test`       | a raw query in a test that must go through a harness: `page.getByRole(…)`, `screen.getByText(…)`, Puppeteer's `page.$(…)`, `cy.get(…)` or `cy.xpath(…)`, Ember's `find(…)` or `click('.selector')`, `this.element.querySelector(…)`, WebdriverIO's `$(…)`, TestCafe's `Selector(…)`, any member of Testing Library's `screen` or `fireEvent`, its `within(…)`, `document.querySelector(…)` (a warning in `recommended`, an error in `strict`). The rule resolves bare names (`find`, `$`, `Selector`, `screen`, `within`) through scope and matches them by import source. So it ignores lodash's `find`, jQuery's `$`, or a test's own `screen` page. |
| `no-runner-import-in-harness`  | a harness that imports a runner or driver (for example `@playwright/test`, `cypress`, `@testing-library/*`, `vitest` or any `@harnessed-ts` driver), or uses `document`/`window`/`cy`/`browser`/`$`/`$$`. Exempts a page's `waitForReady()`. `allow` takes exceptions                                                                                                                                                                                                                                                                                                                                                                                  |
| `harness-public-surface`       | a public element field, or a public method that returns a `Query`/locator/element/selector or takes a selector in. A `@ChildHarness` can stay public, because it is a harness                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `behavioural-method-names`     | a public harness method named for a mechanic (`clickSubmit`, `fillEmail`) or a DOM noun (`submitButton`, `rowLocator`) instead of intent. A warning, because it judges names. `verbs`, `nouns`, and `allow` tune it                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `no-component-harness-in-test` | a test that constructs a component harness directly, and does not enter through a page. Runtime-agnostic (`testFiles` globs). Exempts a file that renders the component itself. `strict` only.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `no-raw-intercept`             | a runner's own interception in a test: `page.route`, `cy.intercept`, `setRequestInterception`, `browser.mock`, `RequestMock()`, MSW's `setupServer`. Use `mock(env)` instead (a warning in `recommended`, an error in `strict`)                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `await-should`                 | a floating terminal on a `@harnessed-ts/should` chain, such as `form.error.should.be.null()`. If it is not awaited, it cannot fail the test. The rule also finds a chain with no assertion at its end, such as `await form.error.should.not`. The rule ignores Cypress's `cy.get(…).should('…')`. `strict` only, because Chai's synchronous should reads the same                                                                                                                                                                                                                                                                                      |
| `await-mock-install`           | a floating `.reply()`, `.use()` or `graphql.query()` on a harnessed mock. If it is not awaited, a request sent right after it can go unanswered                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

**`@harnessed-ts/claude`** installs the authoring conventions for coding agents:

```bash
npm i -D @harnessed-ts/claude && npx @harnessed-ts/claude install
```

It writes `.claude/skills/harness/`, `.claude/rules/harness.md`, and
`.claude/rules/harness-tests.md` (path-scoped to harnesses and to tests). It generates the
file-placement table from your repo's actual layout. It creates `harnessed.config.ts` if the file is
missing.

It also detects the test runners that the repo uses. It reads the dependencies and config files of
the root and of every workspace package. It can detect Ember, Cypress, WebdriverIO, TestCafe,
Puppeteer, Playwright, Vitest browser mode, Testing Library and Gherkin. It documents only the
runners that it finds. For each runner, it shows how a test builds the env and asserts, with a
worked example. For Gherkin, it gives one example for each adapter.

Pass `--runners cypress,gherkin` to choose the runners yourself. If you run the command again, it
refreshes the docs. It also removes the examples of runners that the repo no longer uses. It does
not change your config.
