---
'@harnessed-ts/cli': minor
---

Add `@harnessed-ts/cli`. Its `add` command copies the source of the Ember parts of Harnessed into `tests/harnessed/` of an Ember app, as the `add` command of shadcn/ui does: `npx @harnessed-ts/cli add ember`. The parts are the Ember driver (`ember`), its mock transport (`ember-mock`), and the QUnit and Chai assertions (`qunit`, `chai`). `list` shows the parts. `add` again updates a copy that you did not change, and `--dry-run`, `--diff` and `--view` show the changes first.
