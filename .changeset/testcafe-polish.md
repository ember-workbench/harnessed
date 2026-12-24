---
'@harnessed-ts/testcafe': patch
---

`check()` and `uncheck()` stay within one timeout. A mocked reply that sets several cookies sends each
of them when TestCafe runs with its proxy, and fails with a clear message under native automation,
where the request had no answer. `press('constructor')` is refused as an unknown key.
