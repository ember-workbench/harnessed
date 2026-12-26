# Copy the source

Use the Ember parts of Harnessed from npm, or copy their source into your app and own it. The
`@harnessed-ts/cli` CLI copies a part, as the `add` command of shadcn/ui does.

Most apps install the parts from npm (see [Installation](installation.md)) and get every fix with
an update. Copy a part when you must change it. For example, change how the Ember driver clicks
or settles, or add a check of your own to `assert.harness`.

## Add a part

**Not on npm yet.** The `@harnessed-ts/cli` package comes with the next release of Harnessed. Until
then, `npx` cannot find it.

```bash
npx @harnessed-ts/cli add ember qunit
```

```text
Created tests/harnessed/ember/index.ts
Created tests/harnessed/ember/env.ts
Created tests/harnessed/ember/driver-id.ts
Created tests/harnessed/ember/ember-query.ts
Created tests/harnessed/ember/navigation.ts
Created tests/harnessed/ember/render.ts
Created tests/harnessed/qunit/index.ts

Installing @harnessed-ts/mock@^0.13.2 @harnessed-ts/resolve@^0.13.2 with pnpm…
```

The CLI writes each part and each file that it imports into `tests/harnessed/`. The copies keep
the folder layout of the packages, so their relative imports work with no change. Then the CLI
installs the npm packages that the copies import and your app does not have yet. It uses the
package manager that your lockfile names.

Use the scoped name with `npx`. The npm package `harnessed` is a different package. After
`npm i -D @harnessed-ts/cli`, the `harnessed` command in your app also runs the CLI.

`npx @harnessed-ts/cli list` shows the parts. `--all` copies all of them.

| Part         | What it copies                                                      | In place of                |
| ------------ | ------------------------------------------------------------------- | -------------------------- |
| `ember`      | The Ember driver: `ember()`, its queries, `goto()` and the renderer | `@harnessed-ts/ember`      |
| `ember-mock` | The mock transport of the Ember driver, and `setupMocks(hooks)`     | `@harnessed-ts/ember/mock` |
| `qunit`      | `install(QUnit)`: `assert.harness(x)` and `assert.requests(route)`  | `@harnessed-ts/qunit`      |
| `chai`       | `harnessedChai`, the Chai assertions for ember-vitest               | `@harnessed-ts/chai`       |

The copies go into `tests/`, not into `app/`. They import `@ember/test-helpers`, and they run
only in tests. A file in `app/` goes into the build of your app.

## Use a copy

Import each copy in place of its package:

```ts
// tests/test-helper.ts
import { render } from '@ember/test-helpers'
import QUnit from 'qunit'
import { useEmberRender } from 'my-app/tests/harnessed/ember'
import { install } from 'my-app/tests/harnessed/qunit'
import '@harnessed-ts/should/register'
install(QUnit)
useEmberRender(render)

// a rendering test
import { ember } from 'my-app/tests/harnessed/ember'

await render(<template><LoginForm /></template>)
const form = new LoginFormHarness(ember())
await form.signInAs('ada@example.com', 'hunter2')
await form.error.should.be.null()
```

Your harnesses do not change. They import `@harnessed-ts/core`, and the copies use the same
package from npm. The copies are TypeScript (`.ts`). Your app needs TypeScript and
`@babel/plugin-transform-typescript`, as Harnessed does (see
[Required setup](installation.md#required-setup)).

## What still comes from npm

- **The core.** `@harnessed-ts/core` has the queries, the harness classes and the driver
  registry. The copy of the driver adds itself to that registry.
- **The resolver.** The driver finds elements through `@harnessed-ts/resolve`, as the other
  drivers do.
- **Mocking.** The `ember-mock` copy and the assertions use `@harnessed-ts/mock`. The
  `ember-mock` copy also needs `@mswjs/interceptors`. Install it.

The conformance catalog of Harnessed does not run against your copy. If you change how the driver
finds elements or acts on them, test the change in your app. See
[Cross-driver guarantees](../writing-harnesses/cross-driver-guarantees.md).

## harnessed.json

The first `add` writes `harnessed.json` at the root of your app. The file records the folder of
the copies, and a hash of each file that the CLI wrote. With the hashes, a later `add` can tell a
changed copy from an unchanged copy:

```json
{
  "path": "tests/harnessed",
  "files": {
    "ember/ember-query.ts": "43f1…",
    "qunit/index.ts": "fff6…"
  }
}
```

Commit it with the copies. To put the copies in a different folder, use `--path` on the first
run. After that, `--path` must agree with the file. To move the copies, move the files and edit
`path`.

## Update a copy

Run `add` again with the new version. The CLI updates each copy that you did not change. It does
not overwrite a copy that you changed: it asks, or it keeps your file and tells you.

```bash
npx @harnessed-ts/cli@latest add ember --dry-run                # the files that change
npx @harnessed-ts/cli@latest add ember --diff ember-query.ts    # the change to one file
npx @harnessed-ts/cli@latest add ember --overwrite              # use the new version
```

| Option          | What it does                                                       |
| --------------- | ------------------------------------------------------------------ |
| `--path <path>` | The folder of the copies. The default is `tests/harnessed`.        |
| `--cwd <cwd>`   | The folder of your app. The default is the current folder.         |
| `--all`         | Copy all the parts.                                                |
| `--yes`         | Do not ask. Files that you changed stay as they are.               |
| `--overwrite`   | Overwrite the files that exist.                                    |
| `--dry-run`     | Show the changes, and write nothing.                               |
| `--diff [file]` | Show the diffs: the first five changed files, or the named file.   |
| `--view [file]` | Show the files of this version: the first five, or the named file. |
| `--silent`      | Show no output.                                                    |
