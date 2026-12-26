import type { Rule, Scope } from 'eslint'

/** The route builders a harnessed mock offers; `.reply()` ends their chain. */
const ROUTE_METHODS = new Set([
  'get',
  'post',
  'put',
  'patch',
  'delete',
  'head',
  'options',
  'all',
  'route',
])
const GRAPHQL_METHODS = new Set(['query', 'mutation', 'operation'])
/** Methods on the mock itself that install before resolving. */
const INSTALLS = new Set(['use', 'useDefaults', 'useFor', 'useMsw', 'fromHar', 'ready'])
/** Calls that return a harnessed mock. */
const FACTORIES = new Set(['mock', 'typedApi'])

type Node = { type: string; parent?: Node; [key: string]: unknown }

function property(member: Node): string | undefined {
  const key = member['property'] as Node
  return key?.type === 'Identifier' ? (key['name'] as string) : undefined
}

function resolveInit(identifier: Node, scope: Scope.Scope): Node | null | undefined {
  const name = identifier['name'] as string
  let current: Scope.Scope | null = scope
  while (current !== null) {
    const variable = current.set.get(name)
    if (variable !== undefined) {
      const def = variable.defs[0]
      if (def?.type !== 'Variable') return undefined
      return (def.node as unknown as Node)['init'] as Node | null
    }
    current = current.upper
  }
  return undefined
}

/**
 * Whether `node` is a harnessed mock: a `mock(…)` or `typedApi(…)` call, a
 * variable initialised from one, or something named `mocks` — the fixture,
 * `world.mocks`, a play function's `context.mocks`.
 */
function isMock(start: Node | undefined, scope: Scope.Scope): boolean {
  // `var a = b; var b = a` leads back to where it started.
  const seen = new Set<Node>()
  let node: Node | null | undefined = start
  while (node !== undefined && node !== null && !seen.has(node)) {
    seen.add(node)
    if (node.type === 'AwaitExpression') node = node['argument'] as Node
    else if (node.type === 'Identifier' && node['name'] !== 'mocks') node = resolveInit(node, scope)
    else return readsAsMock(node)
  }
  return false
}

/** A call of a factory, or the name `mocks`. */
function readsAsMock(node: Node): boolean {
  if (node.type === 'CallExpression') {
    const callee = node['callee'] as Node
    return callee.type === 'Identifier' && FACTORIES.has(callee['name'] as string)
  }
  return node.type === 'Identifier' || property(node) === 'mocks'
}

/** Walks `x.get(…).once().delay(…)` back to `x`, if the chain starts at a route method. */
function routeRoot(call: Node): Node | undefined {
  let current: Node | undefined = call
  while (current?.type === 'CallExpression') {
    const callee = current['callee'] as Node
    if (callee.type !== 'MemberExpression') return undefined
    const name = property(callee)
    const object = callee['object'] as Node
    if (name !== undefined && ROUTE_METHODS.has(name)) return object
    current = object
  }
  return undefined
}

/** Whether `object.name(…)` is `mock.graphql.query(…)` or kin, on a harnessed mock. */
function installsGraphql(name: string, object: Node, scope: Scope.Scope): boolean {
  if (!GRAPHQL_METHODS.has(name) || object.type !== 'MemberExpression') return false
  return property(object) === 'graphql' && isMock(object['object'] as Node, scope)
}

/** Whether `object.name(…)` installs a harnessed mock. */
function installsMock(name: string, object: Node, scope: Scope.Scope): boolean {
  if (name === 'reply') return isMock(routeRoot(object), scope)
  if (INSTALLS.has(name)) return isMock(object, scope)
  return installsGraphql(name, object, scope)
}

/**
 * Registering a mock returns a promise that resolves once the runner is
 * intercepting. Left floating, a request fired straight after can go
 * unanswered — the flake this whole library exists to remove — and a rejection
 * (a runner that cannot mock, say) is never reported.
 */
const rule: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Require awaiting `.reply()`, `.use()` and the other calls that install a harnessed mock, so the runner is intercepting before the page makes its requests.',
      recommended: true,
    },
    schema: [],
    messages: {
      floating:
        '`{{call}}` resolves once the runner is intercepting. Await it: otherwise a request fired straight after can go unanswered, and a failure to install goes unreported.',
    },
  },
  create(context) {
    /** The method a bare, unawaited call statement installs a mock with, if it does. */
    function floatingInstall(statement: Rule.Node): string | undefined {
      const expression = (statement as unknown as Node)['expression'] as Node
      if (expression.type !== 'CallExpression') return undefined
      const callee = expression['callee'] as Node
      if (callee.type !== 'MemberExpression') return undefined
      const name = property(callee)
      if (name === undefined) return undefined
      const scope = context.sourceCode.getScope(statement)
      const object = callee['object'] as Node
      return installsMock(name, object, scope) ? name : undefined
    }

    return {
      ExpressionStatement(statement) {
        const name = floatingInstall(statement)
        if (name !== undefined) {
          context.report({ node: statement, messageId: 'floating', data: { call: `.${name}()` } })
        }
      },
    }
  },
}

export default rule
