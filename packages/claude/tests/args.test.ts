import { describe, expect, it } from 'vitest'
import { parseArgs, USAGE } from '../src/args'

describe('the CLI arguments', () => {
  it('takes --runners as the runners to document', () => {
    const { layout } = parseArgs(['install', '--runners', 'ember,cypress'])
    expect(layout.runners).toEqual(['ember', 'cypress'])
  })

  it('refuses an unknown runner, naming it', () => {
    expect(() => parseArgs(['install', '--runners', 'ember,jasmine'])).toThrow(
      /unknown runner "jasmine"/,
    )
  })

  it('leaves the runners to detection when --runners is not given', () => {
    expect(parseArgs(['install', '--dry-run']).layout.runners).toBeUndefined()
  })

  it('refuses a flag missing its value', () => {
    expect(() => parseArgs(['install', '--runners'])).toThrow(/--runners needs a value/)
  })

  it('documents --runners and the known runners in --help', () => {
    expect(USAGE).toMatch(/--runners <list>/)
    expect(USAGE).toMatch(/vitest-browser/)
  })

  it('maps each value flag to its layout setting', () => {
    const { layout } = parseArgs([
      'install',
      '--components',
      'c',
      '--pages',
      'p',
      '--harnesses',
      'h',
      '--widget-harnesses',
      'wh',
      '--page-harnesses',
      'ph',
      '--test-id-attr',
      'attr',
      '--widget-testid',
      'w-<kebab>',
      '--page-testid',
      'p-<kebab>',
    ])
    expect(layout).toEqual({
      components: 'c',
      pages: 'p',
      harnesses: 'h',
      widgetHarnesses: 'wh',
      pageHarnesses: 'ph',
      testIdAttribute: 'attr',
      widgetTestId: 'w-<kebab>',
      pageTestId: 'p-<kebab>',
    })
  })

  it('reads the boolean flags, the help flags and the command', () => {
    expect(parseArgs([])).toEqual({
      command: 'install',
      layout: {},
      dryRun: false,
      overwriteConfig: false,
      help: false,
    })
    const parsed = parseArgs(['--dry-run', 'other', '--overwrite-config', '-h'])
    expect(parsed).toMatchObject({
      command: 'other',
      dryRun: true,
      overwriteConfig: true,
      help: true,
    })
    expect(parseArgs(['--help']).help).toBe(true)
  })

  it('refuses an option that it does not know, and one with its value after "="', () => {
    expect(() => parseArgs(['install', '--dryrun'])).toThrow(/unknown option "--dryrun"/)
    expect(() => parseArgs(['install', '--pages=src'])).toThrow(/unknown option "--pages=src"/)
    expect(() => parseArgs(['-x'])).toThrow(/unknown option "-x"/)
  })

  it('reads the options after "--", which `pnpm run <script> -- --dry-run` gives', () => {
    const { command, dryRun } = parseArgs(['install', '--', '--dry-run'])
    expect([command, dryRun]).toEqual(['install', true])
    expect(() => parseArgs(['install', '--', '--dryrun'])).toThrow(/unknown option "--dryrun"/)
    expect(parseArgs(['--', '--dry-run']).command).toBe('--')
  })

  it('takes the next argument as a value, even when it looks like a flag', () => {
    const { layout, dryRun } = parseArgs(['--pages', '--dry-run'])
    expect(layout.pages).toBe('--dry-run')
    expect(dryRun).toBe(false)
  })

  it('reads an argument that is not a string as a positional one, not as a flag', () => {
    const odd = [['--help'], { toString: () => '--dry-run' }] as unknown as string[]
    const parsed = parseArgs(odd)
    expect(parsed.help).toBe(false)
    expect(parsed.dryRun).toBe(false)
    expect(parsed.command).toEqual(['--help'])
    const flagValue = parseArgs([['--components'], 'x'] as unknown as string[])
    expect(flagValue.layout).toEqual({})
  })
})
