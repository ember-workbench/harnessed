# @harnessed-ts/cli

## 0.15.0

### Minor Changes

- ca8bcaa: Add `@harnessed-ts/cli`. Its `add` command copies the source of the Ember parts of Harnessed into `tests/harnessed/` of an Ember app, as the `add` command of shadcn/ui does: `npx @harnessed-ts/cli add ember`. The parts are the Ember driver (`ember`), its mock transport (`ember-mock`), and the QUnit and Chai assertions (`qunit`, `chai`). `list` shows the parts. `add` again updates a copy that you did not change, and `--dry-run`, `--diff` and `--view` show the changes first.

### Patch Changes

- 2a2ac2c: `add` finds the package manager of a monorepo: it looks for the lockfile, or for `packageManager`
  in `package.json`, from the folder of your app up to the root of your Git repo. Before, it ran
  `npm install` in an app of a pnpm, yarn or bun monorepo.

  It also stops when the folder of `--cwd` does not exist, and when `--path` is empty and the record
  has another path. It names the JSON file that is not valid, and it accepts a folder such as `..foo`.
