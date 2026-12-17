import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { browserPlatform, currentHref, pageCall, pickTarget } from '../src/page-functions'

/**
 * TestCafe sends a client function to the page as source text, after Babel has
 * compiled it. A construct that Babel turns into a helper call (`_objectSpread`,
 * `_toConsumableArray`, ...) leaves a name that the page does not have. Node runs
 * the source as it is, so only a compile with TestCafe's own compiler shows it.
 */
const nodeRequire = createRequire(import.meta.url)
const compileClientFunction = nodeRequire('testcafe/lib/compiler/compile-client-function') as (
  code: string,
  dependencies: Record<string, unknown> | undefined,
  instantiation: string,
  compilation: string,
) => string

const testcafeDir = dirname(nodeRequire.resolve('testcafe/package.json'))
const testcafeRequire = createRequire(join(testcafeDir, 'package.json'))
interface BabelCore {
  transform: (code: string, options: object) => { code: string }
}
// These modules set `module.exports` to their default export.
const ESNextTestFileCompiler = nodeRequire(
  'testcafe/lib/compiler/test-file/formats/es-next/compiler',
) as { getBabelOptions: (file: string, code: string, flags: object) => object }
const { babel } = (
  testcafeRequire('./lib/compiler/babel/load-libs') as () => { babel: BabelCore }
)()

/**
 * What the page gets of a function: TestCafe compiles the module that holds it
 * first (it does that for each file outside `node_modules`, so for this package
 * in the workspace), and `ClientFunction` then reads the text of what is left.
 */
function asTestCafeLoadsIt(fn: (...args: never[]) => unknown): (...args: never[]) => unknown {
  const code = `module.exports = ${fn.toString()}`
  const file = join(testcafeDir, 'page-functions.js')
  const options = ESNextTestFileCompiler.getBabelOptions(file, code, { esm: false })
  const out = babel.transform(code, options).code
  const holder = { exports: undefined as unknown }
  new Function('require', 'module', out)(testcafeRequire, holder)
  return holder.exports as (...args: never[]) => unknown
}

const PAGE_FUNCTIONS: Array<[string, (...args: never[]) => unknown, Record<string, unknown>]> = [
  ['pageCall', pageCall, {}],
  ['pickTarget', pickTarget, { harnessedTarget: {} }],
  ['currentHref', currentHref, {}],
  ['browserPlatform', browserPlatform, {}],
]

function compile(fn: (...args: never[]) => unknown, dependencies: Record<string, unknown>): string {
  return compileClientFunction(
    asTestCafeLoadsIt(fn).toString(),
    dependencies,
    'ClientFunction',
    'ClientFunction',
  )
}

type Shim = (...args: never[]) => unknown

/** What Hammerhead puts in the page: its property accessors, which `processScript` calls. */
const HAMMERHEAD: Record<string, Shim> = {
  __get$: ((object: Record<string, unknown>, key: string) => object[key]) as Shim,
  __set$: ((object: Record<string, unknown>, key: string, value: unknown) => {
    object[key] = value
    return value
  }) as Shim,
  __call$: ((object: Record<string, Shim>, key: string) =>
    (...args: never[]) =>
      Reflect.apply(object[key] as Shim, object, args)) as Shim,
  __proc$: ((value: unknown) => value) as Shim,
  __get$Loc: ((location: unknown) => location) as Shim,
}

/** The compiled function, evaluated as the page evaluates it: `window`, Hammerhead and no more. */
function load(code: string, dependencies: Record<string, unknown>, page: unknown): unknown {
  const names = ['window', '__dependencies$', ...Object.keys(HAMMERHEAD)]
  return new Function(...names, `return ${code}`)(page, dependencies, ...Object.values(HAMMERHEAD))
}

describe('page functions, compiled by TestCafe', () => {
  for (const [name, fn, dependencies] of PAGE_FUNCTIONS) {
    it(`${name} needs no Babel helper`, () => {
      const code = compile(fn, dependencies)
      expect(code).not.toMatch(/\b_(?:objectSpread|objectWithoutProperties|toConsumableArray)/)
      expect(code).not.toMatch(
        /\b_(?:slicedToArray|toArray|iterableToArray|defineProperty|typeof)\b/,
      )
      expect(code).not.toMatch(/\b_(?:asyncToGenerator|classCallCheck|createClass|inherits)\b/)
      expect(code).not.toMatch(/\bregeneratorRuntime\b/)
    })
  }

  const OPS = [
    'count',
    'texts',
    'text',
    'value',
    'attribute',
    'enabled',
    'checked',
    'selected',
    'visible',
    'hidden',
    'resolve',
    'editable',
    'focus',
    'blur',
    'select',
    'box',
    'fileTarget',
  ] as const

  const element = {
    localName: 'select',
    multiple: false,
    dispatchEvent: () => true,
    value: 'v',
    textContent: ' t ',
    isContentEditable: false,
    getAttribute: () => null,
    closest: () => null,
    matches: () => false,
    focus: () => undefined,
    blur: () => undefined,
    options: [],
    selectedOptions: [],
    ownerDocument: { defaultView: null },
  }
  const resolver = {
    oneNow: () => element,
    one: () => Promise.resolve(element),
    allNow: () => [element],
    visible: () => true,
    box: () => ({ x: 1, y: 2, width: 3, height: 4 }),
    origin: () => ({ x: 0, y: 0 }),
    fileTarget: () => 'file',
  }

  function request(op: string): unknown {
    return {
      name: '__r',
      source: null,
      op,
      scope: [],
      selector: { by: 'testId', id: 'a' },
      options: { testIdAttribute: 'data-testid', timeout: 0 },
      arg: op === 'select' ? { values: [], target: 'x' } : 'role',
      lookup: 'now',
    }
  }

  function compiledPageCall(): (r: unknown) => unknown {
    const page: Record<string, unknown> = {
      location: { href: 'http://test/' },
      Event: class {},
      __r: resolver,
    }
    page.parent = page
    return load(compile(pageCall, {}), {}, page) as (r: unknown) => unknown
  }

  for (const op of OPS) {
    it(`answers ${op} in the compiled form`, async () => {
      const result = (await compiledPageCall()(request(op))) as { href: string }
      expect(result.href).toBe('http://test/')
    })
  }

  it('answers an operation that it does not know with undefined, at once', () => {
    const lookups: string[] = []
    const spy = { ...resolver, oneNow: () => (lookups.push('oneNow'), element) }
    const page: Record<string, unknown> = { location: { href: 'http://test/' }, __r: spy }
    page.parent = page
    const run = load(compile(pageCall, {}), {}, page) as (r: unknown) => unknown
    for (const op of [
      'nope',
      '',
      'Count',
      'constructor',
      'toString',
      'valueOf',
      'hasOwnProperty',
    ]) {
      expect(run(request(op))).toBeUndefined()
    }
    expect(run(request('__proto__'))).toBeUndefined()
    expect(lookups).toEqual([])
  })
})
