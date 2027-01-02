# @harnessed-ts/should

## 0.15.0

### Patch Changes

- e408056: A `should` chain with no assertion at its end no longer passes. `await form.error.should.not` rejects
  and names the chain. Before, it checked nothing and the test passed. `await-should` reports such a
  chain too. It does not report Chai's property style, such as `await banner.should.be.absent`.
- 584111e: Publish through the Ember Workbench release kit (OIDC trusted publishing).
- 393b236: `eql` and `deep.equal` no longer pass for two errors, URLs or `URLSearchParams` with different text,
  or for two sets with a different number of equal members. `include` no longer passes for a property
  that the object does not have. A failure message can print a date that is not valid.
- Updated dependencies [2f78fb5]
- Updated dependencies [584111e]
  - @harnessed-ts/core@0.15.0

## 0.14.0

### Minor Changes

- 90d63f9: Compare a screen with its design. `import '@harnessed-ts/playwright/design'` adds
  `expect(harness).toMatchDesign(ref)` and `harness.should.matchDesign(ref)`. The design is an HTML
  page with `data-region` parts. Each region must be in the same place, at the same size, with the
  same text, and its pixels may differ by at most 1%. The design, the screen and the diff go into
  the Playwright report. `toBeInState` and `should.inState` read the state of a machine from
  `data-machine` and `data-state`. `@harnessed-ts/should` gets `TargetExtensions`, the interface that
  other packages augment to add a terminal.

### Patch Changes

- 2bddb93: Publish through OIDC trusted publishing only, with the Ember Workbench release kit. Each version from this release on has npm provenance.
- Updated dependencies [2bddb93]
  - @harnessed-ts/core@0.14.0

## 0.13.2

### Patch Changes

- @harnessed-ts/core@0.13.2

## 0.13.1

### Patch Changes

- @harnessed-ts/core@0.13.1

## 0.13.0

### Patch Changes

- Updated dependencies [1f30c82]
  - @harnessed-ts/core@0.13.0

## 0.12.0

### Patch Changes

- @harnessed-ts/core@0.12.0

## 0.11.0

### Minor Changes

- 62a5406: `install(QUnit)` from `@harnessed-ts/qunit` now counts each passed `.should` check as an assertion of the running test. Before this change, an ember-qunit test that had only `.should` checks failed with "Expected at least one assertion". A failed `.should` check still throws, as before. A test that sets its own count with `assert.expect(n)` keeps that count, so its `.should` checks do not count.

  Core has two new exports for runner adapters: `registerAssertionReporter(report)` sets the function that gets each passed `.should` check, and `reportPassed(passed)` gives a check to it.

### Patch Changes

- Updated dependencies [62a5406]
  - @harnessed-ts/core@0.11.0

## 0.10.0

### Minor Changes

- d396361: `should` now follows the member it asserts on: `await form.error.should.be.null()`,
  and `await form.cell(2, 'name').should.equal('2:name')` for a method with arguments.
  `form.error().should` is typed by the method; `form.error.should` accepts any expected
  value. **Breaking:** `form.should.<member>` is gone; `form.should` asserts only on the
  harness's own host (`form.should.be.absent()`). Suites that also use Chai's should
  interface import `/register-scoped` (or `/bdd/register-scoped`), which leaves out the
  global `Function.should` and `Promise.should` types that would hide Chai's. Core adds `registerHarnessWrapper`,
  which `@harnessed-ts/should/register` uses to wrap each harness. Storybook's step
  labels keep masking secrets, and keep `should`, when should is registered.

### Patch Changes

- Updated dependencies [d396361]
  - @harnessed-ts/core@0.10.0

## 0.9.0

### Minor Changes

- 49e6b67: New package `@harnessed-ts/should`: should-style assertions under every runner. Import
  `@harnessed-ts/should/register` once, then `await form.should.error.be.null()`,
  `await grid.should.labelAt(1).equal('Medium')` and `await page.banner.should.be.absent()`.
  `@harnessed-ts/should/bdd/register` adds Chai's full BDD vocabulary.

  Core gains the `retryAssertions` setting, which makes a should assertion read again
  until it passes or `defaultTimeout` runs out. `@harnessed-ts/cypress/support` turns it
  on, to match Cypress's own `.should`. The conformance catalog runs the should specs
  under every driver, and `@harnessed-ts/eslint-plugin` adds `await-should` to its
  strict config.

### Patch Changes

- Updated dependencies [49e6b67]
  - @harnessed-ts/core@0.9.0
