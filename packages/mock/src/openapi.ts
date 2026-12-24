/**
 * OpenAPI validation with no dependencies: a JSON Schema subset that covers what
 * OpenAPI 3.0 and 3.1 documents use, so a mock cannot drift from the API it
 * stands in for without a test saying so.
 */
import { bodyText } from './request'
import { compilePattern } from './url-pattern'
import type { CompiledPattern } from './url-pattern'
import type { MockReply, MockRequest } from './types'

/** Checks one exchange; returns readable problems, or `[]`. */
export interface ExchangeValidator {
  readonly name: string
  validateRequest?(request: MockRequest): string[] | Promise<string[]>
  validateReply?(request: MockRequest, reply: MockReply): string[] | Promise<string[]>
}

/** The JSON Schema keywords this validator reads; others are ignored. */
export interface SchemaObject {
  $ref?: string
  type?: string | string[]
  nullable?: boolean
  enum?: unknown[]
  const?: unknown
  format?: string
  pattern?: string
  minLength?: number
  maxLength?: number
  minimum?: number
  maximum?: number
  exclusiveMinimum?: number | boolean
  exclusiveMaximum?: number | boolean
  minItems?: number
  maxItems?: number
  items?: Schema | Schema[]
  properties?: Record<string, Schema>
  required?: string[]
  additionalProperties?: Schema
  allOf?: Schema[]
  anyOf?: Schema[]
  oneOf?: Schema[]
  not?: Schema
}

export type Schema = SchemaObject | boolean

interface MediaTypeObject {
  schema?: Schema
}

interface ParameterObject {
  $ref?: string
  name?: string
  in?: string
  required?: boolean
}

interface RequestBodyObject {
  $ref?: string
  required?: boolean
  content?: Record<string, MediaTypeObject>
}

interface ResponseObject {
  $ref?: string
  description?: string
  content?: Record<string, MediaTypeObject>
}

export interface OperationObject {
  parameters?: ParameterObject[]
  requestBody?: RequestBodyObject
  responses?: Record<string, ResponseObject>
}

type Method = 'get' | 'put' | 'post' | 'delete' | 'options' | 'head' | 'patch' | 'trace'

export type PathItemObject = { [M in Method]?: OperationObject } & {
  parameters?: ParameterObject[]
}

/** What this validator reads of an OpenAPI 3.0 or 3.1 document. */
export interface OpenApiDocument {
  openapi: string
  servers?: { url: string }[]
  paths: Record<string, PathItemObject>
  components?: Record<string, unknown>
}

export interface OpenApiOptions {
  /** What to check. Defaults to `'both'`. */
  validate?: 'requests' | 'responses' | 'both'
  /**
   * When true (the default), a mocked request that no operation in the document
   * describes is itself a failure — the mock is answering an endpoint the API
   * does not have.
   */
  strict?: boolean
}

const METHODS: Method[] = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace']

interface Operation {
  method: string
  path: string
  pattern: CompiledPattern
  definition: OperationObject & { parameters: ParameterObject[] }
}

function serverBase(doc: OpenApiDocument): string {
  const url = doc.servers?.[0]?.url ?? ''
  // Absolute or relative; only the path counts, since a pattern matches any origin.
  const path = /^[a-z]+:\/\//i.test(url) ? new URL(url).pathname : url
  return path.replace(/\/$/, '')
}

/** Every operation of the document, literal paths before templated ones. */
function operationsOf(doc: OpenApiDocument): Operation[] {
  const base = serverBase(doc)
  const operations: Operation[] = []
  for (const [path, item] of Object.entries(doc.paths)) {
    for (const method of METHODS) {
      const definition = item[method]
      if (definition === undefined) continue
      operations.push({
        method: method.toUpperCase(),
        path,
        pattern: compilePattern(`${base}${path}`),
        definition: {
          ...definition,
          parameters: [...(item.parameters ?? []), ...(definition.parameters ?? [])],
        },
      })
    }
  }
  // So `/users/me` wins over `/users/{id}`.
  const params = ({ path }: Operation): number => path.match(/\{/g)?.length ?? 0
  return operations.sort((a, b) => params(a) - params(b))
}

/**
 * A validator for `mock(env, { validators: [openApi(doc)] })` — or pass the
 * document as `openapi` and this is built for you.
 */
export function openApi(doc: OpenApiDocument, options?: OpenApiOptions): ExchangeValidator {
  const operations = operationsOf(doc)
  const mode = options?.validate ?? 'both'
  const strict = options?.strict ?? true
  const find = (request: MockRequest): Operation | undefined =>
    operations.find(op => op.method === request.method && op.pattern.match(request.url) !== null)
  const label = (request: MockRequest): string => `${request.method} ${request.url.pathname}`
  const missing = (request: MockRequest): string[] =>
    strict ? [`no operation in the OpenAPI document matches ${label(request)}`] : []

  return {
    name: 'OpenAPI',
    validateRequest(request) {
      if (mode === 'responses') return []
      const op = find(request)
      if (op === undefined) return missing(request)
      return [...queryProblems(doc, op, request), ...bodyProblems(doc, op, request)]
    },
    validateReply(request, reply) {
      if (mode === 'requests' || reply.fault !== undefined || reply.passthrough === true) return []
      const op = find(request)
      if (op === undefined) return missing(request)
      return replyProblems(doc, op, reply)
    },
  }
}

/** Required query parameters of the operation that the request leaves out. */
function queryProblems(doc: OpenApiDocument, op: Operation, request: MockRequest): string[] {
  const problems: string[] = []
  for (const param of op.definition.parameters) {
    const resolved = resolveRef(doc, param)
    if (
      resolved.in === 'query' &&
      resolved.required === true &&
      resolved.name !== undefined &&
      request.query[resolved.name] === undefined
    ) {
      problems.push(
        `${op.method} ${op.path}: required query parameter "${resolved.name}" is missing`,
      )
    }
  }
  return problems
}

function bodyProblems(doc: OpenApiDocument, op: Operation, request: MockRequest): string[] {
  const body = op.definition.requestBody && resolveRef(doc, op.definition.requestBody)
  if (body === undefined) return []
  const schema = jsonSchemaOf(body.content)
  if (request.rawBody === null || bodyText(request.rawBody) === '') {
    return body.required === true ? [`${op.method} ${op.path}: request body is required`] : []
  }
  if (schema === undefined) return []
  return validateSchema(doc, schema, request.body, '').map(
    issue => `${op.method} ${op.path} request body${issue}`,
  )
}

/** What the operation declares for a status: the status itself, its range, or the default. */
function declaredResponse(op: Operation, status: string): ResponseObject | undefined {
  const responses = op.definition.responses ?? {}
  return responses[status] ?? responses[`${status[0]}XX`] ?? responses['default']
}

function replyProblems(doc: OpenApiDocument, op: Operation, reply: MockReply): string[] {
  const status = String(reply.status)
  const declared = declaredResponse(op, status)
  if (declared === undefined) return [`${op.method} ${op.path}: status ${status} is not documented`]
  const schema = jsonSchemaOf(resolveRef(doc, declared).content)
  if (schema === undefined || !/json/i.test(reply.headers['content-type'] ?? '')) return []
  let value: unknown
  try {
    value = JSON.parse(reply.body === null ? 'null' : bodyText(reply.body))
  } catch {
    return [`${op.method} ${op.path} ${status}: body is not valid JSON`]
  }
  return validateSchema(doc, schema, value, '').map(
    issue => `${op.method} ${op.path} ${status} response${issue}`,
  )
}

function jsonSchemaOf(content: Record<string, MediaTypeObject> | undefined): Schema | undefined {
  if (content === undefined) return undefined
  const key =
    Object.keys(content).find(type => /json/i.test(type)) ??
    Object.keys(content).find(type => type === '*/*')
  return key === undefined ? undefined : content[key]?.schema
}

function resolveRef<T>(doc: OpenApiDocument, value: T): T {
  let current: unknown = value
  for (
    let depth = 0;
    current !== null && typeof current === 'object' && '$ref' in current;
    depth++
  ) {
    const ref = String((current as { $ref: unknown }).$ref)
    if (depth > 32) throw new Error(`harnessed: $ref cycle at ${ref}`)
    if (!ref.startsWith('#/'))
      throw new Error(`harnessed: only local $refs are supported, got ${ref}`)
    current = ref
      .slice(2)
      .split('/')
      .reduce<unknown>(
        (node, part) =>
          typeof node === 'object' && node !== null
            ? (node as Record<string, unknown>)[part.replace(/~1/g, '/').replace(/~0/g, '~')]
            : undefined,
        doc,
      )
    if (current === undefined) throw new Error(`harnessed: $ref ${ref} does not resolve`)
  }
  return current as T
}

function typeOf(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number'
  return typeof value
}

const FORMATS: Record<string, RegExp> = {
  'date-time': /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/i,
  date: /^\d{4}-\d{2}-\d{2}$/,
  email: /^[^@\s]+@[^@\s]+$/,
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  uri: /^[a-z][a-z0-9+.-]*:/i,
}

/** Returns issues as `" at /path: message"` suffixes. */
export function validateSchema(
  doc: OpenApiDocument,
  input: Schema,
  value: unknown,
  at: string,
): string[] {
  const schema = resolveRef(doc, input)
  if (typeof schema === 'boolean')
    return schema ? [] : [` at ${at || '/'}: no value is allowed here`]
  if (value === null && schema.nullable === true) return []

  // The recursion into a part or a child is made here and nowhere else, so a level of the
  // value costs one frame of the stack, as it did when this was one function: a deep body
  // still validates.
  const issues: string[] = []
  for (const part of schema.allOf ?? []) issues.push(...validateSchema(doc, part, value, at))
  issues.push(...combinatorIssues(doc, schema, value, at))
  const typeIssue = typeProblem(schema, value, at)
  if (typeIssue !== undefined) return [...issues, typeIssue]
  issues.push(...valueIssues(schema, value, at))
  for (const step of shapeSteps(schema, value, at)) {
    if (typeof step === 'string') issues.push(step)
    else issues.push(...validateSchema(doc, step.schema, step.value, step.at))
  }
  return issues
}

/** A message, or a part of the value that is still to be validated against its own schema. */
type Step = string | { schema: Schema; value: unknown; at: string }

/** The keywords of the kind of the value, in order: messages, and the children to validate. */
function shapeSteps(schema: SchemaObject, value: unknown, at: string): Step[] {
  if (typeof value === 'string') return stringIssues(schema, value, at)
  if (typeof value === 'number') return numberIssues(schema, value, at)
  if (Array.isArray(value)) return arraySteps(schema, value, at)
  if (typeOf(value) === 'object') return objectSteps(schema, value as Record<string, unknown>, at)
  return []
}

const issueAt =
  (at: string) =>
  (message: string): string =>
    ` at ${at || '/'}: ${message}`

/** The `anyOf`, `oneOf` and `not` keywords, in that order. `allOf` is read before them. */
function combinatorIssues(
  doc: OpenApiDocument,
  schema: SchemaObject,
  value: unknown,
  at: string,
): string[] {
  const here = issueAt(at)
  const passes = (part: Schema): boolean => validateSchema(doc, part, value, at).length === 0
  const issues: string[] = []
  if (schema.anyOf !== undefined && !schema.anyOf.some(passes)) {
    issues.push(here('matches none of anyOf'))
  }
  if (schema.oneOf !== undefined) {
    const passing = schema.oneOf.filter(passes).length
    if (passing !== 1) issues.push(here(`matches ${passing} of oneOf, expected exactly 1`))
  }
  if (schema.not !== undefined && passes(schema.not)) {
    issues.push(here('matches a schema it must not'))
  }
  return issues
}

/** The issue of a value of the wrong `type`, or `undefined` when the type fits. */
function typeProblem(schema: SchemaObject, value: unknown, at: string): string | undefined {
  if (schema.type === undefined) return undefined
  const types = Array.isArray(schema.type) ? schema.type : [schema.type]
  const actual = typeOf(value)
  const ok = types.some(type => type === actual || (type === 'number' && actual === 'integer'))
  return ok ? undefined : issueAt(at)(`expected ${types.join(' or ')}, got ${actual}`)
}

/** The `enum` and `const` keywords. */
function valueIssues(schema: SchemaObject, value: unknown, at: string): string[] {
  const here = issueAt(at)
  const issues: string[] = []
  if (schema.enum !== undefined && !schema.enum.some(item => deepEqual(item, value))) {
    issues.push(here(`${JSON.stringify(value)} is not one of ${JSON.stringify(schema.enum)}`))
  }
  if ('const' in schema && !deepEqual(schema.const, value)) {
    issues.push(here(`expected ${JSON.stringify(schema.const)}`))
  }
  return issues
}

/** Patterns are Unicode, but documents also use escapes such as `\\_`, which that mode refuses. */
function patternOf(source: string): RegExp {
  try {
    return new RegExp(source, 'u')
  } catch {
    return new RegExp(source)
  }
}

/** A keyword with a limit: whether the value breaks it, and what to say then. */
type Rule<Limit> = [
  limit: Limit | undefined,
  breaks: (limit: Limit) => boolean,
  message: (limit: Limit) => string,
]

/** The messages of the rules that are set and broken, in order. */
function broken<Limit>(rules: readonly Rule<Limit>[], at: string): string[] {
  return rules.flatMap(([limit, breaks, message]) =>
    limit !== undefined && breaks(limit) ? [issueAt(at)(message(limit))] : [],
  )
}

function stringIssues(schema: SchemaObject, value: string, at: string): Step[] {
  const lengths: Rule<number>[] = [
    [schema.minLength, limit => value.length < limit, limit => `shorter than ${limit}`],
    [schema.maxLength, limit => value.length > limit, limit => `longer than ${limit}`],
  ]
  const texts: Rule<string>[] = [
    [
      schema.pattern,
      pattern => !patternOf(pattern).test(value),
      pattern => `does not match ${pattern}`,
    ],
    [
      schema.format,
      format => FORMATS[format]?.test(value) === false,
      format => `is not a valid ${format}`,
    ],
  ]
  return [...broken(lengths, at), ...broken(texts, at)]
}

/** The boolean form of the exclusive limits, from OpenAPI 3.0, is not read. */
const numeric = (limit: number | boolean | undefined): number | undefined =>
  typeof limit === 'number' ? limit : undefined

function numberIssues(schema: SchemaObject, value: number, at: string): Step[] {
  const rules: Rule<number>[] = [
    [schema.minimum, limit => value < limit, limit => `below minimum ${limit}`],
    [schema.maximum, limit => value > limit, limit => `above maximum ${limit}`],
    [numeric(schema.exclusiveMinimum), limit => value <= limit, limit => `not above ${limit}`],
    [numeric(schema.exclusiveMaximum), limit => value >= limit, limit => `not below ${limit}`],
  ]
  return broken(rules, at)
}

function arraySteps(schema: SchemaObject, value: unknown[], at: string): Step[] {
  const here = issueAt(at)
  const issues: Step[] = []
  if (schema.minItems !== undefined && value.length < schema.minItems) {
    issues.push(here(`fewer than ${schema.minItems} items`))
  }
  if (schema.maxItems !== undefined && value.length > schema.maxItems) {
    issues.push(here(`more than ${schema.maxItems} items`))
  }
  const items = schema.items
  if (items !== undefined && !Array.isArray(items)) {
    value.forEach((item, index) =>
      issues.push({ schema: items, value: item, at: `${at}/${index}` }),
    )
  }
  return issues
}

function objectSteps(schema: SchemaObject, record: Record<string, unknown>, at: string): Step[] {
  const missing = (schema.required ?? []).filter(key => !Object.hasOwn(record, key))
  return [
    ...missing.map(key => issueAt(at)(`missing required property "${key}"`)),
    ...Object.entries(record).flatMap(([key, value]) => propertySteps(schema, key, value, at)),
  ]
}

/** One property against its own schema, else against `additionalProperties`. */
function propertySteps(schema: SchemaObject, key: string, value: unknown, at: string): Step[] {
  const properties = schema.properties ?? {}
  const additional = schema.additionalProperties
  const declared = Object.hasOwn(properties, key) ? properties[key] : undefined
  if (declared !== undefined) return [{ schema: declared, value, at: `${at}/${key}` }]
  if (additional === false) return [issueAt(at)(`unexpected property "${key}"`)]
  return typeof additional === 'object' ? [{ schema: additional, value, at: `${at}/${key}` }] : []
}

function deepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

// ------------------------------------------------------------- typed routes

/** Paths of an openapi-typescript `paths` type that declare `method`. */
export type PathsWith<Paths, Method extends string> = {
  [P in keyof Paths]: Paths[P] extends Record<Method, infer Op>
    ? Op extends undefined | never
      ? never
      : P
    : never
}[keyof Paths] &
  string

type OperationOf<Paths, P extends keyof Paths, Method extends string> =
  Paths[P] extends Record<Method, infer Op> ? Op : never

/** Path params declared by an operation, as strings — the way they arrive in a URL. */
export type OpenApiParams<Op> = Op extends { parameters: { path: infer P } }
  ? P extends Record<string, unknown>
    ? { [K in keyof P]: string }
    : Record<never, never>
  : Record<never, never>

/** The JSON body of an operation's success responses. */
export type OpenApiResponse<Op> = Op extends { responses: infer R }
  ? {
      [S in keyof R]: S extends 200 | 201 | 202 | 203 | 206 | '200' | '201' | '2XX' | 'default'
        ? R[S] extends { content: { 'application/json': infer B } }
          ? B
          : never
        : never
    }[keyof R]
  : unknown

export type OpenApiRequestBody<Op> = Op extends {
  requestBody?: { content: { 'application/json': infer B } }
}
  ? B
  : unknown

export type { OperationOf }
