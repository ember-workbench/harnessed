/**
 * GraphQL schema validation for mocks, from its own entry point because it needs
 * the `graphql` package — an optional peer dependency.
 *
 * ```ts
 * import { graphqlSchema } from '@harnessed-ts/mock/graphql'
 * mock(env, { validators: [graphqlSchema(sdl)] })
 * ```
 */
import { buildSchema, execute, parse, validate } from 'graphql'
import type { DocumentNode, GraphQLFieldResolver, GraphQLSchema } from 'graphql'
import type { ExchangeValidator } from './openapi'
import { bodyText } from './request'
import type { GraphQLRequest } from './types'

// Reads each field by its response key, so aliased fields resolve from the
// mocked data exactly as the client will read them.
const byResponseKey: GraphQLFieldResolver<unknown, unknown> = (source, _args, _context, info) =>
  typeof source === 'object' && source !== null
    ? (source as Record<string, unknown>)[info.path.key as string]
    : undefined

const labelOf = (operation: GraphQLRequest): string =>
  `GraphQL ${operation.operationName ?? 'operation'}`

/** Reads the mocked data through the schema, and gives each problem it meets. */
async function resultProblems(
  schema: GraphQLSchema,
  document: DocumentNode,
  operation: GraphQLRequest,
  data: unknown,
): Promise<string[]> {
  const { operationName, variables } = operation
  const executed = await execute({
    schema,
    document,
    rootValue: data,
    variableValues: variables,
    ...(operationName === undefined ? {} : { operationName }),
    fieldResolver: byResponseKey,
  })
  return (executed.errors ?? []).map(({ path, message }) => {
    const where = path === undefined ? '' : ` at ${path.join('.')}`
    return `${labelOf(operation)} result${where}: ${message}`
  })
}

/**
 * Checks each GraphQL operation the app sends against the schema, and each
 * mocked result against the operation — a field the schema lacks, a string
 * where it says `Int`, or a `null` in a non-null field all fail the test.
 */
export function graphqlSchema(sdl: string | GraphQLSchema): ExchangeValidator {
  const schema = typeof sdl === 'string' ? buildSchema(sdl) : sdl
  const documents = new Map<string, DocumentNode | Error>()
  const parsed = (query: string): DocumentNode | Error => {
    let document = documents.get(query)
    if (document === undefined) {
      try {
        document = parse(query)
      } catch (error) {
        document = error as Error
      }
      documents.set(query, document)
    }
    return document
  }

  return {
    name: 'GraphQL schema',
    validateRequest(request) {
      const operation = request.graphql
      if (operation === undefined) return []
      const document = parsed(operation.query)
      if (document instanceof Error) return [`GraphQL syntax error: ${document.message}`]
      return validate(schema, document).map(error => `${labelOf(operation)}: ${error.message}`)
    },
    async validateReply(request, reply) {
      const operation = request.graphql
      if (operation === undefined || reply.fault !== undefined || reply.body === null) return []
      const document = parsed(operation.query)
      if (document instanceof Error) return []
      let result: { data?: unknown; errors?: unknown } | null
      try {
        result = JSON.parse(bodyText(reply.body))
      } catch {
        return [`${labelOf(operation)}: the mocked result is not JSON`]
      }
      const data = result?.data ?? null
      return data === null ? [] : resultProblems(schema, document, operation, data)
    },
  }
}
