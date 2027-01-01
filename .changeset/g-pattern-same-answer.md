---
'@harnessed-ts/core': patch
'@harnessed-ts/page': patch
'@harnessed-ts/conformance': patch
---

A pattern with the `g` flag gives the same answer each time. Before, with `retryAssertions`,
`should.not.readAs(/Bad/g)` passed on a target with that text, and a pattern that `readAs`,
`toReadAs` or `assertPathname` used twice could fail the second time. The catalog has a spec for each.
