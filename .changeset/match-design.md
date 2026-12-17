---
'@harnessed-ts/playwright': minor
'@harnessed-ts/should': minor
---

Compare a screen with its design. `import '@harnessed-ts/playwright/design'` adds
`expect(harness).toMatchDesign(ref)` and `harness.should.matchDesign(ref)`. The design is an HTML
page with `data-region` parts. Each region must be in the same place, at the same size, with the
same text, and its pixels may differ by at most 1%. The design, the screen and the diff go into
the Playwright report. `toBeInState` and `should.inState` read the state of a machine from
`data-machine` and `data-state`. `@harnessed-ts/should` gets `TargetExtensions`, the interface that
other packages augment to add a terminal.
