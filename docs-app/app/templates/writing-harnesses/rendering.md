# Render a harness

`Harness.render()` renders a component and returns a harness bound to it. Use one call in place of
a render, a driver factory and a constructor.

```ts
// before
await render(<template><LoginForm /></template>)
const form = new LoginFormHarness(ember())

// after
const form = await LoginFormHarness.render(<template><LoginForm /></template>)
```

The call does four things:

1. It renders the target with the registered renderer.
2. It builds the env for the runtime's driver.
3. It constructs the harness with that env.
4. It waits until the harness's host is on screen.

The same call works under every runtime that can render. The target is what that runtime's own
`render` takes: a `<template>`, a React element, a Vue or Angular component.

## Register a renderer

Register the runtime's renderer once, in the test setup. Each driver package gives a `use…` helper.
The helper takes the runtime's own `render` function. The package does not import it. This keeps
one copy of the render library, and its test context, in the test run.

| Runtime                      | Setup                                                                |
| ---------------------------- | -------------------------------------------------------------------- |
| Ember (QUnit or Vitest)      | `useEmberRender(render)` from `@harnessed-ts/ember`                  |
| Testing Library (jsdom, Bun) | `useTestingLibrary(render)` from `@harnessed-ts/dom`                 |
| Vitest browser mode          | `useVitestBrowserRender(render)` from `@harnessed-ts/vitest-browser` |
| Angular                      | `useAngularRender(render)` from `@harnessed-ts/angular`              |

```ts
// tests/test-helper.ts (Ember)
import { render } from '@ember/test-helpers'
import { useEmberRender } from '@harnessed-ts/ember'

useEmberRender(render)
```

```ts
// vitest setup file (React under jsdom)
import { render } from '@testing-library/react'
import { useTestingLibrary } from '@harnessed-ts/dom'

useTestingLibrary(render)
```

The Testing Library helper works with the `render` of `@testing-library/react`, `/vue`, `/svelte`
and `/solid`. Cleanup stays with Testing Library and the framework.

A page-driving runner (Playwright, Puppeteer, WebdriverIO, TestCafe) cannot render. Construct a page
harness and call `goto()`. If no renderer is registered, `render()` fails with an error that tells
you this.

## Pass inputs

Pass arguments and props in the target, as you do with a bare `render`:

```ts
const error = 'Wrong password'
const form = await LoginFormHarness.render(<template><LoginForm @error={{error}} /></template>)
const form = await LoginFormHarness.render(<LoginForm error="Wrong password" />)
```

Pass the runtime's render options in `renderOptions`. The renderer gives them to `render`
unchanged:

```ts
const greeting = await GreetingHarness.render(Greeting, {
  renderOptions: { bindings: [inputBinding('name', () => 'Ada')], waitForStableOnRender: true },
})
```

## Options

| Option          | Default                      | What it does                                                  |
| --------------- | ---------------------------- | ------------------------------------------------------------- |
| `renderer`      | the only one, or the default | The id of the renderer to use.                                |
| `renderOptions` | none                         | Passed to the runtime's `render`.                             |
| `waitForHost`   | `true`                       | Wait for the host. Set `false` for a host that appears later. |
| `timeout`       | the configured timeout       | How long to wait for the host, in ms.                         |

If the host does not appear in time, `render()` fails. The error names the host selector.

## Scope

Under Testing Library, the harness starts its queries at the render's `baseElement`. This is
`document.body` by default, so the harness also finds portals. Two renders in one test then see
each other. To scope each harness to its own render, register with `{ scope: 'container' }`:

```ts
useTestingLibrary(render, { scope: 'container' })
```

## More than one renderer

Give each renderer an id. Name one in the call, or make one the default:

```ts
useTestingLibrary(reactRender, { id: 'react', default: true })
useTestingLibrary(vueRender, { id: 'vue' })

await LoginFormHarness.render(<LoginForm />)
await ProfileHarness.render(Profile, { renderer: 'vue' })
```

## Write a renderer

A renderer is an object with an `id` and a `render` method. `render` puts the target on screen and
returns the env. Register it with `registerRenderer()` from `@harnessed-ts/core`:

```ts
import { registerRenderer } from '@harnessed-ts/core'
import { dom } from '@harnessed-ts/dom'

registerRenderer({
  id: 'my-framework',
  async render(target, options) {
    const root = await mount(target, options)
    return { env: dom({ user: userEvent.setup(), container: root }) }
  },
})
```

`new Harness(env)` still works. Use it when a test renders by other means, or when a test needs the
env before the harness.
