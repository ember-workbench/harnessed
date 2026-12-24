# @harnessed-ts/ember

Ember driver for `@harnessed-ts/core`. Queries resolve through the shared
resolver, so they agree with every other driver; interactions go through
`@ember/test-helpers`, so each one resolves once the app has settled.

```ts
import { ember } from '@harnessed-ts/ember'

// a rendering test
await render(<template><LoginForm /></template>)
const form = new LoginFormHarness(ember())
await form.signInAs('ada@example.com', 'hunter2')

// an application test: a page's goto() drives the router
const checkout = new CheckoutPage(ember())
await checkout.goto({ token })
```

To render and get the harness in one call, register the renderer once in
`tests/test-helper.ts`. Pass the app's own `render`:

```ts
import { render } from '@ember/test-helpers'
import { useEmberRender } from '@harnessed-ts/ember'

useEmberRender(render)

// a rendering test
const form = await LoginFormHarness.render(<template><LoginForm /></template>)
```

Works under ember-qunit, ember-exam, and Vitest browser mode (with
`ember-vitest`), on classic and Embroider + Vite builds, Ember 5.12 and later.
Harness files need `@harnessed-ts/core/babel` in the app's Babel config — Ember's
own decorators are legacy, harnesses are standard.

**Mocking:** `import { mock, setupMocks } from '@harnessed-ts/ember/mock'` patches `fetch`, XHR and `WebSocket` in the test page (install `@mswjs/interceptors` alongside), on top of Mirage if it is there. See [Mocking APIs](https://github.com/ember-workbench/harnessed#mocking-apis).

Full guide: the
[harnessed README](https://github.com/ember-workbench/harnessed#using-with-ember).

MIT © Joe Gaudet, Jay Seo
