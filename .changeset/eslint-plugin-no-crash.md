---
'@harnessed-ts/eslint-plugin': patch
---

`await-mock-install` no longer stops ESLint with an error on a variable that has no initial value,
such as `let app` before `app.use(…)`. `require-host` knows `@core.Harness(…)`. A harness or test
directory can start with `./` or end with `/`, and a `testFiles` glob can have a wildcard in
braces. `meta.version` is the version of the package, so the ESLint cache starts again after an
upgrade.
