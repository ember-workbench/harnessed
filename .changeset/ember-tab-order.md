---
'@harnessed-ts/ember': patch
---

`press('Tab')` goes into the element that has focus, such as a dialog, and to the first field when
nothing has focus. `press('Shift+Tab')` goes out to an element around it that takes focus, as in a
browser. `isVisible()`, `count()` and `waitFor()` refuse a `data-test-*` test id that is not a
plain name at once, and do not read it as absent.
