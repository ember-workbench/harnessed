# Adding a driver

`@harnessed-ts/core` holds a registry keyed by driver id and never imports a driver.
A driver supplies an env, 21 `Query` members, and a registration:

```ts
registerDriver('my-driver', (env, scope, selector) => new MyQuery(env, scope, selector))
```

A driver inherits every list-shaped member: `nth`, `first`, `last`, `each`, `map`, `filter`, `texts`
and `isAbsent`. If your driver can resolve a whole list at once more cheaply than each element,
override `all()`. For Testing Library, it is cheaper. For Playwright, it is not, because its
locators are descriptors. The registry is on `globalThis` under a `Symbol.for` key. So a graph that
loads both the ESM and the CJS build still has one registry.

Selector resolution is the part that is most likely to differ between drivers. If your driver can
run JavaScript in the page, use
[`@harnessed-ts/resolve`](https://github.com/ember-workbench/harnessed/blob/main/packages/resolve/README.md)
and do not write your own. The Testing Library driver uses it, so role, label, strictness and frame
semantics come out identical. A driver that resolves from Node injects its self-contained build
(`@harnessed-ts/resolve/inject`). It passes what the page throws through core's
`reviveStrictViolation()`. A class does not survive the trip back, and this function restores
`StrictModeViolation`.

If your driver can navigate, register that too. Then a page's `goto()` works against it unchanged:

```ts
registerNavigation('my-driver', { goto, currentUrl, waitForUrl })
```

**A driver is done when it passes the conformance suite**. The suite ships as a package for this
purpose:

```bash
npm i -D @harnessed-ts/conformance
```

See
[`@harnessed-ts/conformance`](https://github.com/ember-workbench/harnessed/blob/main/packages/conformance/README.md).
It is one set of specs that every driver runs. So a harness written against one driver works against
yours.
