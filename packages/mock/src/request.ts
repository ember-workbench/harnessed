import type { GraphQLRequest, MockRequest, RawRequest } from './types'

const decoder = new TextDecoder()

export function bodyText(body: RawRequest['body']): string {
  if (body === null) return ''
  return typeof body === 'string' ? body : decoder.decode(body)
}

export function lowerHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(headers)) out[key.toLowerCase()] = value
  return out
}

/** A repeated key keeps its last value. */
export function queryRecord(url: URL): Record<string, string> {
  const out: Record<string, string> = {}
  url.searchParams.forEach((value, key) => {
    out[key] = value
  })
  return out
}

/** Parses a multipart body's text fields. Files come back as their content. */
function parseMultipart(body: string, contentType: string): Record<string, string | string[]> {
  const boundary = /boundary=("?)([^";]+)\1/i.exec(contentType)?.[2]
  const out: Record<string, string | string[]> = {}
  if (boundary === undefined) return out
  for (const part of body.split(`--${boundary}`)) {
    const split = part.indexOf('\r\n\r\n')
    if (split === -1) continue
    const head = part.slice(0, split)
    const name = /name="([^"]*)"/i.exec(head)?.[1]
    if (name === undefined) continue
    const value = part.slice(split + 4).replace(/\r\n$/, '')
    add(out, name, value)
  }
  return out
}

function add(out: Record<string, string | string[]>, key: string, value: string): void {
  const existing = out[key]
  if (existing === undefined) out[key] = value
  else if (Array.isArray(existing)) existing.push(value)
  else out[key] = [existing, value]
}

/** Whether the body is JSON: by its type, or by its first character when it has none. */
function isJson(type: string, body: string): boolean {
  return type.includes('json') || (type === '' && /^\s*[[{]/.test(body))
}

function formFields(body: string): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {}
  new URLSearchParams(body).forEach((value, key) => add(out, key, value))
  return out
}

/** The body, read the way its content type says to. */
export function parseBody(raw: RawRequest['body'], contentType: string | undefined): unknown {
  if (raw === null) return null
  const textBody = bodyText(raw)
  if (textBody === '') return null
  const type = (contentType ?? '').toLowerCase()
  if (isJson(type, textBody)) return jsonOr(textBody, textBody)
  if (type.includes('application/x-www-form-urlencoded')) return formFields(textBody)
  if (type.includes('multipart/form-data')) return parseMultipart(textBody, contentType!)
  return textBody
}

function jsonOr(value: string, fallback: unknown): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return fallback
  }
}

const OPERATION = /^\s*(query|mutation|subscription)\b\s*([A-Za-z_][A-Za-z0-9_]*)?/m

interface GraphQLPayload {
  query?: unknown
  operationName?: unknown
  variables?: unknown
}

/** The operation as it was sent: in the query string of a GET, or in the body. */
function payloadOf(method: string, url: URL, body: unknown): GraphQLPayload | undefined {
  const search = url.searchParams
  if (method === 'GET' && search.has('query')) {
    const variables = search.get('variables')
    return {
      query: search.get('query'),
      operationName: search.get('operationName') ?? undefined,
      variables: variables === null ? {} : jsonOr(variables, {}),
    }
  }
  return typeof body === 'object' && body !== null && 'query' in body ? body : undefined
}

/** The type and the name in the first header of a query. */
function headerOf(query: string): Pick<GraphQLRequest, 'operationType' | 'operationName'> {
  const header = OPERATION.exec(query)
  // An anonymous shorthand `{ … }` is a query.
  const shorthand = /^\s*\{/.test(query) ? 'query' : undefined
  return {
    operationType: (header?.[1] ?? shorthand) as GraphQLRequest['operationType'],
    operationName: header?.[2],
  }
}

/** Reads a GraphQL operation from a POST body or a GET query string. */
export function parseGraphQL(method: string, url: URL, body: unknown): GraphQLRequest | undefined {
  const { query, operationName, variables } = payloadOf(method, url, body) ?? {}
  if (typeof query !== 'string') return undefined
  const header = headerOf(query)
  const named = typeof operationName === 'string' && operationName !== ''
  return {
    operationName: named ? operationName : header.operationName,
    operationType: header.operationType,
    query,
    variables: (variables as Record<string, unknown> | undefined) ?? {},
  }
}

/** What every handler is called with. Parsing is done once, here. */
export function toMockRequest<State>(
  raw: RawRequest,
  params: Record<string, string>,
  state: State,
): MockRequest<Record<string, string>, State> {
  const url = new URL(raw.url)
  const headers = lowerHeaders(raw.headers)
  const method = raw.method.toUpperCase()
  const body = parseBody(raw.body, headers['content-type'])
  return {
    method,
    url,
    headers,
    params,
    query: queryRecord(url),
    body,
    rawBody: raw.body,
    text: () => bodyText(raw.body),
    json: <T>() => JSON.parse(bodyText(raw.body)) as T,
    graphql: parseGraphQL(method, url, body),
    state,
  }
}
