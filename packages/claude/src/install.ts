import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfig } from '@harnessed-ts/config'
import {
  detectEmberUnderVitest,
  detectGherkinAdapters,
  detectLayout,
  detectRunners,
  detectTestIdAttribute,
  toRunners,
} from './detect'
import type { Runner } from './detect'
import type { RenderContext } from './render'
import { allExampleFiles, exampleFiles, renderConfig, renderRules, renderSkill } from './render'

export interface InstallOptions {
  /** Repo root. Defaults to the working directory. */
  root?: string
  /** Overrides for anything detection got wrong. */
  layout?: Partial<RenderContext>
  /** Report what would change without writing. */
  dryRun?: boolean
  /** Rewrite an existing harnessed.config.ts. Off by default. */
  overwriteConfig?: boolean
}

export interface InstallResult {
  context: RenderContext
  written: string[]
  skipped: string[]
  /** Files a previous version installed that this one no longer ships. */
  removed: string[]
  /** True when an existing config supplied part of the layout above. */
  usedExistingConfig: boolean
  /** The test runners detected, which the skill and examples cover. */
  runners: Runner[]
}

/** Drops keys the config did not set, so they do not overwrite detection with undefined. */
function definedOnly(values: Partial<RenderContext>): Partial<RenderContext> {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined),
  ) as Partial<RenderContext>
}

function assetsDir(): string {
  // dist/ sits one level below the package root, where assets/ lives.
  const here = dirname(fileURLToPath(import.meta.url))
  const candidates = [join(here, '..', 'assets'), join(here, 'assets')]
  const found = candidates.find(existsSync)
  if (found === undefined) {
    throw new Error(
      `harnessed: could not find the packaged assets (looked in ${candidates.join(', ')})`,
    )
  }
  return found
}

/** Where `write` records what it does, and whether it touches the disk. */
interface Sink {
  result: InstallResult
  dryRun: boolean
}

function write(path: string, contents: string, sink: Sink): void {
  if (!sink.dryRun) {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, contents, 'utf8')
  }
  sink.result.written.push(path)
}

/**
 * An existing config is the repo's own statement of its layout, so it beats
 * detection. Detection only fills what the config leaves unsaid; explicit
 * flags still beat both.
 */
function buildContext(
  root: string,
  existing: ReturnType<typeof loadConfig>,
  options: InstallOptions,
  chosenRunners: Runner[] | undefined,
): RenderContext {
  return {
    ...detectLayout(root),
    testIdAttribute: detectTestIdAttribute(root),
    runners: detectRunners(root),
    gherkinAdapters: detectGherkinAdapters(root),
    emberUnderVitest: detectEmberUnderVitest(root),
    ...definedOnly({
      components: existing?.layout?.components,
      pages: existing?.layout?.pages,
      harnesses: existing?.layout?.harnesses,
      widgetHarnesses: existing?.layout?.widgetHarnesses,
      pageHarnesses: existing?.layout?.pageHarnesses,
      widgetTestId: existing?.testIdPattern?.widget,
      pageTestId: existing?.testIdPattern?.page,
      testIdAttribute: existing?.testIdAttribute,
    }),
    ...options.layout,
    ...(chosenRunners === undefined ? {} : { runners: chosenRunners }),
  }
}

function writeSkillAndRules(
  root: string,
  assets: string,
  context: RenderContext,
  sink: Sink,
): void {
  const skillTemplate = readFileSync(join(assets, 'skills/harness/SKILL.md'), 'utf8')
  write(join(root, '.claude/skills/harness/SKILL.md'), renderSkill(skillTemplate, context), sink)

  // Two rule files because they load for different paths: one while editing a
  // harness, one while editing a test.
  for (const name of ['harness.md', 'harness-tests.md']) {
    const rulesTemplate = readFileSync(join(assets, 'rules', name), 'utf8')
    write(join(root, '.claude/rules', name), renderRules(rulesTemplate, context), sink)
  }
}

/** Writes the harness templates and a worked test for each runner the repo uses. */
function writeExamples(root: string, assets: string, context: RenderContext, sink: Sink): string[] {
  for (const template of [
    'component-harness-template.ts',
    'page-harness-template.ts',
    'api-harness-template.ts',
  ]) {
    // Through `write` rather than copyFileSync, so dry-run semantics cannot
    // diverge between the rendered files and the copied ones.
    write(
      join(root, '.claude/skills/harness/examples', template),
      readFileSync(join(assets, 'skills/harness/examples', template), 'utf8'),
      sink,
    )
  }

  // A worked test per runner the repo uses: env, page entry, assertion.
  const examples = exampleFiles(sink.result.runners, context)
  for (const example of examples) {
    write(
      join(root, '.claude/skills/harness/examples', example),
      readFileSync(join(assets, 'skills/harness/examples/runners', example), 'utf8'),
      sink,
    )
  }
  return examples
}

/** Removes the stale example files that exist, and records each one in `removed`. */
function removeStale(root: string, stale: string[], sink: Sink): void {
  for (const name of stale) {
    const path = join(root, '.claude/skills/harness/examples', name)
    if (!existsSync(path)) continue
    if (!sink.dryRun) rmSync(path)
    sink.result.removed.push(path)
  }
}

function writeConfig(root: string, context: RenderContext, options: InstallOptions, sink: Sink) {
  const configPath = join(root, 'harnessed.config.ts')
  if (existsSync(configPath) && options.overwriteConfig !== true) {
    // The config is the repo's to own; only the generated docs are ours.
    sink.result.skipped.push(configPath)
  } else {
    write(configPath, renderConfig(context), sink)
  }
}

/**
 * Writes the authoring skill, the rules files, and the templates into a repo's
 * `.claude/`, with the placement table generated from that repo's own layout.
 *
 * Safe to re-run after an upgrade: the shipped law is refreshed, and an existing
 * `harnessed.config.ts` is left alone unless asked for.
 */
export function install(options: InstallOptions = {}): InstallResult {
  const root = resolve(options.root ?? process.cwd())
  const assets = assetsDir()
  // Checked before anything is written: a caller outside the type system can
  // hand over any string, and an unknown runner has no docs to render.
  const chosenRunners =
    options.layout?.runners === undefined ? undefined : toRunners(options.layout.runners)

  const existing = loadConfig(root)
  const context = buildContext(root, existing, options, chosenRunners)

  const result: InstallResult = {
    context,
    written: [],
    skipped: [],
    removed: [],
    usedExistingConfig: existing !== undefined,
    runners: context.runners ?? [],
  }
  const sink: Sink = { result, dryRun: options.dryRun ?? false }

  writeSkillAndRules(root, assets, context, sink)
  const examples = writeExamples(root, assets, context, sink)

  // The example of a runner the repo has since dropped. Left behind, it
  // documents a runner the skill no longer mentions.
  removeStale(
    root,
    allExampleFiles().filter(example => !examples.includes(example)),
    sink,
  )
  // A template an earlier version wrote and this one renamed. Left behind, it
  // sits beside its replacement and contradicts it.
  removeStale(root, ['route-harness-template.ts'], sink)

  writeConfig(root, context, options, sink)

  return result
}
