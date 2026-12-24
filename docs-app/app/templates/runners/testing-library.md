# Testing Library

```bash
npm i -D @harnessed-ts/core @harnessed-ts/dom @harnessed-ts/should @testing-library/dom @testing-library/user-event
```

Render with your framework's Testing Library. Then build the env from a user-event instance.
Interactions go through user-event, and queries go through the shared resolver:

```tsx
import { dom } from '@harnessed-ts/dom'
import '@harnessed-ts/dom/matchers' // toBeAbsent, toBeSelected, toReadAs
import '@harnessed-ts/should/register' // .should on each harness
import userEvent from '@testing-library/user-event'

const { baseElement } = render(<LoginForm />)
const form = new LoginFormHarness(dom({ user: userEvent.setup(), container: baseElement }))
await form.signInAs('ada@example.com', 'hunter2')
await form.error.should.be.null()
```

To render and construct in one call, register the renderer once in the setup file. See
[Render a harness](../writing-harnesses/rendering.md).

```tsx
import { useTestingLibrary } from '@harnessed-ts/dom'
import { render } from '@testing-library/react' // or /vue, /svelte, /solid

useTestingLibrary(render)
const form = await LoginFormHarness.render(<LoginForm />)
```

`container` scopes queries to one render. The default is `document.body`, where portals land. Add
`harnessedDecorators()` to the Vitest config (see
[Required setup](../getting-started/installation.md#required-setup)). The matchers extend Vitest's
`expect`. Under Jest, use `expect.extend(harnessMatchers)` from `@harnessed-ts/core`.

jsdom has no layout and no address bar, so:

- **`isVisible()`** is a computed-style check (see
  [Cross-driver guarantees](../writing-harnesses/cross-driver-guarantees.md)).
- **Pages construct, but do not navigate.** Render the app. Then `await page.expectReady()`. The
  driver refuses `goto()` and the URL members.
- **Frames**: the driver enters a frame when the frame is same-origin.

**Should style:** run `npm i -D @harnessed-ts/should`. Then import `@harnessed-ts/should/register`
from your Vitest setup file. Every harness and target gets a `.should`. Await each assertion:

```ts
await form.error.should.be.null() // expect(await form.error()).toBeNull()
await form.error.should.not.be.null()
await page.banner.should.be.absent() // a @ChildHarness, or form.self
```

See [Should assertions](../writing-harnesses/should-assertions.md).

**Mocking:** call `mock(dom({ user }))` from `@harnessed-ts/dom/mock` before `render`. See
[Mocking APIs](../mocking/mocking-apis.md).
