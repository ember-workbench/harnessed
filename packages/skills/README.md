# @harnessed-ts/skills

Installs the Harnessed usage skill for coding agents.

```bash
npm i -D @harnessed-ts/skills && npx harnessed-skills
```

It writes this file into `.claude/`:

| File                        | What it is                                                                                                              |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `skills/harnessed/SKILL.md` | How to test with harnesses: the driver of each runner, the `.should` matchers, the test rules, and the Workbench rules. |

Run the command again after an upgrade to get the new text. `--dry-run` lists what it writes.

To write new harnesses and pages, use `@harnessed-ts/claude`. It installs the authoring skill,
the rules and the templates for the layout of your repo.

Guide: **https://ember-workbench.dev/harnessed/guide/** · MIT
