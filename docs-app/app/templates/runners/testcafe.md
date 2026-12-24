# TestCafe

```bash
npm i -D @harnessed-ts/core @harnessed-ts/testcafe @harnessed-ts/should testcafe typescript
```

Build the env from the test's controller: the `t` that TestCafe passes to the test function. Do not
use the `t` that `'testcafe'` exports. It belongs to no one test, and the driver refuses it. You
need to wire nothing else. The driver installs the shared resolver in each page the first time a
harness touches the page.

```ts
import '@harnessed-ts/should/register'
import { testcafe } from '@harnessed-ts/testcafe'

fixture('checkout').page('http://localhost:3000/cart')

test('applies a coupon', async t => {
  const cart = new CartPage(testcafe(t, { baseUrl: 'http://localhost:3000' }))
  await cart.coupon.apply('SAVE10')
  await cart.total.should.readAs('$90.00')
  await cart.coupon.errorText.should.be.null()
})
```

TestCafe compiles your `.ts` files itself, with a bundled TypeScript 4.9. This version predates
standard decorators and pins `target` to ES2016. Point TestCafe at your own TypeScript (5.0 or
later). Then turn legacy decorators off, so that harnesses compile as they do everywhere else:

```js
// .testcaferc.cjs
module.exports = {
  compilerOptions: {
    typescript: {
      customCompilerModulePath: require.resolve('typescript'),
      options: { experimentalDecorators: false, emitDecoratorMetadata: false },
      // TypeScript 6 also needs: ignoreDeprecations: '6.0'
    },
  },
}
```

Assert with `.should` (see "Should style" below). You can also use `t.expect` on awaited values,
or `@harnessed-ts/chai`. There is no `/matchers`
entry. Documented differences:

- **Frames**: the driver enters frames from the page's own document, as under the dom driver. So it
  enters only same-origin frames. An action inside a frame switches TestCafe into each iframe and
  always back to the main window. So do not hold a manual `t.switchToIframe()` across a harness
  call.
- **`currentUrl`** is synchronous, but TestCafe reads the page asynchronously. So it reports the URL
  as of the last harness call, action or `goto()`. It does not see a navigation that the page made
  on its own after that. `assertPathname()` polls and is always current.
- **`goto()`** resolves a relative path against `baseUrl` when the env has one. Otherwise, it
  resolves the path against the page that the test is on.
- **`selectOption()`** sets the selection and dispatches `input` and `change`, as Playwright does.
  It does not click through a native dropdown.
- **`fill()` and `clear()`** refuse the cases that TestCafe's `typeText` would get wrong with no
  error. They refuse an element that is not an `<input>`, `<textarea>` or `[contenteditable]`, and
  do not type into its content. They refuse an `<input>` that takes no text, such as a checkbox (as
  Playwright's `fill()` does). After the timeout, they also refuse a disabled, `aria-disabled` or
  readonly control.
- **`press()`** takes Playwright's key names and chords. TestCafe has no function or numpad keys, so
  `press('F5')` throws before the driver sends a key. `ControlOrMeta` follows the browser's
  `navigator.platform`, not the test runner's.
- **`isVisible()`** uses the shared layout rule: a non-empty box that `visibility` does not hide.
  Content inside a hidden frame counts as hidden.

**Should style:** run `npm i -D @harnessed-ts/should`. Then import `@harnessed-ts/should/register`
from the top of each test file. Every harness and target gets a `.should`. Await each assertion:

```ts
await form.error.should.be.null()
await form.error.should.not.be.null()
await page.banner.should.be.absent() // a @ChildHarness, or form.self
```

See [Should assertions](../writing-harnesses/should-assertions.md).

**Mocking:** call `mock(testcafe(t))` from `@harnessed-ts/testcafe/mock` inside the test. See
[Mocking APIs](../mocking/mocking-apis.md).
