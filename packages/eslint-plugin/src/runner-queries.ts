import type { Rule, Scope, SourceCode } from 'eslint'

/**
 * Raw DOM queries in each test runner's own API — the calls a harness exists
 * to replace. Shared by the rule that keeps them out of tests and the one that
 * keeps them out of harnesses.
 *
 * Every bare-function pattern is gated on where the name came from, so `find`
 * from lodash or `$` from jQuery is never mistaken for a runner's query.
 */
export interface RawQuery {
  /** What the runner's query is called on or imported from. */
  subject: string
  method: string
  /** How the call reads in source, for the message: `cy.get`, `find`, `w$`, `Selector`. */
  call: string
}

type ImportSpecifierNode = Extract<Rule.Node, { type: 'ImportDeclaration' }>['specifiers'][number]

type Imports = Map<string, { source: string; imported: string }>

/** What a file's queries are judged against, worked out once per file. */
export interface QueryContext {
  imports: Imports
  /** Whether a bare, undeclared `$` / `$$` is WebdriverIO's injected global. */
  wdioGlobals: boolean
}

/**
 * The query methods on Playwright's and Vitest browser's `page`, Testing
 * Library's `screen`, and Puppeteer's `page`: every `getBy*` / `queryAllBy*` /
 * `findAllBy*` variant, plus the CSS-selector ones.
 */
const SELECTOR_METHODS = new Set(['locator', '$', '$$', '$eval', '$$eval', 'waitForSelector'])

export function isLocatorMethod(name: string): boolean {
  return /^(get|query|find)(All)?By[A-Z]/.test(name) || SELECTOR_METHODS.has(name)
}

// `cy.find` is not a parent command — `.find` only chains off a subject.
// `cy.xpath` is the cypress-xpath plugin's.
const CYPRESS_QUERIES = new Set(['get', 'contains', 'xpath'])
const EMBER_QUERIES = new Set(['find', 'findAll'])
/** test-helpers actions that also accept a selector string — the raw form. */
const EMBER_ACTIONS = new Set([
  'click',
  'doubleClick',
  'tap',
  'fillIn',
  'typeIn',
  'select',
  'focus',
  'blur',
  'triggerEvent',
  'triggerKeyEvent',
  'waitFor',
  'scrollTo',
])
const WDIO_SOURCES = new Set(['@wdio/globals', 'webdriverio'])
const WDIO_QUERIES = new Set(['$', '$$'])
const PUPPETEER_SOURCES = new Set(['puppeteer', 'puppeteer-core', 'jest-puppeteer'])
/** Nightwatch's element API: `browser.element.find('…')` and kin. */
const NIGHTWATCH_ELEMENT_QUERIES = /^find(All)?(By[A-Z]\w*)?$/
/** Nightwatch's selector-taking commands, raw when handed a selector string. */
const NIGHTWATCH_SELECTOR_COMMANDS = new Set([
  'click',
  'setValue',
  'clearValue',
  'getText',
  'getValue',
  'getAttribute',
  'moveToElement',
  'waitForElementVisible',
  'waitForElementPresent',
  'waitForElementNotPresent',
  'waitForElementNotVisible',
])
/** @vue/test-utils' mounts, whose wrapper's `find` / `findAll` / `get` take CSS selectors. */
const VUE_TEST_UTILS_MOUNTS = new Set(['mount', 'shallowMount'])
const VUE_WRAPPER_QUERIES = new Set(['find', 'findAll', 'get'])

/** The name a module exports what a specifier imports under. `*` for a namespace. */
function importedName(specifier: ImportSpecifierNode): string {
  if (specifier.type === 'ImportDefaultSpecifier') return 'default'
  if (specifier.type !== 'ImportSpecifier') return '*'
  return specifier.imported.type === 'Identifier' ? specifier.imported.name : '*'
}

/** The file's imports, keyed by local name: `{ click as tap }` is `tap`. */
function collectImports(program: Rule.Node): Imports {
  const imports: Imports = new Map()
  if (program.type !== 'Program') return imports
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration') continue
    const source = String(statement.source.value)
    for (const specifier of statement.specifiers) {
      imports.set(specifier.local.name, { source, imported: importedName(specifier) })
    }
  }
  return imports
}

/**
 * References to `name` as a global the file never declares: unresolved, or
 * resolved to a global from the lint config (which has no definition).
 */
export function globalReferences(globalScope: Scope.Scope, name: string): Scope.Reference[] {
  const declared = globalScope.set.get(name)
  if (declared !== undefined) return declared.defs.length === 0 ? declared.references : []
  return globalScope.through.filter(reference => reference.identifier.name === name)
}

/** `browser.url(…)`, not `browser` alone or a mention in a comment. */
function usedAsObject(reference: Scope.Reference): boolean {
  const identifier = reference.identifier as unknown as Rule.Node
  const parent = identifier.parent
  return parent?.type === 'MemberExpression' && parent.object === identifier
}

/**
 * Whether the testrunner's injected `$` / `$$` are in play: the file imports
 * WDIO, or drives the undeclared `browser` global — unless it is a Puppeteer
 * file, whose `browser` (and jest-puppeteer's `page`) are something else.
 */
function usesWdioGlobals(imports: Imports, globalScope: Scope.Scope): boolean {
  const sources = [...imports.values()].map(({ source }) => source)
  if (sources.some(source => WDIO_SOURCES.has(source) || source.startsWith('@wdio/'))) return true
  if (sources.some(source => PUPPETEER_SOURCES.has(source))) return false
  if (globalReferences(globalScope, 'page').length > 0) return false
  return globalReferences(globalScope, 'browser').some(usedAsObject)
}

/** Work out, once per file, what its queries are judged against. */
export function queryContextOf(program: Rule.Node, sourceCode: SourceCode): QueryContext {
  const imports = collectImports(program)
  return { imports, wdioGlobals: usesWdioGlobals(imports, sourceCode.getScope(program)) }
}

function isString(node: unknown): boolean {
  const n = node as { type?: string; value?: unknown } | undefined
  return (n?.type === 'Literal' && typeof n.value === 'string') || n?.type === 'TemplateLiteral'
}

/** `cy.get('@order')`, or `` cy.get(`@${name}`) ``, reads an alias, not the DOM. */
function isAlias(node: unknown): boolean {
  const n = node as
    { type?: string; value?: unknown; quasis?: { value: { cooked?: string | null } }[] } | undefined
  if (n?.type === 'Literal') return typeof n.value === 'string' && n.value.startsWith('@')
  if (n?.type === 'TemplateLiteral') return n.quasis?.[0]?.value.cooked?.startsWith('@') === true
  return false
}

function variableNamed(scope: Scope.Scope | null, name: string): Scope.Variable | undefined {
  for (let current = scope; current !== null; current = current.upper) {
    const variable = current.set.get(name)
    if (variable !== undefined) return variable
  }
  return undefined
}

/** A name the file does not declare: unknown, or a global of the lint config. */
const isUndeclared = (variable: Scope.Variable | undefined): boolean =>
  variable === undefined || variable.defs.length === 0

/**
 * What a variable was bound to, when it is destructured from a CommonJS
 * `require` of a WebdriverIO module: `const { $, $$: all } = require('@wdio/globals')`
 * binds `all` to `$$`, read like the import it stands for.
 */
function requiredBinding(
  variable: Scope.Variable | undefined,
): { source: string; imported: string } | undefined {
  const def = variable?.defs[0]
  if (variable === undefined || def?.type !== 'Variable') return undefined
  const { id, init } = def.node
  if (id.type !== 'ObjectPattern') return undefined
  const source = requiredSource(init)
  if (source === undefined) return undefined
  const property = id.properties.find(candidate => bindsName(candidate, variable.name))
  const imported = property?.type === 'Property' ? keyName(property.key) : undefined
  return imported === undefined ? undefined : { source, imported }
}

/** `{ key: name }` in a destructuring pattern, with a key that is written out. */
function bindsName(property: ObjectPatternNode['properties'][number], name: string): boolean {
  if (property.type !== 'Property' || property.computed) return false
  return property.value.type === 'Identifier' && property.value.name === name
}

type DeclaratorNode = Extract<Rule.Node, { type: 'VariableDeclarator' }>
type ObjectPatternNode = Extract<DeclaratorNode['id'], { type: 'ObjectPattern' }>
type PatternProperty = Extract<ObjectPatternNode['properties'][number], { type: 'Property' }>

/** The WebdriverIO module that `init` loads with `require('…')`, if it does. */
function requiredSource(init: DeclaratorNode['init']): string | undefined {
  if (init?.type !== 'CallExpression') return undefined
  if (init.callee.type !== 'Identifier' || init.callee.name !== 'require') return undefined
  const [source] = init.arguments
  if (source?.type !== 'Literal' || typeof source.value !== 'string') return undefined
  return WDIO_SOURCES.has(source.value) ? source.value : undefined
}

function keyName(key: PatternProperty['key']): string | undefined {
  if (key.type === 'Identifier') return key.name
  return key.type === 'Literal' ? String(key.value) : undefined
}

type MemberNode = Extract<Rule.Node, { type: 'MemberExpression' }>
type MemberObject = MemberNode['object']

/** What a matcher of a member call (`object.method(…)`) reads. */
interface MemberCall {
  call: Rule.Node
  method: string
  object: MemberObject
  firstArg: unknown
  context: QueryContext
  sourceCode: SourceCode
}

function isNamed(node: MemberObject, name: string): boolean {
  return node.type === 'Identifier' && node.name === name
}

function isPropertyNamed(node: Pick<MemberNode, 'property'>, name: string): boolean {
  return node.property.type === 'Identifier' && node.property.name === name
}

function queryOn(subject: string, method: string, call: string): RawQuery {
  return { subject, method, call }
}

/** Cypress: cy.get('…'), cy.contains(…), cy.findByRole(…) */
function cypressQuery({ object, method }: MemberCall): RawQuery | undefined {
  if (!isNamed(object, 'cy')) return undefined
  if (!CYPRESS_QUERIES.has(method) && !/^find(All)?By/.test(method)) return undefined
  return queryOn('cy', method, `cy.${method}`)
}

/** WebdriverIO: browser.$('…'), browser.$$('…') */
function wdioBrowserQuery({ object, method }: MemberCall): RawQuery | undefined {
  if (!isNamed(object, 'browser') || !WDIO_QUERIES.has(method)) return undefined
  return queryOn('browser', method, `browser.${method}`)
}

/**
 * Nightwatch: browser.element('…'), browser.findElement(s)('…'), and a
 * selector command handed a selector string: browser.click('#pay').
 */
function nightwatchBrowserQuery({ object, method, firstArg }: MemberCall): RawQuery | undefined {
  if (!isNamed(object, 'browser')) return undefined
  const isElementQuery =
    method === 'element' || method === 'findElement' || method === 'findElements'
  const isSelectorCommand = NIGHTWATCH_SELECTOR_COMMANDS.has(method) && isString(firstArg)
  if (!isElementQuery && !isSelectorCommand) return undefined
  return queryOn('browser', method, `browser.${method}`)
}

/** Nightwatch: browser.element.find('…'), browser.element.findAllByText(…) */
function nightwatchElementQuery({ object, method }: MemberCall): RawQuery | undefined {
  if (object.type !== 'MemberExpression' || !NIGHTWATCH_ELEMENT_QUERIES.test(method)) {
    return undefined
  }
  if (!isNamed(object.object, 'browser') || !isPropertyNamed(object, 'element')) return undefined
  return queryOn('browser.element', method, `browser.element.${method}`)
}

function isQuerySelector(method: string): boolean {
  return method === 'querySelector' || method === 'querySelectorAll'
}

/** Angular: fixture.nativeElement.querySelector('…') */
function angularNativeElementQuery({ object, method }: MemberCall): RawQuery | undefined {
  if (!isQuerySelector(method) || object.type !== 'MemberExpression') return undefined
  if (!isPropertyNamed(object, 'nativeElement')) return undefined
  return queryOn('nativeElement', method, `nativeElement.${method}`)
}

/** Angular: debugElement.query(By.css('…')) */
function angularByCssQuery({ object, method, context }: MemberCall): RawQuery | undefined {
  if (method !== 'css' || object.type !== 'Identifier') return undefined
  const binding = context.imports.get(object.name)
  if (binding?.source !== '@angular/platform-browser' || binding.imported !== 'By') {
    return undefined
  }
  return queryOn('@angular/platform-browser', method, `${object.name}.css`)
}

/** The call that made the wrapper `name`: `mount(…)` or `await mount(…)`. */
function mountCallOf(name: string, call: Rule.Node, sourceCode: SourceCode) {
  const def = variableNamed(sourceCode.getScope(call), name)?.defs[0]
  const init = def?.type === 'Variable' ? def.node.init : undefined
  const mounted = init?.type === 'AwaitExpression' ? init.argument : (init ?? undefined)
  return mounted?.type === 'CallExpression' ? mounted : undefined
}

/** @vue/test-utils: wrapper.find('…') on a wrapper from mount() / shallowMount() */
function vueWrapperQuery({ call, object, method, context, sourceCode }: MemberCall) {
  if (object.type !== 'Identifier' || !VUE_WRAPPER_QUERIES.has(method)) return undefined
  const mounted = mountCallOf(object.name, call, sourceCode)
  if (mounted?.callee.type !== 'Identifier') return undefined
  const binding = context.imports.get(mounted.callee.name)
  if (binding?.source !== '@vue/test-utils' || !VUE_TEST_UTILS_MOUNTS.has(binding.imported)) {
    return undefined
  }
  return queryOn('@vue/test-utils', method, `${object.name}.${method}`)
}

/** Ember: this.element.querySelector('…') */
function emberElementQuery({ object, method }: MemberCall): RawQuery | undefined {
  if (!isQuerySelector(method) || object.type !== 'MemberExpression') return undefined
  if (object.object.type !== 'ThisExpression' || !isPropertyNamed(object, 'element')) {
    return undefined
  }
  return queryOn('this.element', method, `this.element.${method}`)
}

/** qunit-dom: assert.dom('…') on a selector rather than an element */
function qunitDomQuery({ object, method, firstArg }: MemberCall): RawQuery | undefined {
  if (!isNamed(object, 'assert') || method !== 'dom' || !isString(firstArg)) return undefined
  return queryOn('assert', method, `assert.${method}`)
}

const MEMBER_MATCHERS = [
  cypressQuery,
  wdioBrowserQuery,
  nightwatchBrowserQuery,
  nightwatchElementQuery,
  angularNativeElementQuery,
  angularByCssQuery,
  vueWrapperQuery,
  emberElementQuery,
  qunitDomQuery,
]

/** `cy.get('@order')`, or `` cy.get(`@${name}`) ``, reads an alias, not the DOM. */
function isCypressAlias({ object, method, firstArg }: MemberCall): boolean {
  return isNamed(object, 'cy') && method === 'get' && isAlias(firstArg)
}

/** The parts of `object.method(…)`, when the call is one. */
function memberCallOf(
  call: Rule.Node,
  context: QueryContext,
  sourceCode: SourceCode,
): MemberCall | undefined {
  if (call.type !== 'CallExpression') return undefined
  const { callee } = call
  if (callee.type !== 'MemberExpression' || callee.property.type !== 'Identifier') return undefined
  return {
    call,
    method: callee.property.name,
    object: callee.object,
    firstArg: call.arguments[0],
    context,
    sourceCode,
  }
}

function memberQueryOf(call: Rule.Node, context: QueryContext, sourceCode: SourceCode) {
  const member = memberCallOf(call, context, sourceCode)
  if (member === undefined || isCypressAlias(member)) return undefined
  for (const matcher of MEMBER_MATCHERS) {
    const query = matcher(member)
    if (query !== undefined) return query
  }
  return undefined
}

/** What a bare-function call's name stands for: an import, a `require`, or a global. */
function bindingOf(variable: Scope.Variable | undefined, name: string, context: QueryContext) {
  const imported = variable?.defs[0]?.type === 'ImportBinding'
  return imported ? context.imports.get(name) : requiredBinding(variable)
}

/** Ember: find / findAll, and actions handed a selector string. */
function emberHelperQuery(
  binding: { source: string; imported: string },
  name: string,
  firstArg: unknown,
) {
  if (binding.source !== '@ember/test-helpers') return undefined
  const raw =
    EMBER_QUERIES.has(binding.imported) ||
    (EMBER_ACTIONS.has(binding.imported) && isString(firstArg))
  return raw ? queryOn(binding.source, binding.imported, name) : undefined
}

/** A query that a runner exports, under any name. */
function importedQuery(
  binding: { source: string; imported: string },
  name: string,
  firstArg: unknown,
): RawQuery | undefined {
  const ember = emberHelperQuery(binding, name, firstArg)
  if (ember !== undefined) return ember

  // TestCafe: Selector('…')
  if (binding.source === 'testcafe' && binding.imported === 'Selector') {
    return queryOn('testcafe', 'Selector', name)
  }

  // WebdriverIO: $('…') / $$('…')
  if (WDIO_SOURCES.has(binding.source) && WDIO_QUERIES.has(binding.imported)) {
    return queryOn(binding.source, binding.imported, name)
  }
  return undefined
}

function identifierQueryOf(call: Rule.Node, context: QueryContext, sourceCode: SourceCode) {
  if (call.type !== 'CallExpression' || call.callee.type !== 'Identifier') return undefined
  const name = call.callee.name
  // Resolved through scope, so a local `find` or `$` shadowing an import or
  // a global is left alone.
  const variable = variableNamed(sourceCode.getScope(call), name)
  const binding = bindingOf(variable, name, context)
  if (binding !== undefined) return importedQuery(binding, name, call.arguments[0])

  // The testrunner's globals, which the file never declares.
  const injected = isUndeclared(variable) && WDIO_QUERIES.has(name) && context.wdioGlobals
  return injected ? queryOn('webdriverio', name, name) : undefined
}

/** The runner query a call makes, if it is one. */
export function rawQueryOf(
  call: Rule.Node,
  context: QueryContext,
  sourceCode: SourceCode,
): RawQuery | undefined {
  return memberQueryOf(call, context, sourceCode) ?? identifierQueryOf(call, context, sourceCode)
}

const TESTING_LIBRARY = '@testing-library/'
/** Storybook re-exports Testing Library's helpers from these. */
const STORYBOOK_TEST = new Set(['storybook/test', '@storybook/test'])

/** Testing Library's DOM helpers a test may reach for: every member of each is raw. */
const TESTING_LIBRARY_OBJECTS = new Set(['screen', 'fireEvent'])

/** The DOM's own queries on the global `document`. */
const DOCUMENT_QUERIES = new Set([
  'querySelector',
  'querySelectorAll',
  'getElementById',
  'getElementsByClassName',
  'getElementsByName',
  'getElementsByTagName',
])

/**
 * What a bare name stands for: itself when it is a global the file never
 * declares, the imported name when it comes from Testing Library (`within as
 * w` is `within`), and undefined for anything else — a local, or an import from
 * elsewhere.
 */
function testingLibraryName(
  identifier: Rule.Node & { name: string },
  context: QueryContext,
  sourceCode: SourceCode,
): string | undefined {
  const variable = variableNamed(sourceCode.getScope(identifier), identifier.name)
  if (isUndeclared(variable)) return identifier.name
  if (variable?.defs[0]?.type !== 'ImportBinding') return undefined
  const binding = context.imports.get(identifier.name)
  if (binding === undefined) return undefined
  return binding.source.startsWith(TESTING_LIBRARY) || STORYBOOK_TEST.has(binding.source)
    ? binding.imported
    : undefined
}

/** One of the DOM's own element queries: `querySelector` and kin. */
export function isDomQuery(name: string): boolean {
  return DOCUMENT_QUERIES.has(name)
}

function isGlobal(identifier: Rule.Node & { name: string }, sourceCode: SourceCode): boolean {
  return isUndeclared(variableNamed(sourceCode.getScope(identifier), identifier.name))
}

/**
 * The DOM helpers a test reaches for when it has no harness to ask, beyond the
 * queries `rawQueryOf` knows: any member of Testing Library's `screen` (its
 * `debug()` reads markup too) or `fireEvent`, its `within(…)`, and the global
 * `document`'s own queries. Resolved through scope, so a test that calls its
 * page `screen`, or parses a `document` of its own, is left alone.
 *
 * Test-side only. Inside a harness, the harness rules already refuse every
 * Testing Library import and the `document` global.
 */
export function rawDomHelperOf(
  node: Rule.Node,
  context: QueryContext,
  sourceCode: SourceCode,
): RawQuery | undefined {
  if (node.type === 'CallExpression') return withinCallOf(node, context, sourceCode)
  if (node.type !== 'MemberExpression' || node.computed) return undefined
  return memberHelperOf(node, context, sourceCode)
}

/** Testing Library's `within(…)`, bare or renamed on import. */
function withinCallOf(
  node: Extract<Rule.Node, { type: 'CallExpression' }>,
  context: QueryContext,
  sourceCode: SourceCode,
): RawQuery | undefined {
  if (node.callee.type !== 'Identifier') return undefined
  const callee = node.callee as Rule.Node & { name: string }
  if (testingLibraryName(callee, context, sourceCode) !== 'within') return undefined
  return queryOn('@testing-library', 'within', callee.name)
}

/** A member of `screen` / `fireEvent`, or one of the `document`'s own queries. */
function memberHelperOf(
  node: MemberNode,
  context: QueryContext,
  sourceCode: SourceCode,
): RawQuery | undefined {
  if (node.object.type !== 'Identifier' || node.property.type !== 'Identifier') return undefined
  const object = node.object as Rule.Node & { name: string }
  const method = node.property.name
  const call = `${object.name}.${method}`

  const helper = testingLibraryName(object, context, sourceCode)
  if (helper !== undefined && TESTING_LIBRARY_OBJECTS.has(helper)) {
    return queryOn(helper, method, call)
  }
  const onDocument = object.name === 'document' && isDomQuery(method)
  return onDocument && isGlobal(object, sourceCode) ? queryOn('document', method, call) : undefined
}
