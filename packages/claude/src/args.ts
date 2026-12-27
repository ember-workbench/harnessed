import { parseRunners, RUNNERS } from './detect'
import type { RenderContext } from './render'

const OPTION_INDENT = ' '.repeat(24)

/** The known runners, a few to a line, aligned under the option descriptions. */
const knownRunners = RUNNERS.reduce<string[][]>((lines, runner, index) => {
  if (index % 5 === 0) lines.push([])
  lines.at(-1)!.push(runner)
  return lines
}, [])
  .map(line => `${OPTION_INDENT}${line.join(', ')}`)
  .join(',\n')

export const USAGE = `harnessed-claude — install the harness authoring skill and rules

Usage
  npx @harnessed-ts/claude install [options]

Options
  --dry-run             Report what would change, write nothing
  --overwrite-config    Rewrite an existing harnessed.config.ts
  --components <dir>    Where reusable widgets live
  --pages <dir>         Where pages live
  --harnesses <dir>     Where harnesses should be written
  --widget-harnesses <dir>  Where widget harnesses go (default: detected)
  --page-harnesses <dir>    Where page harnesses go (default: detected)
  --test-id-attr <str>  The test-id attribute in use (default: detected)
  --widget-testid <p>   Widget test-id pattern (default: ui-<kebab>)
  --page-testid <p>     Page test-id pattern (default: page-<kebab>)
  --runners <list>      The test runners to document, comma-separated
                        (default: detected). One or more of:
${knownRunners}
  -h, --help            Show this
`

export interface ParsedArgs {
  command: string
  layout: Partial<RenderContext>
  dryRun: boolean
  overwriteConfig: boolean
  help: boolean
}

type StringLayoutKey =
  | 'components'
  | 'pages'
  | 'harnesses'
  | 'widgetHarnesses'
  | 'pageHarnesses'
  | 'testIdAttribute'
  | 'widgetTestId'
  | 'pageTestId'

/** The flags that take a value, and the layout setting each one sets. */
const VALUE_FLAGS: Record<string, StringLayoutKey> = {
  '--components': 'components',
  '--pages': 'pages',
  '--harnesses': 'harnesses',
  '--widget-harnesses': 'widgetHarnesses',
  '--page-harnesses': 'pageHarnesses',
  '--test-id-attr': 'testIdAttribute',
  '--widget-testid': 'widgetTestId',
  '--page-testid': 'pageTestId',
}

/** The value after a flag. Throws when the flag is the last argument. */
function valueOf(argv: readonly string[], index: number): string {
  const value = argv[index + 1]
  if (value === undefined) throw new Error(`harnessed: ${argv[index]} needs a value`)
  return value
}

type BooleanOption = 'dryRun' | 'overwriteConfig' | 'help'

/** The flags that take no value, and the option each one turns on. */
const BOOLEAN_FLAGS: Record<string, BooleanOption> = {
  '--dry-run': 'dryRun',
  '--overwrite-config': 'overwriteConfig',
  '-h': 'help',
  '--help': 'help',
}

/** What the table holds for the argument. Only an own key of a string counts. */
function lookUp<T>(table: Record<string, T>, arg: unknown): T | undefined {
  return typeof arg === 'string' && Object.hasOwn(table, arg) ? table[arg] : undefined
}

/** Reads the flag at `index` with its value into `layout`. False when it takes no value. */
function readValueFlag(
  argv: readonly string[],
  index: number,
  layout: Partial<RenderContext>,
): boolean {
  const key = lookUp(VALUE_FLAGS, argv[index])
  if (key !== undefined) layout[key] = valueOf(argv, index)
  else if (argv[index] === '--runners') layout.runners = parseRunners(valueOf(argv, index))
  else return false
  return true
}

/** The CLI's arguments. Throws, with a message fit for the terminal, on a bad one. */
export function parseArgs(argv: readonly string[]): ParsedArgs {
  const layout: Partial<RenderContext> = {}
  const options = { dryRun: false, overwriteConfig: false, help: false }
  const positional: string[] = []

  for (let index = 0; index < argv.length; index += 1) {
    if (readValueFlag(argv, index, layout)) {
      index += 1
      continue
    }
    const arg = argv[index]!
    const option = lookUp(BOOLEAN_FLAGS, arg)
    if (option !== undefined) {
      options[option] = true
    } else if (typeof arg === 'string' && arg.startsWith('-') && arg !== '--') {
      // Not a positional: a mistyped --dry-run must not write. `pnpm run` gives a `--`.
      throw new Error(`harnessed: unknown option "${arg}" (see --help)`)
    } else {
      positional.push(arg)
    }
  }

  return { command: positional[0] ?? 'install', layout, ...options }
}
