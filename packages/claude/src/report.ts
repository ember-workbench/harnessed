import { relative } from 'node:path'
import type { InstallResult } from './install'

/** A titled list of paths, or nothing when there are none. */
function section(title: string, paths: readonly string[]): string[] {
  return paths.length > 0 ? [title, ...pathLines(paths)] : []
}

const pathLines = (paths: readonly string[]): string[] =>
  paths.map(path => `  ${relative(process.cwd(), path)}`)

function layoutLines({ context, runners, usedExistingConfig }: InstallResult): string[] {
  return [
    usedExistingConfig
      ? 'Layout used (from harnessed.config.ts, with detection filling any gaps):'
      : 'Layout used (detected \u2014 override with the flags in --help if any is wrong):',
    `  components      ${context.components}`,
    `  pages           ${context.pages}`,
    `  harnesses       ${context.harnesses}`,
    `  widget harness  ${context.widgetHarnesses}`,
    `  page harness    ${context.pageHarnesses}`,
    `  test-id attr    ${context.testIdAttribute}`,
    `  widget test id  ${context.widgetTestId}`,
    `  page test id    ${context.pageTestId}`,
    `  runners         ${runners.length > 0 ? runners.join(', ') : 'none detected'}`,
  ]
}

/** What the command prints after an install, or after a dry run of one. */
export function report(result: InstallResult, dryRun: boolean): string {
  return [
    dryRun ? 'Would install (dry run):' : 'Installed:',
    ...pathLines(result.written),
    ...section(
      `${dryRun ? 'Would remove' : 'Removed'} (superseded or no longer used):`,
      result.removed,
    ),
    ...section(
      'Left alone (already present — pass --overwrite-config to replace):',
      result.skipped,
    ),
    '',
    ...layoutLines(result),
    '',
  ].join('\n')
}
