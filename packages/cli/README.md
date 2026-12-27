# @harnessed-ts/cli

Copy the Ember parts of [Harnessed](https://ember-workbench.dev/harnessed/) into your Ember
app, and update them: the `add` command of shadcn/ui, for test harnesses.

```bash
npx @harnessed-ts/cli add ember
```

This command writes the source of the Ember driver into `tests/harnessed/ember/`. Then it
installs the npm packages that the copy imports, for example `@harnessed-ts/resolve`. You own
the copy. Change it as necessary, for example how it clicks, fills and settles.

## The parts

| Part         | What it copies                                                      | In place of                |
| ------------ | ------------------------------------------------------------------- | -------------------------- |
| `ember`      | The Ember driver: `ember()`, its queries, `goto()` and the renderer | `@harnessed-ts/ember`      |
| `ember-mock` | The mock transport of the Ember driver, and `setupMocks(hooks)`     | `@harnessed-ts/ember/mock` |
| `qunit`      | `install(QUnit)`: `assert.harness(x)` and `assert.requests(route)`  | `@harnessed-ts/qunit`      |
| `chai`       | `harnessedChai`, the Chai assertions for ember-vitest               | `@harnessed-ts/chai`       |

The copies go into `tests/harnessed/`, not into `app/`. They import `@ember/test-helpers`, and
they run only in tests. Import each copy in place of its package:

```ts
// tests/test-helper.ts
import QUnit from 'qunit'
import { install } from 'my-app/tests/harnessed/qunit'
install(QUnit)

// a rendering test
import { ember } from 'my-app/tests/harnessed/ember'
const form = new LoginFormHarness(ember())
```

Your harnesses do not change. They import `@harnessed-ts/core`, and the copies use the same
package from npm.

The copies are TypeScript (`.ts`). Your app needs TypeScript and
`@babel/plugin-transform-typescript`, as Harnessed does. The `ember-mock` copy also needs
`@mswjs/interceptors`. Install it.

The conformance catalog of Harnessed does not run against your copy. If you change how the
driver finds elements or acts on them, test the change in your app.

## Commands

```bash
npx @harnessed-ts/cli add [parts...] [options]
npx @harnessed-ts/cli list
```

Use the scoped name with `npx`. The npm package `harnessed` is a different package. After
`npm i -D @harnessed-ts/cli`, the `harnessed` command of your app also runs the CLI.

| Option          | Short | What it does                                                                           |
| --------------- | ----- | -------------------------------------------------------------------------------------- |
| `--yes`         | `-y`  | Do not ask. Files that you changed stay as they are.                                   |
| `--overwrite`   | `-o`  | Overwrite the files that exist                                                         |
| `--cwd <cwd>`   | `-c`  | The folder of your app (default: the current folder)                                   |
| `--all`         | `-a`  | Add all the parts                                                                      |
| `--path <path>` | `-p`  | The folder of the copies (default: the path in `harnessed.json`, or `tests/harnessed`) |
| `--silent`      | `-s`  | Show no output                                                                         |
| `--dry-run`     |       | Show the changes, and write nothing                                                    |
| `--diff [path]` |       | Show the diffs: the first five changed files, or the named file. Writes nothing        |
| `--view [path]` |       | Show the files of this version: the first five, or the named file. Writes nothing      |

The first `add` writes `harnessed.json`: the path of the copies, and a hash of each file that it
wrote. Later commands read it. Commit it with the copies.

`npx @harnessed-ts/cli --version` shows the version. `--help` shows the usage.

## Update the copies

Run `add` again with the version that you want. A copy that you did not change gets the new
version. The CLI never overwrites a copy that you changed without a question:

```bash
npx @harnessed-ts/cli@latest add ember --dry-run                # the files that change
npx @harnessed-ts/cli@latest add ember --diff ember-query.ts    # the change to one file
npx @harnessed-ts/cli@latest add ember --overwrite              # use the new version
```

The guide page
[Copy the source](https://ember-workbench.dev/harnessed/guide/getting-started/copy.md) has the
details.
