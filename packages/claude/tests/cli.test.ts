import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { USAGE } from '../src/args'
import { pkg, removeRepos, repo } from './repo'

const { argv } = process
const cwd = process.cwd()

beforeEach(() => vi.resetModules())
afterEach(() => {
  process.argv = argv
  process.chdir(cwd)
  process.exitCode = undefined
  vi.restoreAllMocks()
  removeRepos()
})

/** Runs the command in `root`, as `npx` does, and gives what it printed. */
async function run(root: string, ...args: string[]) {
  const printed = { out: '', err: '', code: undefined as typeof process.exitCode }
  vi.spyOn(process.stdout, 'write').mockImplementation(text => {
    printed.out += String(text)
    return true
  })
  vi.spyOn(process.stderr, 'write').mockImplementation(text => {
    printed.err += String(text)
    return true
  })
  process.chdir(root)
  process.argv = ['node', 'cli', ...args]
  await import('../src/cli')
  printed.code = process.exitCode
  return printed
}

const LAYOUT = `
  components      src/components
  pages           src/pages
  harnesses       harness
  widget harness  harness
  page harness    harness
  test-id attr    data-testid
  widget test id  ui-<kebab>
  page test id    page-<kebab>
`
const FILES = `  .claude/skills/harness/SKILL.md
  .claude/rules/harness.md
  .claude/rules/harness-tests.md
  .claude/skills/harness/examples/component-harness-template.ts
  .claude/skills/harness/examples/page-harness-template.ts
  .claude/skills/harness/examples/api-harness-template.ts
`

describe('the command', () => {
  it('lists what it installed, and the layout that it detected', async () => {
    const root = repo({ 'package.json': pkg({ cypress: '*', puppeteer: '*' }) })
    expect(await run(root)).toEqual({
      out: `Installed:
${FILES}  .claude/skills/harness/examples/cypress.test-example.ts
  .claude/skills/harness/examples/puppeteer.test-example.ts
  harnessed.config.ts

Layout used (detected — override with the flags in --help if any is wrong):${LAYOUT}  runners         cypress, puppeteer
`,
      err: '',
      code: undefined,
    })
    expect(existsSync(join(root, '.claude/rules/harness.md'))).toBe(true)
  })

  it('in a dry run, says what it would do with an existing config and a stale example', async () => {
    const stale = '.claude/skills/harness/examples/cypress.test-example.ts'
    const root = repo({
      'package.json': pkg({}),
      'harnessed.config.ts': "export default { layout: { pages: 'src/screens' } }",
      [stale]: '// old',
    })
    expect((await run(root, 'install', '--dry-run')).out).toBe(`Would install (dry run):
${FILES}Would remove (superseded or no longer used):
  ${stale}
Left alone (already present — pass --overwrite-config to replace):
  harnessed.config.ts

Layout used (from harnessed.config.ts, with detection filling any gaps):${LAYOUT.replace('src/pages', 'src/screens')}  runners         none detected
`)
    expect(readFileSync(join(root, stale), 'utf8')).toBe('// old')
  })

  it('names what it removed', async () => {
    const stale = '.claude/skills/harness/examples/cypress.test-example.ts'
    const root = repo({ 'package.json': pkg({}), [stale]: '// old' })
    expect((await run(root)).out).toContain(`Removed (superseded or no longer used):\n  ${stale}\n`)
    expect(existsSync(join(root, stale))).toBe(false)
  })

  it.each([['--help'], ['help']])('prints the usage for %s', async arg => {
    expect(await run(repo({}), arg)).toEqual({ out: USAGE, err: '', code: undefined })
  })

  it('refuses an unknown command, and prints the usage', async () => {
    expect(await run(repo({}), 'remove')).toEqual({
      out: '',
      err: `harnessed: unknown command "remove".\n\n${USAGE}`,
      code: 1,
    })
  })

  it('prints a bad argument as one line', async () => {
    const { err, code } = await run(repo({}), '--runners', 'mocha')
    expect(err).toMatch(/^harnessed: unknown runner "mocha" .*\n$/)
    expect(code).toBe(1)
  })

  it('makes a dry run for the arguments that pnpm gives to a script', async () => {
    const root = repo({ 'package.json': pkg({}) })
    const { out, err, code } = await run(root, 'install', '--', '--dry-run')
    expect(out).toContain('Would install (dry run):')
    expect([err, code]).toEqual(['', undefined])
    expect(existsSync(join(root, '.claude'))).toBe(false)
  })

  it('writes nothing for an option that it does not know', async () => {
    const root = repo({ 'package.json': pkg({}) })
    const { err, code } = await run(root, 'install', '--dryrun')
    expect(err).toBe('harnessed: unknown option "--dryrun" (see --help)\n')
    expect(code).toBe(1)
    expect(existsSync(join(root, '.claude'))).toBe(false)
  })
})
