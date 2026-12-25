import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

export interface DetectedLayout {
  components: string
  pages: string
  harnesses: string
  /** Where widget harnesses go. May be a subdirectory of `harnesses`. */
  widgetHarnesses: string
  /** Where page harnesses go. May be a subdirectory of `harnesses`. */
  pageHarnesses: string
  widgetTestId: string
  pageTestId: string
}

const COMPONENT_CANDIDATES = [
  'src/components',
  'app/components',
  'src/lib/components',
  'components',
]
const PAGE_CANDIDATES = ['src/pages', 'src/screens', 'app/routes', 'src/views', 'pages']
const HARNESS_CANDIDATES = ['harness', 'harnesses', 'test/harness', 'tests/harness']

function firstExisting(root: string, candidates: string[]): string | undefined {
  return candidates.find(candidate => {
    const full = join(root, candidate)
    return existsSync(full) && statSync(full).isDirectory()
  })
}

/**
 * The test-id attribute already in use, if the repo has settled on one.
 *
 * One walk testing every candidate, rather than a walk per candidate: the old
 * shape read every source file up to three times whenever the repo used the
 * last candidate or none of them.
 */
export function detectTestIdAttribute(root: string): string {
  // What to look for, and the setting it means. `data-test-` followed by a
  // name is ember-test-selectors' presence style: `data-test-*`.
  const candidates: Array<[needle: string, attribute: string]> = [
    ['data-testid', 'data-testid'],
    ['data-test-id', 'data-test-id'],
    ['data-test-', 'data-test-*'],
    ['data-test', 'data-test'],
  ]
  const needles = candidates.map(([needle]) => needle)
  const searchRoots = ['src', 'app', 'lib'].map(dir => join(root, dir)).filter(existsSync)
  for (const dir of searchRoots) {
    const found = firstNeedle(dir, needles, 0)
    if (found !== undefined) return candidates.find(([needle]) => needle === found)![1]
  }
  return 'data-testid'
}

const SOURCE_FILE = /\.(tsx?|jsx?|vue|svelte|gts|gjs|hbs)$/

/** The first needle in a file, in priority order. A file that cannot be read has none. */
function needleInFile(path: string, needles: string[]): string | undefined {
  try {
    const contents = readFileSync(path, 'utf8')
    return needles.find(needle => contents.includes(needle))
  } catch {
    return undefined
  }
}

function firstNeedle(dir: string, needles: string[], depth: number): string | undefined {
  if (depth > 3) return undefined
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return undefined
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
    const full = join(dir, entry.name)
    const found = entry.isDirectory()
      ? firstNeedle(full, needles, depth + 1)
      : SOURCE_FILE.test(entry.name)
        ? needleInFile(full, needles)
        : undefined
    if (found !== undefined) return found
  }
  return undefined
}

/**
 * Guesses the repo's layout so the generated placement table matches where things
 * actually live. Guesses, not rules — the CLI shows them and takes an override.
 */
export function detectLayout(root: string): DetectedLayout {
  const harnesses = firstExisting(root, HARNESS_CANDIDATES) ?? 'harness'
  // An existing tree is the best evidence of where new harnesses belong.
  const widgetHarnesses =
    firstExisting(root, [
      join(harnesses, 'components/ui'),
      join(harnesses, 'components/widgets'),
      join(harnesses, 'components'),
    ]) ?? harnesses
  const pageHarnesses =
    firstExisting(root, [
      join(harnesses, 'components/pages'),
      join(harnesses, 'pages'),
      join(harnesses, 'components/screens'),
      join(harnesses, 'screens'),
      join(harnesses, 'components'),
    ]) ?? harnesses
  return {
    components: firstExisting(root, COMPONENT_CANDIDATES) ?? 'src/components',
    pages: firstExisting(root, PAGE_CANDIDATES) ?? 'src/pages',
    harnesses,
    widgetHarnesses,
    pageHarnesses,
    widgetTestId: 'ui-<kebab>',
    pageTestId: 'page-<kebab>',
  }
}

/** The runners `install` knows how to document, in the order they are shown. */
export const RUNNERS = [
  'ember',
  'angular',
  'cypress',
  'webdriverio',
  'nightwatch',
  'testcafe',
  'puppeteer',
  'playwright',
  'vitest-browser',
  'testing-library',
  'node-test',
  'bun',
  'gherkin',
  'storybook',
] as const

export type Runner = (typeof RUNNERS)[number]

/** The `@harnessed-ts/gherkin` entry points, one per Gherkin runner. */
export const GHERKIN_ADAPTERS = [
  'playwright-bdd',
  'cucumber',
  'cypress',
  'yadda',
  'nightwatch',
] as const

export type GherkinAdapter = (typeof GHERKIN_ADAPTERS)[number]

export function isRunner(value: unknown): value is Runner {
  return RUNNERS.some(runner => runner === value)
}

/**
 * Checks runners handed over from outside the type system — a flag, a config,
 * a JavaScript caller — and names the first one it does not know.
 */
export function toRunners(values: unknown): Runner[] {
  if (!Array.isArray(values)) {
    throw new Error(
      `harnessed: runners must be a list, got ${JSON.stringify(values)} (known: ${RUNNERS.join(', ')})`,
    )
  }
  const runners = values.map((value: unknown) => {
    if (isRunner(value)) return value
    throw new Error(
      `harnessed: unknown runner ${JSON.stringify(value)} (known: ${RUNNERS.join(', ')})`,
    )
  })
  // `ember,ember` is one runner: each is documented once.
  return [...new Set(runners)]
}

/** `ember, cypress` → `['ember', 'cypress']`; an empty list is no runners. */
export function parseRunners(list: string): Runner[] {
  return toRunners(
    list
      .split(',')
      .map(item => item.trim())
      .filter(item => item !== ''),
  )
}

interface RunnerSignal {
  runner: Runner
  /** A dependency that means the repo uses it. */
  packages: RegExp
  /** A file a project using it leaves at its root. */
  files?: string[]
  /** A package.json script that runs it, for runners that are not a dependency. */
  scripts?: RegExp
}

const RUNNER_SIGNALS: RunnerSignal[] = [
  {
    runner: 'ember',
    packages: /^ember-source$/,
    files: ['ember-cli-build.js', 'ember-cli-build.mjs'],
  },
  { runner: 'angular', packages: /^@angular\/core$/, files: ['angular.json'] },
  {
    runner: 'cypress',
    packages: /^cypress$/,
    files: ['cypress.config.ts', 'cypress.config.js', 'cypress.config.mjs'],
  },
  {
    runner: 'webdriverio',
    packages: /^(webdriverio|@wdio\/cli)$/,
    files: ['wdio.conf.ts', 'wdio.conf.js', 'wdio.conf.mjs'],
  },
  {
    runner: 'nightwatch',
    packages: /^nightwatch$/,
    files: ['nightwatch.conf.js', 'nightwatch.conf.cjs', 'nightwatch.conf.ts'],
  },
  {
    runner: 'testcafe',
    packages: /^testcafe$/,
    files: ['.testcaferc.json', '.testcaferc.js', '.testcaferc.cjs'],
  },
  { runner: 'puppeteer', packages: /^puppeteer(-core)?$/ },
  { runner: 'playwright', packages: /^@playwright\/test$/ },
  { runner: 'vitest-browser', packages: /^@vitest\/browser/ },
  {
    runner: 'testing-library',
    packages:
      /^(@testing-library\/(dom|react|vue|svelte|angular|preact|ember)|@solidjs\/testing-library)$/,
  },
  // Node's own runner is no dependency: a script that runs `node --test` says so.
  { runner: 'node-test', packages: /^$/, scripts: /\bnode\b[^&|;]*\s--test\b/ },
  {
    runner: 'bun',
    packages: /^(@types\/bun|bun-types)$/,
    files: ['bunfig.toml', 'bun.lock', 'bun.lockb'],
  },
  {
    runner: 'gherkin',
    packages:
      /^(playwright-bdd|@cucumber\/cucumber|@badeball\/cypress-cucumber-preprocessor|ember-cli-yadda)$/,
  },
  {
    runner: 'storybook',
    packages: /^storybook$/,
    files: ['.storybook/main.ts', '.storybook/main.js', '.storybook/main.mjs'],
  },
]

/** The package that means a repo runs Gherkin through each adapter. */
const GHERKIN_SIGNALS: Record<GherkinAdapter, string> = {
  'playwright-bdd': 'playwright-bdd',
  cucumber: '@cucumber/cucumber',
  cypress: '@badeball/cypress-cucumber-preprocessor',
  yadda: 'ember-cli-yadda',
  // Nightwatch's Cucumber runner: cucumber-js, driven by Nightwatch.
  nightwatch: 'nightwatch',
}

const MANIFEST_FIELDS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
] as const

function readManifest(dir: string): Record<string, unknown> | undefined {
  try {
    const manifest: unknown = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    return typeof manifest === 'object' && manifest !== null
      ? (manifest as Record<string, unknown>)
      : undefined
  } catch {
    // No manifest, or an unreadable one: only the config files can tell.
    return undefined
  }
}

function scriptsOf(manifest: Record<string, unknown> | undefined): string[] {
  const scripts = manifest?.scripts
  if (typeof scripts !== 'object' || scripts === null) return []
  return Object.values(scripts).filter((script): script is string => typeof script === 'string')
}

function dependencyNames(manifest: Record<string, unknown> | undefined): string[] {
  if (manifest === undefined) return []
  return MANIFEST_FIELDS.flatMap(field => {
    const deps = manifest[field]
    return typeof deps === 'object' && deps !== null ? Object.keys(deps) : []
  })
}

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(item => typeof item === 'string')

const unquoted = (item: string): string => item.trim().replace(/^(['"])(.*)\1$/, '$2')

// Up to the first `]` that is not in quotes: a comment, or an item, can have one too.
const ONE_LINE_LIST = /^packages\s*:\s*\[((?:'[^'\n]*'|"[^"\n]*"|[^\]'"#\n])*)\]/m

/** The `packages:` list of a pnpm-workspace.yaml: just enough YAML for that one key. */
function pnpmWorkspaceGlobs(root: string): string[] | undefined {
  let text: string
  try {
    text = readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8')
  } catch {
    return undefined
  }
  const inline = ONE_LINE_LIST.exec(text)?.[1]
  if (inline !== undefined) return inline.split(',').map(unquoted).filter(Boolean)
  return packageItems(text)
}

/** The items under `packages:`, one to a line, up to the next top-level key. */
function packageItems(text: string): string[] {
  const globs: string[] = []
  let inPackages = false
  for (const line of text.split(/\r?\n/)) {
    if (/^packages\s*:/.test(line)) {
      inPackages = true
      continue
    }
    if (!inPackages || line.trim() === '' || line.trim().startsWith('#')) continue
    // An item may sit at column 0 as well as indented: YAML allows both.
    const item = /^\s*-\s*(.+?)\s*$/.exec(line)
    if (item === null) {
      // The next top-level key ends the list.
      if (/^\S/.test(line)) inPackages = false
      continue
    }
    globs.push(unquoted(item[1]!.replace(/\s+#.*$/, '')))
  }
  return globs
}

/** The workspace globs a repo declares, from package.json or pnpm-workspace.yaml. */
function workspaceGlobs(root: string, manifest: Record<string, unknown> | undefined): string[] {
  const workspaces = manifest?.workspaces
  const fromManifest = isStringArray(workspaces)
    ? workspaces
    : typeof workspaces === 'object' && workspaces !== null
      ? (workspaces as Record<string, unknown>).packages
      : undefined
  return [...(isStringArray(fromManifest) ? fromManifest : []), ...(pnpmWorkspaceGlobs(root) ?? [])]
}

const MAX_DEPTH = 5

function childDirs(dir: string): string[] {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter(
        entry =>
          entry.isDirectory() && entry.name !== 'node_modules' && !entry.name.startsWith('.'),
      )
      .map(entry => entry.name)
  } catch {
    return []
  }
}

function segmentPattern(segment: string): RegExp {
  const escaped = segment.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`^${escaped.replaceAll('*', '[^/]*').replaceAll('?', '[^/]')}$`)
}

/** The directories under `dir` a workspace glob matches: `*`, `?` and `**`, nothing fancier. */
function expandGlob(dir: string, segments: string[], depth: number): string[] {
  if (segments.length === 0) return [dir]
  if (depth > MAX_DEPTH) return []
  const [head, ...rest] = segments
  if (head === '**') {
    return [
      ...expandGlob(dir, rest, depth),
      ...childDirs(dir).flatMap(child => expandGlob(join(dir, child), segments, depth + 1)),
    ]
  }
  if (head === '.' || head === '') return expandGlob(dir, rest, depth)
  if (!/[*?]/.test(head!)) {
    const next = join(dir, head!)
    return existsSync(next) && head !== 'node_modules' ? expandGlob(next, rest, depth + 1) : []
  }
  const pattern = segmentPattern(head!)
  return childDirs(dir)
    .filter(child => pattern.test(child))
    .flatMap(child => expandGlob(join(dir, child), rest, depth + 1))
}

/**
 * Every directory whose manifest and config files count: the root, plus its
 * workspace packages. Those come from the `workspaces` field or
 * pnpm-workspace.yaml when the repo declares them, and otherwise from any
 * package one or two levels down — a tooling-only root with the app in
 * `apps/web` is the common monorepo, and its runners live with the app.
 */
function packageDirs(root: string, manifest: Record<string, unknown> | undefined): string[] {
  const globs = workspaceGlobs(root, manifest)
  const hasManifest = (dir: string): boolean => existsSync(join(dir, 'package.json'))
  if (globs.length === 0) {
    const oneDown = childDirs(root).map(child => join(root, child))
    const twoDown = oneDown.flatMap(dir => childDirs(dir).map(child => join(dir, child)))
    return [root, ...[...oneDown, ...twoDown].filter(hasManifest)]
  }
  const expand = (glob: string): string[] => expandGlob(root, glob.split('/'), 0)
  const excluded = new Set(
    globs.filter(glob => glob.startsWith('!')).flatMap(glob => expand(glob.slice(1))),
  )
  const included = globs
    .filter(glob => !glob.startsWith('!'))
    .flatMap(expand)
    .filter(dir => !excluded.has(dir) && hasManifest(dir))
  return [root, ...new Set(included)]
}

interface RepoEvidence {
  /** Every package's dependencies, merged. */
  dependencies: Set<string>
  /** Each package directory's own dependencies, root included. */
  packages: Set<string>[]
  /** Every package's package.json scripts. */
  scripts: string[]
  /** Whether any of the repo's package directories holds this file. */
  hasFile(name: string): boolean
}

function evidence(root: string): RepoEvidence {
  const rootManifest = readManifest(root)
  const dirs = packageDirs(root, rootManifest)
  const manifests = dirs.map(dir => (dir === root ? rootManifest : readManifest(dir)))
  const packages = manifests.map(manifest => new Set(dependencyNames(manifest)))
  return {
    dependencies: new Set(packages.flatMap(deps => [...deps])),
    packages,
    scripts: manifests.flatMap(scriptsOf),
    hasFile: name => dirs.some(dir => existsSync(join(dir, name))),
  }
}

/**
 * The test runners a repo uses, from its dependencies and the config files each
 * runner leaves behind — at the root and in each workspace package. The skill
 * documents only these, so an agent working in an Ember repo is shown `ember()`
 * and `assert.harness`, not Cypress.
 */
export function detectRunners(root: string): Runner[] {
  const { dependencies, scripts, hasFile } = evidence(root)
  return RUNNER_SIGNALS.filter(
    ({ packages, files = [], scripts: script }) =>
      [...dependencies].some(name => packages.test(name)) ||
      files.some(hasFile) ||
      (script !== undefined && scripts.some(line => script.test(line))),
  ).map(({ runner }) => runner)
}

/** Which `@harnessed-ts/gherkin` adapters the repo needs, by its Gherkin runners. */
export function detectGherkinAdapters(root: string): GherkinAdapter[] {
  const { dependencies } = evidence(root)
  const adapters = GHERKIN_ADAPTERS.filter(adapter => dependencies.has(GHERKIN_SIGNALS[adapter]))
  // Nightwatch's runner needs cucumber-js, and then it is the cucumber-js in use:
  // the plain adapter's Playwright-driven example would mislead.
  if (!dependencies.has('@cucumber/cucumber')) return adapters.filter(a => a !== 'nightwatch')
  return adapters.includes('nightwatch') ? adapters.filter(a => a !== 'cucumber') : adapters
}

/**
 * Whether Ember tests here may run under Vitest (`ember-vitest`) rather than
 * QUnit alone: some one package depends on both `ember-source` and Vitest. A
 * QUnit-only Ember app beside a Vitest utils package is not that.
 */
export function detectEmberUnderVitest(root: string): boolean {
  return evidence(root).packages.some(
    deps => deps.has('ember-source') && (deps.has('ember-vitest') || deps.has('vitest')),
  )
}
