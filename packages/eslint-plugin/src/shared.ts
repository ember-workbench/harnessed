import { loadConfigFor } from '@harnessed-ts/config'
import type { Rule } from 'eslint'

export interface HarnessRuleOptions {
  /** Directories treated as harness sources. Defaults to `['harness']`. */
  harnessDirs?: string[]
  /**
   * Directories treated as test sources. Defaults to
   * `['tests', 'test', 'e2e', 'cypress', 'nightwatch', '__tests__']`.
   */
  testDirs?: string[]
}

const DEFAULT_HARNESS_DIRS = ['harness']
// The runners' own conventions: `tests/` (Ember, Vitest), `test/` (WebdriverIO,
// TestCafe), `cypress/` and `e2e/` (Cypress, Playwright).
const DEFAULT_TEST_DIRS = ['tests', 'test', 'e2e', 'cypress', 'nightwatch', '__tests__']

/**
 * Runner plumbing that lives under a test directory but is not a test: Cypress
 * support files register custom commands, which may query the DOM themselves.
 */
const RUNNER_SUPPORT_DIRS = ['cypress/support']

export function isRunnerSupportFile(filename: string): boolean {
  return inAnyDir(filename, RUNNER_SUPPORT_DIRS)
}

/** A Storybook CSF file, whose play functions are tests in all but name. */
export function isStoriesFile(filename: string): boolean {
  // `.gjs` and `.gts`: Ember stories with <template> tags.
  return /\.stories\.([cm]?[jt]sx?|g[jt]s)$/.test(filename)
}

function normalise(filename: string): string {
  return filename.replaceAll('\\', '/')
}

export function inAnyDir(filename: string, dirs: string[]): boolean {
  const path = normalise(filename)
  return dirs.some(given => {
    // `./tests/harness/` names the same directory as `tests/harness`.
    const dir = normalise(given)
      .replace(/^(\.\/)+/, '')
      .replace(/\/+$/, '')
    return path.includes(`/${dir}/`) || path.startsWith(`${dir}/`)
  })
}

function dirsOf(
  context: Rule.RuleContext,
  key: keyof HarnessRuleOptions,
  fallback: string[],
): string[] {
  const options = (context.options[0] ?? {}) as HarnessRuleOptions
  return options[key] ?? fallback
}

/**
 * Where this repo keeps its harnesses.
 *
 * Rule options win, then `harnessed.config.ts`, then the default. Reading the
 * config is what stops a repo having to state its layout twice — once for the
 * linter and once for the docs generator — and then watching the two drift.
 */
export function harnessDirsOf(context: Rule.RuleContext): string[] {
  const explicit = (context.options[0] ?? {}) as HarnessRuleOptions
  if (explicit.harnessDirs !== undefined) return explicit.harnessDirs

  const configured = configuredHarnessDir(context)
  return configured === undefined ? DEFAULT_HARNESS_DIRS : [configured]
}

function configuredHarnessDir(context: Rule.RuleContext): string | undefined {
  try {
    // From the file, not the process cwd: a lint run started anywhere should
    // still find the config that governs the file it is checking.
    return loadConfigFor(context.filename)?.layout?.harnesses
  } catch {
    // A malformed config is the config's problem to report, not a reason for
    // every lint rule in the repo to crash.
    return undefined
  }
}

export function testDirsOf(context: Rule.RuleContext): string[] {
  return dirsOf(context, 'testDirs', DEFAULT_TEST_DIRS)
}

export const dirOptionSchema = {
  type: 'object' as const,
  properties: {
    harnessDirs: { type: 'array' as const, items: { type: 'string' as const } },
    testDirs: { type: 'array' as const, items: { type: 'string' as const } },
  },
  additionalProperties: false,
}

/** True when the node sits inside a method with the given name. */
export function insideMethodNamed(node: Rule.Node, name: string): boolean {
  let current: Rule.Node | null | undefined = node
  while (current) {
    if (
      (current.type === 'MethodDefinition' || current.type === 'PropertyDefinition') &&
      current.key?.type === 'Identifier' &&
      current.key.name === name
    ) {
      return true
    }
    current = current.parent as Rule.Node | null | undefined
  }
  return false
}

/**
 * The name of whatever a class extends, however it is written.
 *
 * Covers `extends X`, `extends ns.X`, and `extends X(Base)`. Written once because
 * two rules previously recognised different subsets, so `class R extends
 * ns.RouteHarness` was policed by one rule and silently skipped by the other.
 */
export function superClassName(node: Rule.Node): string | undefined {
  if (node.type !== 'ClassDeclaration' && node.type !== 'ClassExpression') return undefined
  const superClass = node.superClass
  if (superClass === null || superClass === undefined) return undefined
  if (superClass.type === 'Identifier') return superClass.name
  if (superClass.type === 'MemberExpression' && superClass.property.type === 'Identifier') {
    return superClass.property.name
  }
  if (superClass.type === 'CallExpression' && superClass.callee.type === 'Identifier') {
    return superClass.callee.name
  }
  return undefined
}

export function extendsHarnessBase(node: Rule.Node): boolean {
  const name = superClassName(node) ?? ''
  // An API harness (`@harnessed-ts/mock`) answers requests; it has no host and
  // drives no DOM, so none of the UI harness rules apply to it.
  if (name.endsWith('ApiHarness')) return false
  return name.endsWith('Harness') || name.endsWith('Page') || name.endsWith('Route')
}

/** `RouteHarness` is the deprecated name for `PageHarness`; both are pages. */
export function isPageHarness(node: Rule.Node): boolean {
  const name = superClassName(node)
  return name === 'PageHarness' || name === 'RouteHarness'
}

/**
 * The shapes a test file takes across runners: Vitest and Jest (`.test.`),
 * Playwright (`.spec.`), Cypress (`.cy.`), and Gherkin step definitions. Runtime
 * agnostic on purpose — a rule that knew one runner's AST would miss the others.
 */
export const DEFAULT_TEST_FILES = [
  '**/*.spec.*',
  '**/*.test.*',
  '**/*.cy.*',
  '**/*.steps.*',
  '**/steps/**',
]

/** Calls that put a component on screen inside the test itself. */
export const DEFAULT_RENDER_CALLEES = ['render', 'mount']

const globCache = new Map<string, RegExp>()

/**
 * A glob matcher small enough to own. `**` crosses directories, `*` and `?` do
 * not, `{a,b}` alternates (no nesting). No dependency, because this plugin has none and a crash
 * here takes a consumer's whole build down. Memoised: it runs per file.
 */
function globToRegExp(glob: string): RegExp {
  const cached = globCache.get(glob)
  if (cached !== undefined) return cached
  const compiled = new RegExp(`^${globSource(glob)}$`)
  globCache.set(glob, compiled)
  return compiled
}

function globSource(glob: string): string {
  let source = ''
  for (let index = 0; index < glob.length; index += 1) {
    const char = glob[index]!
    if (char === '*') {
      if (glob[index + 1] === '*') {
        index += 1
        if (glob[index + 1] === '/') {
          index += 1
          source += '(?:.*/)?'
        } else {
          source += '.*'
        }
      } else {
        source += '[^/]*'
      }
    } else if (char === '?') {
      source += '[^/]'
    } else if (char === '{') {
      const close = glob.indexOf('}', index)
      if (close === -1) {
        source += '\\{'
      } else {
        const alternatives = glob
          .slice(index + 1, close)
          .split(',')
          .map(globSource)
        source += `(?:${alternatives.join('|')})`
        index = close
      }
    } else {
      source += char.replace(/[.+^$()|[\]\\]/g, '\\$&')
    }
  }
  return source
}

/** True when the (normalised) filename matches any of the globs. */
export function matchesAnyGlob(filename: string, globs: string[]): boolean {
  const path = normalise(filename)
  const relative = path.replace(/^\/+/, '')
  return globs.some(glob => {
    const pattern = globToRegExp(glob)
    if (pattern.test(path) || pattern.test(relative)) return true
    // A glob with no leading `**/` still matches from any directory boundary.
    if (!glob.startsWith('**/') && !glob.startsWith('/')) {
      return globToRegExp(`**/${glob}`).test(path)
    }
    return false
  })
}

/**
 * What a `new X(...)` builds, judged by name. Pages are checked first because
 * `PageHarness` itself ends in `Harness`. A page named against convention —
 * `CheckoutPageHarness` — reads as a component; name pages `<Name>Page`.
 */
export function classifyConstructed(name: string): 'page' | 'component' | undefined {
  if (name === 'PageHarness' || name === 'RouteHarness') return 'page'
  if (name.endsWith('Page') || name.endsWith('Route')) return 'page'
  if (name.endsWith('Harness')) return 'component'
  return undefined
}

interface NamedExpression {
  type: string
  name?: string
  property?: { type: string; name?: string }
}

/** `X` for `new X()` / `x()`, or `X` for `new ns.X()` / `ns.x()`. */
export function expressionName(node: NamedExpression | null | undefined): string | undefined {
  if (node === null || node === undefined) return undefined
  if (node.type === 'Identifier') return node.name
  if (node.type === 'MemberExpression' && node.property?.type === 'Identifier') {
    return node.property.name
  }
  return undefined
}

/** The class a node sits in, if any. */
export function enclosingClass(node: Rule.Node): Rule.Node | undefined {
  let current = node.parent as Rule.Node | null | undefined
  while (current) {
    if (current.type === 'ClassDeclaration' || current.type === 'ClassExpression') return current
    current = current.parent as Rule.Node | null | undefined
  }
  return undefined
}

/**
 * True for a page: a direct `PageHarness`/`RouteHarness` subclass, or a subclass
 * of a page base named by convention (`class CheckoutPage extends AppPage`).
 */
export function isPageClass(node: Rule.Node): boolean {
  const name = superClassName(node)
  return name !== undefined && classifyConstructed(name) === 'page'
}

/**
 * A class member as the typescript-eslint parser shapes it. ESTree's own types
 * know nothing of `accessibility`, `accessor`, or decorators.
 */
export interface ClassMember {
  type: string
  key?: { type: string; name?: string; value?: unknown }
  kind?: string
  accessibility?: 'public' | 'private' | 'protected'
  decorators?: Array<{ expression: NamedExpression & { callee?: NamedExpression } }>
  value?: unknown
}

interface ClassNode {
  body: { body: ClassMember[] }
}

/** The members of a class declaration or expression. */
export function classMembers(node: Rule.Node): ClassMember[] {
  return (node as unknown as ClassNode).body.body
}

/** Field and accessor shapes, including the `abstract` variants. */
export const FIELD_TYPES = new Set([
  'PropertyDefinition',
  'AccessorProperty',
  'TSAbstractPropertyDefinition',
  'TSAbstractAccessorProperty',
])

/** Method shapes, including the `abstract` variant. */
export const METHOD_TYPES = new Set(['MethodDefinition', 'TSAbstractMethodDefinition'])

/** Callable from outside the class: no `private`/`protected`, and not `#private`. */
export function isPublicMember(member: ClassMember): boolean {
  if (member.accessibility === 'private' || member.accessibility === 'protected') return false
  return member.key?.type !== 'PrivateIdentifier'
}

/** `foo` for `foo()`, `'foo'()`, or `get foo()`; undefined for a computed key. */
export function memberName(member: ClassMember): string | undefined {
  const key = member.key
  if (key === undefined) return undefined
  if (key.type === 'Identifier' || key.type === 'PrivateIdentifier') return key.name
  if (key.type === 'Literal' && typeof key.value === 'string') return key.value
  return undefined
}

/** `ByRole` for `@ByRole(…)`, `@ns.ByRole(…)`, or a bare `@ByRole`. */
export function decoratorNames(member: ClassMember): string[] {
  return (member.decorators ?? []).flatMap(decorator => {
    const expression = decorator.expression
    const name =
      expression.type === 'CallExpression'
        ? expressionName(expression.callee)
        : expressionName(expression)
    return name === undefined ? [] : [name]
  })
}

/** The decorators that declare an element field. `@ChildHarness` declares a harness. */
export const ELEMENT_DECORATORS = new Set([
  'ByRole',
  'ByTestId',
  'ByLabel',
  'ByText',
  'ByPlaceholder',
])

/**
 * Runners, drivers, and their DOM helpers. A trailing `*` is a prefix: `@vitest/*`
 * covers a scope, `chai-*` a family of plugins.
 *
 * `@harnessed-ts/*` drivers are not listed here: every harnessed package except
 * the harness API itself is a driver or tooling, so a driver published tomorrow
 * is covered without this list knowing its name.
 */
export const RUNNER_MODULES = [
  '@playwright/*',
  'playwright',
  'playwright-core',
  'cypress',
  'cypress-*',
  '@cypress/*',
  '@testing-library/*',
  'webdriverio',
  '@wdio/*',
  'puppeteer',
  'puppeteer-core',
  'testcafe',
  'vitest',
  'vitest-*',
  '@vitest/*',
  'jest',
  'jest-*',
  '@jest/*',
  '@ember/test-helpers',
  'ember-qunit',
  'qunit',
  'qunit-*',
  'chai',
  'chai-*',
  // The Gherkin runners: playwright-bdd, cucumber-js, Cypress cucumber, Yadda.
  'playwright-bdd',
  '@cucumber/*',
  '@badeball/cypress-cucumber-preprocessor',
  'ember-cli-yadda',
  'yadda',
]

/** The harness API. Everything else under `@harnessed-ts/` is a driver or tooling. */
export const HARNESS_API = ['@harnessed-ts/core', '@harnessed-ts/page', '@harnessed-ts/route']

/** `pattern` names the module or a subpath of it; a trailing `*` makes it a prefix. */
export function moduleMatches(source: string, pattern: string): boolean {
  if (pattern.endsWith('*')) return source.startsWith(pattern.slice(0, -1))
  return source === pattern || source.startsWith(`${pattern}/`)
}

/** A runner, or a harnessed package that is not the harness API. */
export function isRunnerModule(source: string): boolean {
  if (source.startsWith('@harnessed-ts/')) {
    return !HARNESS_API.some(api => moduleMatches(source, api))
  }
  return RUNNER_MODULES.some(pattern => moduleMatches(source, pattern))
}

/** An abstract class may leave its host to subclasses. */
export function isAbstract(node: Rule.Node): boolean {
  return (node as Rule.Node & { abstract?: boolean }).abstract === true
}
