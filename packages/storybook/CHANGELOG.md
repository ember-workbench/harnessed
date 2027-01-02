# @harnessed-ts/storybook

## 0.15.0

### Patch Changes

- 584111e: Publish through the Ember Workbench release kit (OIDC trusted publishing).
- 57fc762: A step label hides a secret argument in more cases: next to a parameter with a default value or a
  destructured parameter, in a rest parameter, and in an arrow function without parentheses. An
  argument that JSON cannot hold, such as a bigint or a circular object, does not fail the step.
- Updated dependencies [b670a00]
- Updated dependencies [2f78fb5]
- Updated dependencies [b5f6498]
- Updated dependencies [584111e]
  - @harnessed-ts/dom@0.15.0
  - @harnessed-ts/core@0.15.0
  - @harnessed-ts/page@0.15.0
  - @harnessed-ts/mock@0.15.0

## 0.14.0

### Patch Changes

- 2bddb93: Publish through OIDC trusted publishing only, with the Ember Workbench release kit. Each version from this release on has npm provenance.
- Updated dependencies [2bddb93]
  - @harnessed-ts/core@0.14.0
  - @harnessed-ts/dom@0.14.0
  - @harnessed-ts/mock@0.14.0
  - @harnessed-ts/page@0.14.0

## 0.13.2

### Patch Changes

- Updated dependencies [49d7f1c]
  - @harnessed-ts/dom@0.13.2
  - @harnessed-ts/core@0.13.2
  - @harnessed-ts/mock@0.13.2
  - @harnessed-ts/page@0.13.2

## 0.13.1

### Patch Changes

- @harnessed-ts/core@0.13.1
  - @harnessed-ts/dom@0.13.1
  - @harnessed-ts/mock@0.13.1
  - @harnessed-ts/page@0.13.1

## 0.13.0

### Patch Changes

- Updated dependencies [1f30c82]
  - @harnessed-ts/core@0.13.0
  - @harnessed-ts/dom@0.13.0
  - @harnessed-ts/mock@0.13.0
  - @harnessed-ts/page@0.13.0

## 0.12.0

### Patch Changes

- @harnessed-ts/core@0.12.0
  - @harnessed-ts/dom@0.12.0
  - @harnessed-ts/mock@0.12.0
  - @harnessed-ts/page@0.12.0

## 0.11.0

### Patch Changes

- Updated dependencies [62a5406]
  - @harnessed-ts/core@0.11.0
  - @harnessed-ts/dom@0.11.0
  - @harnessed-ts/mock@0.11.0
  - @harnessed-ts/page@0.11.0

## 0.10.0

### Patch Changes

- d396361: `should` now follows the member it asserts on: `await form.error.should.be.null()`,
  and `await form.cell(2, 'name').should.equal('2:name')` for a method with arguments.
  `form.error().should` is typed by the method; `form.error.should` accepts any expected
  value. **Breaking:** `form.should.<member>` is gone; `form.should` asserts only on the
  harness's own host (`form.should.be.absent()`). Suites that also use Chai's should
  interface import `/register-scoped` (or `/bdd/register-scoped`), which leaves out the
  global `Function.should` and `Promise.should` types that would hide Chai's. Core adds `registerHarnessWrapper`,
  which `@harnessed-ts/should/register` uses to wrap each harness. Storybook's step
  labels keep masking secrets, and keep `should`, when should is registered.
- Updated dependencies [d396361]
  - @harnessed-ts/core@0.10.0
  - @harnessed-ts/dom@0.10.0
  - @harnessed-ts/mock@0.10.0
  - @harnessed-ts/page@0.10.0

## 0.9.0

### Patch Changes

- Updated dependencies [49e6b67]
  - @harnessed-ts/core@0.9.0
  - @harnessed-ts/dom@0.9.0
  - @harnessed-ts/mock@0.9.0
  - @harnessed-ts/page@0.9.0

## 0.8.3

### Patch Changes

- @harnessed-ts/core@0.8.3
  - @harnessed-ts/dom@0.8.3
  - @harnessed-ts/mock@0.8.3
  - @harnessed-ts/page@0.8.3

## 0.8.2

### Patch Changes

- @harnessed-ts/core@0.8.2
  - @harnessed-ts/dom@0.8.2
  - @harnessed-ts/mock@0.8.2
  - @harnessed-ts/page@0.8.2

## 0.8.1

### Patch Changes

- @harnessed-ts/core@0.8.1
  - @harnessed-ts/dom@0.8.1
  - @harnessed-ts/mock@0.8.1
  - @harnessed-ts/page@0.8.1

## 0.8.0

### Minor Changes

- d00bf4e: API mocking, the same under every runner. The new `@harnessed-ts/mock` holds one handler model and each driver registers the transport that intercepts requests under its runner: `page.route` under Playwright, request interception under Puppeteer, a request hook under TestCafe, one catch-all `cy.intercept` under Cypress, an agent injected by a WebDriver BiDi preload script under WebdriverIO, and `fetch`, XHR and `WebSocket` patched in the page (through `@mswjs/interceptors`, an optional peer) under Testing Library, Ember, Vitest browser mode and Storybook. Every driver has a `/mock` entry: `import { mock, json } from '@harnessed-ts/playwright/mock'`.

  `mock(env, { scope, state, onUnhandled, openapi })` returns the mock for that env's network. Handlers come three ways — the fluent `api.get('/api/users/:id').once().delay(200).reply(…)`, MSW-shaped tables (`http.get`, `graphql.query`), and API harness classes (`@Api`, `@Get`, `@Post`…) overridable per route — and the newest matching handler answers. Builders cover JSON, text, HTML, XML, bytes, files, forms, server-sent events, NDJSON, chunked streams, every common status, RFC 9457 problem details, JSON:API and GraphQL results, network errors, aborts and hangs; `defineFactory` builds deterministic test data. A request in scope that nothing answers fails the test, naming it. Requests are logged with parsed bodies, `waitFor` waits for one, and `toHaveBeenRequested`, `toHaveBeenRequestedTimes` and `toHaveBeenRequestedWith` join every driver's matchers (`requested`/`requestedWith` for Chai, `assert.requests(route)` for QUnit). Mocks can be validated against an OpenAPI document, a GraphQL schema (`@harnessed-ts/mock/graphql`) or a Standard Schema, typed from openapi-typescript output with `typedApi`, replayed from a HAR (recorded under Playwright and Puppeteer), and built from existing MSW handlers. `api.ws()` mocks WebSockets everywhere but TestCafe; streams are delivered in pieces under the in-page runners and WebdriverIO, and whole elsewhere. `resetMocks()` ends every mock after a test; `@harnessed-ts/mock/vitest`, Ember's `setupMocks(hooks)`, Playwright's `withMocks(test)`, Cypress's support import and Storybook's preview do it for you.

  `@harnessed-ts/core` adds `registerBeforeNavigate`, and `PageHarness.goto()` awaits it: a mock is intercepting before the page loads. A page may declare the mocks it always needs with `get mocks()`. Storybook stories declare theirs in `parameters.harnessed.mocks` (with `harnessed()` from `@harnessed-ts/storybook/mock`), Gherkin worlds expose `mocks`, and the conformance catalog gains a data view (in React and its Glimmer port) and `mockSpecs`, run by every runner.

  `createApiStubs` in `@harnessed-ts/playwright` is now built on `mock()` and deprecated; it is removed in the next minor. `@harnessed-ts/eslint-plugin` adds `no-raw-intercept` and `await-mock-install`, and `@harnessed-ts/claude` documents mocking for each detected runner, with an API harness template.

### Patch Changes

- Updated dependencies [d00bf4e]
  - @harnessed-ts/mock@0.8.0
  - @harnessed-ts/core@0.8.0
  - @harnessed-ts/page@0.8.0
  - @harnessed-ts/dom@0.8.0

## 0.7.0

### Minor Changes

- 3f53eb6: Ember stories. `@harnessed-ts/storybook/ember` renders stories as Ember components under `@storybook/html-vite`, through Ember's public `renderComponent` (Ember 6.8 or later, Storybook 10): spread `emberRenderer` and its `harnessed()` into `.storybook/preview.ts`, and a story renders its meta's `component` with the story's args, or whatever its `render` returns, `<template>` included. Its `harnessed()` resolves every harness interaction once Ember has settled (rendering, run loop, timers and `@ember/test-waiters`), as `@harnessed-ts/ember` does; `settled()` is exported too. `parameters.ember.owner` sets the owner a story renders with. `composeStories`, `composeStory` and `setProjectAnnotations` from the same entry run Ember stories as portable stories, and `Meta`, `StoryObj` and `Preview` type them. `emberIndexer` from `@harnessed-ts/storybook/ember/node` indexes `.stories.gjs` and `.stories.gts` files, whose `<template>` tags Storybook's own indexer cannot parse; it needs `content-tag`. The conformance catalog runs against Ember stories all three ways React's do: as portable stories, through `StoryPage` under Playwright, and through the Vitest addon.

  `storiesModule()` from `@harnessed-ts/storybook/page` stands in for a stories module a Node runner cannot import (one that imports Ember components), typed as that module: `StoryPage.goto` only reads its meta's `title` or `id`.

  `harnessed()` takes an `afterAction` option, awaited after every interaction a harness makes, and `dom()` takes the same option for any framework that renders asynchronously.

  The ESLint plugin treats `.stories.gjs` and `.stories.gts` files as stories files, so `no-raw-locator-in-test` flags raw canvas queries in Ember play functions.

### Patch Changes

- Updated dependencies [ec06bdf]
- Updated dependencies [3f53eb6]
  - @harnessed-ts/core@0.7.0
  - @harnessed-ts/dom@0.7.0
  - @harnessed-ts/page@0.7.0

## 0.6.0

### Minor Changes

- e324e94: ember-test-selectors style test ids: `configure({ testIdAttribute: 'data-test-*' })` makes `testId('x')` match any element that has the attribute `data-test-x`, whatever its value, with the same scoping, strictness, `{ global: true }`, frame and absence rules as before under every driver. A plain attribute name keeps matching by value. A presence id is held to letters, digits, `-`, `_`, `.` and `:`, and anything else (or a `RegExp`) is refused rather than spliced into a selector.

  `Query.boundingBox()` resolves to `{ x, y, width, height }`: the target's border box in CSS pixels, relative to the top-level viewport, offset by every frame crossed. Strict, and on an absent target it rejects after the timeout, as `text()` does. A node that draws no box reads as all zeros, and so does every node under the dom driver: jsdom computes no layout.

  `Query.upload(files)` sets the files of an `<input type="file">`, or of the input a `<label>` is for, and fires `input` and `change`, replacing any earlier selection. It refuses any other element, and several files for an input that is not `multiple`. Puppeteer, WebdriverIO and TestCafe take only paths, so there each `File` is written to a temporary directory first: its name and bytes arrive, and the browser infers its type from the extension.

  `Query` gains two abstract members, so a driver outside this repo implements both to keep compiling; the conformance catalog pins all three changes.

  `@harnessed-ts/eslint-plugin` supports ESLint 8.57 and legacy `.eslintrc`: the peer range is now `>=8.57`, `legacy-recommended` and `legacy-strict` name the rules under `@harnessed-ts/`, and the CJS build exposes `rules` and `configs` at the top level, where eslintrc reads them.

  `npx @harnessed-ts/claude install` detects ember-test-selectors attributes (in `.gts`, `.gjs` and `.hbs` files too) and writes `testIdAttribute: 'data-test-*'`.

  `@harnessed-ts/storybook` writes and finds its story-ready marker under a `data-test-*` config, where `StoryPage` waits for it.

### Patch Changes

- Updated dependencies [e324e94]
  - @harnessed-ts/core@0.6.0
  - @harnessed-ts/dom@0.6.0
  - @harnessed-ts/page@0.6.0

## 0.5.0

### Minor Changes

- ad20e8c: Add `@harnessed-ts/storybook`. Spread `harnessed()` into `.storybook/preview.ts`, and a story that names its harness in `parameters.harness` gets it in `play` as `context.harness`. The harness drives the canvas through Storybook's instrumented `userEvent`, each public method is a step in the Interactions panel (secret-looking arguments are masked by parameter name in development, and by object key in a minified build too), and the harness matchers are registered on `storybook/test`'s `expect`. `StoryPage` from `@harnessed-ts/storybook/page` opens a story by URL from any runner that can navigate, with typed `args` and `globals`, `play: false` to skip the play function, and a play function's own error when it throws. React only: `@storybook/ember` builds with webpack, and Storybook's Vitest addon needs Vite.

  `no-raw-locator-in-test` now treats `*.stories.*` files as tests, flagging `canvas.getBy*`, `within` from `storybook/test`, and `canvasElement.querySelector`. `npx @harnessed-ts/claude install` detects Storybook and documents the preview setup, `play` with a harness, and `StoryPage`.

### Patch Changes

- @harnessed-ts/core@0.5.0
  - @harnessed-ts/dom@0.5.0
  - @harnessed-ts/page@0.5.0
