# Packages

| Package                        | What                                                                                                                                                                                                                                |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@harnessed-ts/core`           | `Query`, `Selector`, `ComponentHarness`, the decorators, the driver registry, `configure()`, the Vite plugin, matcher implementations                                                                                               |
| `@harnessed-ts/dom`            | Testing Library driver + matchers. No React dependency                                                                                                                                                                              |
| `@harnessed-ts/resolve`        | the shared selector resolver, plus an injectable build for remote drivers. A driver author's dependency                                                                                                                             |
| `@harnessed-ts/playwright`     | Playwright driver + matchers, `withMocks`, and the deprecated `createApiStubs` and `withWorld`                                                                                                                                      |
| `@harnessed-ts/ember`          | Ember driver over `@ember/test-helpers`: rendering and application tests                                                                                                                                                            |
| `@harnessed-ts/vitest-browser` | Vitest browser mode driver + matchers: in-page resolution, provider-native events                                                                                                                                                   |
| `@harnessed-ts/puppeteer`      | Puppeteer driver + matchers over the injected resolver; cross-origin frames                                                                                                                                                         |
| `@harnessed-ts/webdriverio`    | WebdriverIO driver + matchers over the injected resolver; BiDi and Classic, cross-origin frames                                                                                                                                     |
| `@harnessed-ts/cypress`        | Cypress driver: the `cy.harness` bridge and `cy.visitPage`, e2e and component testing                                                                                                                                               |
| `@harnessed-ts/testcafe`       | TestCafe driver over the injected resolver                                                                                                                                                                                          |
| `@harnessed-ts/nightwatch`     | Nightwatch driver over the injected resolver; Nightwatch and Mocha runners, component testing, cross-origin frames                                                                                                                  |
| `@harnessed-ts/angular`        | Angular driver: every action settles at `whenStable()`; TestBed fixtures or a bootstrapped app, router navigation                                                                                                                   |
| `@harnessed-ts/storybook`      | `harnessed()` for Storybook's preview: a harness in every play function, each method a step, the matchers on its `expect`. `StoryPage` opens stories as fixtures. `/ember` renders Ember stories and settles after each interaction |
| `@harnessed-ts/gherkin`        | Gherkin: a scenario-scoped world, a typed page registry and `{page}`. Adapters for playwright-bdd, cucumber-js, Cypress cucumber, ember-cli-yadda and Nightwatch                                                                    |
| `@harnessed-ts/qunit`          | `assert.harness(x)` checks for QUnit and ember-qunit                                                                                                                                                                                |
| `@harnessed-ts/should`         | `await form.error.should.be.null()` should-style assertions for every runner; `/bdd` adds Chai's full BDD vocabulary                                                                                                                |
| `@harnessed-ts/chai`           | `expect(x).to.be.absent` and the other harness assertions for Chai: Mocha, Cypress, WebdriverIO                                                                                                                                     |
| `@harnessed-ts/page`           | `PageHarness`                                                                                                                                                                                                                       |
| `@harnessed-ts/mock`           | API mocking: the handler model, response builders, API harnesses, factories, OpenAPI and GraphQL validation, HAR, MSW import. Each driver's `/mock` entry registers its transport                                                   |
| `@harnessed-ts/route`          | deprecated: re-exports `PageHarness` as `RouteHarness` for one release                                                                                                                                                              |
| `@harnessed-ts/eslint-plugin`  | the eleven rules in [ESLint plugin](eslint-plugin.md)                                                                                                                                                                               |
| `@harnessed-ts/claude`         | authoring skill, rules, templates, and the install CLI                                                                                                                                                                              |
| `@harnessed-ts/cli`            | copies the source of the Ember driver, its mock and the QUnit and Chai assertions into an Ember app (`npx @harnessed-ts/cli add ember`), as shadcn/ui does                                                                          |

## Extras in `@harnessed-ts/playwright`

**`createApiStubs`** is deprecated, and the next minor version removes it. It now runs on
[`mock()`](../mocking/mocking-apis.md), which does the same under every runner. The stubs fulfil API
requests from an in-memory object, so a browser suite runs with no backend. A flag sends all
requests to the real backend instead.

**`withMocks(test)`** (from `@harnessed-ts/playwright/mock`) adds a `mocks` fixture. This fixture is
the page's mock, and it ends after the test.

**`withWorld`** (from `@harnessed-ts/playwright/bdd`) is deprecated. It moved to
`@harnessed-ts/gherkin/playwright-bdd`. See [Gherkin](../storybook-and-bdd/gherkin.md).

## Related libraries

These Ember libraries ship harnesses of their own for what they render:

- [Formwright](https://ember-workbench.dev/ember-formwright/): `@ember-formwright/test-support` has a
  harness for every form and field.
- [Joinery](https://ember-workbench.dev/ember-joinery/): `@ember-joinery/test-support` has a harness for
  every component and primitive.
