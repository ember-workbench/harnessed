import type { Rule } from 'eslint'

type Node = { type: string; [key: string]: unknown }

function property(member: Node): string | undefined {
  const key = member['property'] as Node
  return key?.type === 'Identifier' ? (key['name'] as string) : undefined
}

/**
 * Whether a call's callee chain passes through `.should.` — a `should` that is
 * itself chained on, as `@harnessed-ts/should` is. Cypress's `.should('…')` is
 * called, never chained on, so it is left alone.
 */
function throughShould(callee: Node): boolean {
  let current: Node | undefined = callee
  while (current !== undefined) {
    if (current.type === 'MemberExpression') {
      const object = current['object'] as Node
      if (object.type === 'MemberExpression' && property(object) === 'should') return true
      current = object
    } else if (current.type === 'CallExpression') {
      current = current['callee'] as Node
    } else {
      return false
    }
  }
  return false
}

/**
 * What a `should` chain can end in without an assertion: the words and the flags
 * of `@harnessed-ts/should`, and `should` itself. Another property can be one of
 * Chai's, such as `await banner.should.be.absent` with `@harnessed-ts/chai`.
 */
const NO_ASSERTION = new Set(
  'should not deep to be been is that which and has have with at of same does but still also'.split(
    ' ',
  ),
)

/** The last word of a `should` chain that asserts nothing, or undefined for anything else. */
function wordAtEnd(node: Node): string | undefined {
  if (node.type !== 'MemberExpression') return undefined
  const word = property(node)
  if (word === undefined || !NO_ASSERTION.has(word)) return undefined
  return word === 'should' || throughShould(node) ? word : undefined
}

/**
 * Every `@harnessed-ts/should` terminal returns a promise: reading the page goes
 * through a driver. Left floating, the assertion cannot fail the test — it fails
 * after the test has passed, or not at all. `no-floating-promises` catches this
 * with type information; this rule catches it without.
 *
 * A chain with no terminal, such as `await form.error.should.not`, checks nothing.
 */
const rule: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Require awaiting a `.should` assertion from @harnessed-ts/should, so its failure fails the test.',
      recommended: true,
    },
    schema: [],
    messages: {
      floating:
        '`{{call}}` on a `.should` chain returns a promise. Await it: an un-awaited assertion cannot fail the test.',
      noAssertion:
        'A `.should` chain that ends in `{{word}}` checks nothing. End it with an assertion call, such as `.be.null()`.',
    },
  },
  create(context) {
    const reportWord = (node: Rule.Node, value: Node): void => {
      const word = wordAtEnd(value)
      if (word === undefined) return
      context.report({ node, messageId: 'noAssertion', data: { word: `.${word}` } })
    }
    return {
      AwaitExpression(node) {
        reportWord(node, (node as unknown as Node)['argument'] as Node)
      },
      ExpressionStatement(statement) {
        const expression = (statement as unknown as Node)['expression'] as Node
        reportWord(statement, expression)
        if (expression.type !== 'CallExpression') return
        const callee = expression['callee'] as Node
        if (callee.type !== 'MemberExpression' || !throughShould(callee)) return
        context.report({
          node: statement,
          messageId: 'floating',
          data: { call: `.${property(callee) ?? 'call'}()` },
        })
      },
    }
  },
}

export default rule
