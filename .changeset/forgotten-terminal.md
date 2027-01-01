---
'@harnessed-ts/should': patch
'@harnessed-ts/eslint-plugin': patch
'@harnessed-ts/conformance': patch
---

A `should` chain with no assertion at its end no longer passes. `await form.error.should.not` rejects
and names the chain. Before, it checked nothing and the test passed. `await-should` reports such a
chain too. It does not report Chai's property style, such as `await banner.should.be.absent`.
