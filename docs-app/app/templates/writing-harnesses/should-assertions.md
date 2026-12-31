# Should assertions

```bash
npm i -D @harnessed-ts/should
```

Import it once, from your test setup file. Then every harness and every target gets a `.should`:

```ts
import '@harnessed-ts/should/register'

await form.error.should.be.null() // expect(await form.error()).toBeNull()
await form.error.should.not.be.null()
await page.banner.should.be.absent() // a @ChildHarness, or form.self
```

It works the same under every runner and driver, because it needs nothing from the runner. A failure
throws an `AssertionError` that carries `actual` and `expected`. Vitest, Playwright, Mocha, Cypress,
QUnit, node:test and Bun all report this error. Each runner's page tells where its setup file is,
and how to import the module there.

## Reading the chain

`should` follows what it asserts on, then reads like Chai:

- **A method**: `form.error.should` calls `error()` when the assertion runs, and asserts on the
  resolved value. Call a method that takes arguments first:
  `grid.labelAt(1).should.equal('Medium')`. This form also works on a zero-arg method,
  `form.error().should.be.null()`. It checks types more strictly (see below).
- **A target**: a `@ChildHarness` (`page.banner.should.be.absent()`), or `self` (the harness's host
  element), takes the harness matchers. A public `Query` member also works. But
  `harnessed/harness-public-surface` keeps queries private, so prefer a child harness.
- **The harness itself**: `form.should.be.absent()` asserts on its own host.

`query.should` takes the harness matchers directly, for use inside a harness
or with `self`: `price.self.should.readAs(/^\$/)`.

Then come words that read well and change nothing (`to`, `be`, `been`, `is`, `that`, `which`, `and`,
`has`, `have`, `with`, `at`, `of`, `same`, `does`, `but`, `still`, `also`). The chain can also have
the flags `not` and `deep`. It ends with a **terminal call**. Unlike Chai, a terminal is always a
call: `be.null()`, not `be.null`. It returns a promise.

**Await every assertion.** A read of the page goes through a driver. So if you do not await an
assertion, it cannot fail the test. `@typescript-eslint/no-floating-promises` catches a missing
`await`. `harnessed/await-should` also catches it, and needs no type information.

That rule is only in the `strict` config of `@harnessed-ts/eslint-plugin`. Chai's own should
interface (`res.body.should.have.property('id')`) reads the same and is synchronous. If you do not
use Chai's interface, turn the rule on yourself.

A terminal without its call, as in Chai's property style (`await form.error.should.be.null`),
rejects when you await it. The error is `` `.null` is a call: write `.null()` ``. The assertion does
not pass without a check.

A chain with no terminal, such as `await form.error.should.not`, also rejects. It has no assertion,
so it checks nothing. `harnessed/await-should` finds this mistake too.

## Types

`form.error().should` gets its type from the method. The expected value takes the method's own type.
So `form.attempts().should.equal('3')` does not compile when `attempts()` resolves a number.

`form.error.should` does not. TypeScript cannot see a method's type from a `should` on the method
itself. So the short form accepts any expected value. Use the called form where that check matters.
It is also the form for a typed callback: `form.attempts().should.satisfy((n: number) => n > 0)`
compiles, and the short form does not.

Both forms use global types, `Function.should` and `Promise.should`. If the suite also uses Chai's
should interface, these types hide Chai's types on functions and promises (`fn.should.throw()`). In
that case, import `@harnessed-ts/should/register-scoped` (or `/bdd/register-scoped`) instead. It
works the same at runtime. Only `harness.should` and `query.should` have types.

**Do not assert on an action.** A method that resolves `void`, such as `submit()`, is an action, not
a reading. Under retry, an assertion calls the method again on each attempt. So
`form.submit.should…` would submit again and again. Neither form refuses it at compile time.

## Vocabulary

`@harnessed-ts/should/register`:

| Assertion                                                       | Passes when the value                                                     |
| --------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `null()`, `true()`, `false()`, `undefined()`                    | is exactly that                                                           |
| `equal(x)` (`equals`, `eq`)                                     | `=== x`, or is structurally equal after `.deep`                           |
| `eql(x)` (`eqls`)                                               | is structurally equal to `x`                                              |
| `match(re)`                                                     | is a string matching `re`                                                 |
| `include(x)` (`includes`, `contain`, `contains`)                | contains a substring, has an array or Set member, or has these properties |
| `above(n)` (`gt`, `greaterThan`), `below(n)` (`lt`, `lessThan`) | is a number past `n`                                                      |
| `length(n)` (`lengthOf`)                                        | has that `length` (string, array) or `size` (Map, Set)                    |
| `absent()`, `selected()`, `readAs(x)`                           | targets only: the [harness matchers](matchers.md), same messages          |

`@harnessed-ts/should/bdd/register` installs all of that plus Chai's BDD
vocabulary, as calls: `ok()`, `exist()`, `empty()`, `a(type)` / `an(type)`
(also a word: `be.an.instanceOf(Array)`), `instanceOf(C)`, `property(name, value?)`,
`ownProperty(name, value?)`, `keys(...names)`, `members(list)`, `oneOf(list)`,
`string(part)`, `least(n)` / `gte`, `most(n)` / `lte`, `within(low, high)`,
`closeTo(n, delta)` / `approximately`, `satisfy(fn)`, `NaN()`, `finite()`,
`frozen()`, `sealed()`, `extensible()`, and `rejected()` / `rejectedWith(x)`
for a method that rejects. Import one register or the other, not both.

## Failures

```text
expected LoginFormHarness.errorText() to be null, but it was "Bad credentials"
expected CardGridHarness.labelAt(1) to equal "Large", but it was "Medium"
expected the target to be absent, but 1 node(s) matched
```

A message names the harness, the method and its arguments, and the value that the assertion read.
After `.not`, it says only the expected value. The error also sets `showDiff: false`, because the
problem was that the two values agreed.

## Retrying

By default, an assertion reads once. With `retryAssertions` on, it reads again until it passes or
`defaultTimeout` runs out. It calls the method again for each reading. When the time runs out, it
reports the last reading. The assertion also retries an error thrown during a read, because the
target can be missing at first.

The assertion checks the deadline between readings. So a read that itself waits (`text()` on a
missing target) can take up to one more `defaultTimeout`. Then the assertion reports the last
failure.

```ts
import { configure } from '@harnessed-ts/core'

configure({ retryAssertions: true })
```

`@harnessed-ts/cypress/support` turns it on, so a harness's `.should` behaves like Cypress's own.
Any other suite can also turn it on. See [Configuration](configuration.md).

## When to use `expect` instead

Should style is another way to write the same checks. It does not replace the
[matchers](matchers.md). You can mix the styles, and the failure messages for the harness matchers
are identical. Use `expect(await …)` when the value needs work before the comparison, such as a
`map` or a computation.
