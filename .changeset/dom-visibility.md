---
'@harnessed-ts/dom': patch
---

`isVisible()` answers `true` for a `visibility: visible` node in a hidden parent, as a browser does.
`isVisible()`, `count()` and `waitFor()` refuse a `data-test-*` test id that is not a plain name at
once, and do not read it as absent.
