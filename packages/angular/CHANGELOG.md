# @harnessed-ts/angular

## 0.15.0

### Patch Changes

- 584111e: Publish through the Ember Workbench release kit (OIDC trusted publishing).
- Updated dependencies [2f78fb5]
- Updated dependencies [584111e]
  - @harnessed-ts/core@0.15.0
  - @harnessed-ts/resolve@0.15.0

## 0.14.0

### Patch Changes

- 2bddb93: Publish through OIDC trusted publishing only, with the Ember Workbench release kit. Each version from this release on has npm provenance.
- Updated dependencies [2bddb93]
  - @harnessed-ts/core@0.14.0
  - @harnessed-ts/resolve@0.14.0

## 0.13.2

### Patch Changes

- 49d7f1c: `press()` takes a Playwright chord such as `Control+k` or `Shift+ArrowRight` in the dom, Cypress, Angular and Vitest browser drivers. Before, these drivers sent the chord to user-event as one key, and user-event threw a syntax error. Now the modifiers are held down around the last key, as in the Playwright and Ember drivers.
- Updated dependencies [49d7f1c]
  - @harnessed-ts/resolve@0.13.2
  - @harnessed-ts/core@0.13.2

## 0.13.1

### Patch Changes

- @harnessed-ts/core@0.13.1
  - @harnessed-ts/resolve@0.13.1

## 0.13.0

### Minor Changes

- 1f30c82: `Harness.render(target, options?)` renders a component and returns a harness bound to it, in one call. It waits until the harness's host is on screen. Under Ember: `await LoginFormHarness.render(<template><LoginForm /></template>)`.

  Register the runtime's renderer once, in the test setup. Each helper takes the runtime's own `render`:

  - `useEmberRender(render)` from `@harnessed-ts/ember`, with `render` from `@ember/test-helpers`.
  - `useTestingLibrary(render)` from `@harnessed-ts/dom`, with the `render` of `@testing-library/react`, `/vue`, `/svelte` or `/solid`. Pass `{ scope: 'container' }` to scope each harness to its own render.
  - `useVitestBrowserRender(render)` from `@harnessed-ts/vitest-browser`, with a `vitest-browser-*` `render`.
  - `useAngularRender(render)` from `@harnessed-ts/angular`, with `render` from `@testing-library/angular`.

  Core has new exports for adapters: `registerRenderer`, `registeredRenderers`, `rendererFor`, `renderHarness`, `resetRenderers`, and the types `Renderer`, `RenderResult`, `RenderOptions` and `RegisterRendererOptions`. `render()` options are `renderer`, `renderOptions`, `waitForHost` and `timeout`. A page-driving runner registers no renderer: there, `render()` fails with an error that points to `goto()`. `new Harness(env)` works as before.

### Patch Changes

- Updated dependencies [1f30c82]
  - @harnessed-ts/core@0.13.0
  - @harnessed-ts/resolve@0.13.0

## 0.12.0

### Patch Changes

- @harnessed-ts/core@0.12.0
  - @harnessed-ts/resolve@0.12.0

## 0.11.0

### Patch Changes

- Updated dependencies [62a5406]
  - @harnessed-ts/core@0.11.0
  - @harnessed-ts/resolve@0.11.0

## 0.10.0

### Patch Changes

- Updated dependencies [d396361]
  - @harnessed-ts/core@0.10.0
  - @harnessed-ts/resolve@0.10.0

## 0.9.0

### Patch Changes

- Updated dependencies [49e6b67]
  - @harnessed-ts/core@0.9.0
  - @harnessed-ts/resolve@0.9.0

## 0.8.3

### Patch Changes

- @harnessed-ts/core@0.8.3
  - @harnessed-ts/resolve@0.8.3

## 0.8.2

### Patch Changes

- @harnessed-ts/core@0.8.2
  - @harnessed-ts/resolve@0.8.2

## 0.8.1

### Patch Changes

- @harnessed-ts/core@0.8.1
  - @harnessed-ts/resolve@0.8.1

## 0.8.0

### Patch Changes

- Updated dependencies [d00bf4e]
  - @harnessed-ts/core@0.8.0
  - @harnessed-ts/resolve@0.8.0

## 0.7.0

### Minor Changes

- ec06bdf: Vue, Solid, Svelte and Angular join React and Ember as conformance-tested UI frameworks, and node:test, Bun and Nightwatch join the runners.

  New packages: `@harnessed-ts/nightwatch` drives Nightwatch 3 through the injected resolver, under Nightwatch's own runner and its Mocha runner, in end-to-end and component tests (`@nightwatch/react`, `@nightwatch/vue`), with cross-origin frames. `@harnessed-ts/angular` drives zoneless Angular 21+: every action settles at `fixture.whenStable()`, or at the `ApplicationRef`'s for an app bootstrapped without TestBed, and `goto()` drives a provided router.

  `@harnessed-ts/core/register` loads TypeScript harnesses under `node --import`: esbuild strips the types, lowers standard decorators and `accessor`, and compiles JSX. `@harnessed-ts/core/bun` does the same as a `bun test` preload, so harnesses keep the standard decorator protocol whatever `experimentalDecorators` the tsconfig sets.

  `@harnessed-ts/dom/matchers/bun` registers the matchers with `bun:test`. The dom driver runs on happy-dom too: it focuses the frames leading to an interaction's target, finds a frame's `<iframe>` where `frameElement` is unset, and reads a select's selection off `options`.

  `@harnessed-ts/resolve/webdriver` holds the WebDriver half of injected resolution, shared by the WebdriverIO and Nightwatch drivers. `@harnessed-ts/gherkin/nightwatch` adapts the cucumber-js world to Nightwatch's Cucumber runner.

  `@harnessed-ts/playwright`, and `@harnessed-ts/cypress` under `realEvents`, give the page a task after every action, so a read straight after it sees what a framework that renders on a timer (zoneless Angular) has rendered. The injectable resolver installs on the page's `window` rather than the script's global, which under Firefox's WebDriver is a sandbox in front of it.

  `@harnessed-ts/conformance` exports `fixtureParity()`, the per-view parity check a port of the fixture to another framework runs, naming the first place its markup parts from the React original; it detects a simulated DOM from the DOM's own window.

  `@harnessed-ts/eslint-plugin` recognises Nightwatch's, Angular's and Vue Test Utils' raw queries, and looks in `nightwatch/` by default. `npx @harnessed-ts/claude install` detects Angular, Nightwatch, node:test and Bun.

### Patch Changes

- Updated dependencies [ec06bdf]
  - @harnessed-ts/core@0.7.0
  - @harnessed-ts/resolve@0.7.0
