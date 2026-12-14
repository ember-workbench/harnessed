# See it run

One demo flow, [`test-apps/demos/src/demo.ts`](https://github.com/ember-workbench/harnessed/blob/main/test-apps/demos/src/demo.ts),
runs under five environments. It uses the harnesses and pages of the conformance fixture. Every
recording drives the same harness classes with the same `demo()` function. Each recording shows this
function beside the footage and highlights the step that runs.

**React Testing Library · React** — `@harnessed-ts/dom` under Vitest. jsdom has no screen. So this
recording replays the DOM that jsdom rendered: a snapshot at each change, drawn again in a browser.

![The demo under React Testing Library in jsdom: a replay of the rendered DOM beside demo.ts](https://raw.githubusercontent.com/ember-workbench/harnessed/main/docs/media/rtl.gif)

**Playwright · React** — `@harnessed-ts/playwright`, recorded with Playwright's
`recordVideo`.

![The demo under Playwright against the React fixture, beside demo.ts](https://raw.githubusercontent.com/ember-workbench/harnessed/main/docs/media/playwright-react.gif)

**Playwright · Ember** — the same run against the Glimmer copy of the fixture.

![The demo under Playwright against the Ember app, beside demo.ts](https://raw.githubusercontent.com/ember-workbench/harnessed/main/docs/media/playwright-ember.gif)

**Cypress · React** — `@harnessed-ts/cypress` inside `cy.harnessEnv`, from
Cypress's own video. The command log lists each harness action.

![The demo under Cypress against the React fixture, beside demo.ts](https://raw.githubusercontent.com/ember-workbench/harnessed/main/docs/media/cypress-react.gif)

**Cypress · Ember** — the same run against the Glimmer copy of the fixture.

![The demo under Cypress against the Ember app, beside demo.ts](https://raw.githubusercontent.com/ember-workbench/harnessed/main/docs/media/cypress-ember.gif)

To regenerate the GIFs, run `pnpm --filter test-app-demos record`. It needs:

- `ffmpeg` and `ffprobe` on `PATH`;
- Playwright's Chromium: `pnpm --filter test-app-demos exec playwright install chromium`;
- the Cypress binary: `pnpm --filter test-app-demos exec cypress install`;
- the packages built: `pnpm build` at the repo root.

CI runs the same demo under all five environments, without recording. So the demo keeps passing
against the harnesses that it shows. `record` also writes the hash of the recorded `demo.ts` to
`docs/media/demo.sha256`. CI fails when `demo.ts` no longer matches this hash. So the code beside
the footage is the code in the repo.

A change to a harness or to the fixture that does not change `demo.ts` still passes. If that change
alters what the footage shows, record the GIFs again.
