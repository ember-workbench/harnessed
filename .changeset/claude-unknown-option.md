---
'@harnessed-ts/claude': patch
---

The command refuses an option that it does not know, and writes nothing. It took `--dryrun` as a
word to ignore, and installed. It also reads a `packages:` list on one line in
`pnpm-workspace.yaml`, and takes an `undefined` layout override of `install()` as not given. The
generated `harnessed.config.ts` says which tools read it.
