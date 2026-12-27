#!/usr/bin/env node
import { parseArgs, USAGE } from './args'
import { install } from './install'
import { report } from './report'

function main(): void {
  const { command, layout, dryRun, overwriteConfig, help } = parseArgs(process.argv.slice(2))

  if (help || command === 'help') {
    process.stdout.write(USAGE)
    return
  }
  if (command !== 'install') {
    process.stderr.write(`harnessed: unknown command "${command}".\n\n${USAGE}`)
    process.exitCode = 1
    return
  }

  process.stdout.write(report(install({ layout, dryRun, overwriteConfig }), dryRun))
}

try {
  main()
} catch (error) {
  // A bad flag or an unknown runner: say what, not a stack trace.
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
}
