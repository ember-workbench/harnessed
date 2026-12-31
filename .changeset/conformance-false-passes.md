---
'@harnessed-ts/conformance': patch
---

Two specs are more strict. `assertPathname` must reject when the pathname is a different one.
`should.readAs` must reject when the text does not match the pattern. Before, a driver that always
passed these two checks also passed the specs.
