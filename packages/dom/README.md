# @harnessed-ts/dom

Testing Library driver for `@harnessed-ts/core`. Framework-agnostic — it queries the
DOM, so it has no React dependency and works with any Testing Library setup.

```ts
import { dom } from "@harnessed-ts/dom"
import "@harnessed-ts/dom/matchers"

render(<LoginForm />)
const form = new LoginFormHarness(dom({ user: userEvent.setup() }))
```

Or render and get the harness in one call. Register the renderer once, in the
setup file, with your framework's Testing Library `render`:

```ts
import { useTestingLibrary } from "@harnessed-ts/dom"
import { render } from "@testing-library/react" // or /vue, /svelte, /solid

useTestingLibrary(render)
const form = await LoginFormHarness.render(<LoginForm />)
```

Under `bun test`, preload `@harnessed-ts/dom/matchers/bun` instead of
`/matchers`, which imports Vitest. The driver runs on jsdom and on happy-dom.

Pass `container` to scope a harness to one tree — which is what makes two
instances in a single test, and portals, work without a cleanup race.

**Mocking:** `import { mock } from '@harnessed-ts/dom/mock'` patches `fetch`, XHR and `WebSocket` in jsdom (install `@mswjs/interceptors` alongside); set mocks up before `render`. See [Mocking APIs](https://github.com/ember-workbench/harnessed#mocking-apis).

Full guide, the cross-driver guarantees, and the API: the
[harnessed README](https://github.com/ember-workbench/harnessed#readme).

MIT © Joe Gaudet, Jay Seo
