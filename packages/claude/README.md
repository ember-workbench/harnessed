# @harnessed-ts/claude

Installs the harness authoring conventions for coding agents.

```bash
npm i -D @harnessed-ts/claude && npx @harnessed-ts/claude install
```

Writes `.claude/skills/harness/` (with component and page templates),
`.claude/rules/harness.md` (loaded while editing a harness), and
`.claude/rules/harness-tests.md` (loaded while editing a test), generating the
file-placement table from your repo's actual layout, and creates
`harnessed.config.ts` if it is missing. The skill documents only the test runners
the repo uses, detected from the root and its workspace packages; `--runners
cypress,gherkin` chooses them instead.

Re-run after an upgrade: the shipped conventions are refreshed, your config is
left alone. `--dry-run` reports without writing; `--help` lists the layout
overrides.

Full guide, the cross-driver guarantees, and the API: the
[harnessed README](https://github.com/ember-workbench/harnessed#readme).

MIT © Joe Gaudet, Jay Seo
