import { networkError, reply } from './builders'
import { HANDLER } from './handler'
import type { HandlerDefinition } from './handler'
import { bodyText } from './request'
import type { ObservedExchange } from './transport'
import type { MockReply, MockRequest, RawRequest } from './types'

/** The subset of HAR 1.2 this package reads and writes. */
export interface Har {
  log: {
    version: string
    creator: { name: string; version: string }
    entries: HarEntry[]
  }
}

export interface HarEntry {
  startedDateTime: string
  time: number
  request: {
    method: string
    url: string
    httpVersion: string
    headers: { name: string; value: string }[]
    queryString: { name: string; value: string }[]
    postData?: { mimeType: string; text: string }
    headersSize: number
    bodySize: number
    cookies: unknown[]
  }
  response: {
    status: number
    statusText: string
    httpVersion: string
    headers: { name: string; value: string }[]
    content: { size: number; mimeType: string; text?: string; encoding?: 'base64' }
    redirectURL: string
    headersSize: number
    bodySize: number
    cookies: unknown[]
  }
  cache: Record<string, never>
  timings: { send: number; wait: number; receive: number }
}

export interface FromHarOptions {
  /**
   * `'url'` (the default) answers by method and full URL; `'url+body'` also
   * requires the request body to equal the recorded one.
   */
  match?: 'url' | 'url+body'
  /** Only replay entries whose URL this accepts — e.g. to leave assets alone. */
  filter?: (url: string) => boolean
  /**
   * Match on path and query only, ignoring the recorded origin — to replay a
   * recording made against staging on a local server.
   */
  anyOrigin?: boolean
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
  return out
}

function bytesToBase64(value: Uint8Array): string {
  let binary = ''
  for (const byte of value) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** The recorded headers as a reply takes them. A repeated one keeps each of its values. */
function replayedHeaders(recorded: readonly { name: string; value: string }[]) {
  const headers: Record<string, string> = {}
  for (const { name, value } of recorded) {
    const key = name.toLowerCase()
    if (/^(content-length|content-encoding|transfer-encoding)$/.test(key)) continue
    const before = headers[key]
    // Cookies are the exception to the comma: a transport splits them on newlines.
    const separator = key === 'set-cookie' ? '\n' : ', '
    headers[key] = before === undefined ? value : `${before}${separator}${value}`
  }
  return headers
}

function bodyOf({ text, encoding }: HarEntry['response']['content']): string | Uint8Array | null {
  if (text === undefined) return null
  return encoding === 'base64' ? base64ToBytes(text) : text
}

function recordedReply({ status, headers, content }: HarEntry['response']): MockReply {
  // A browser records 0 for a request that got no response, and Playwright -1.
  if (status <= 0) return networkError()
  return reply(bodyOf(content), content.mimeType || undefined, {
    status,
    headers: replayedHeaders(headers),
  })
}

const ORIGIN = '[a-z][a-z0-9+.-]*://[^/]+'

function patternOf(href: string, anyOrigin: boolean): RegExp {
  if (!anyOrigin) return new RegExp(`^${escapeRegExp(href)}$`)
  const path = href.replace(new RegExp(`^${ORIGIN}`, 'i'), '')
  return new RegExp(`^${ORIGIN}${escapeRegExp(path)}$`, 'i')
}

const withoutHash = (url: string): string => url.split('#')[0]!

function handlerOf({ request, response }: HarEntry, options: FromHarOptions): HandlerDefinition {
  const href = withoutHash(request.url)
  const sameBody = ({ rawBody }: MockRequest): boolean =>
    bodyText(rawBody) === (request.postData?.text ?? '')
  return {
    [HANDLER]: true,
    method: request.method.toUpperCase(),
    pattern: patternOf(href, options.anyOrigin === true),
    respond: recordedReply(response),
    name: `HAR ${request.method} ${href}`,
    predicates: options.match === 'url+body' ? [sameBody] : [],
  }
}

/**
 * Compiles a HAR into handlers. Repeated requests replay in recorded order: each
 * entry answers once, and the last one for a URL keeps answering.
 */
export function harHandlers(har: Har, options?: FromHarOptions): HandlerDefinition[] {
  const entries = har.log.entries.filter(entry => options?.filter?.(entry.request.url) ?? true)
  const keyOf = ({ request }: HarEntry): string =>
    `${request.method} ${withoutHash(request.url)}${
      options?.match === 'url+body' ? ` ${request.postData?.text ?? ''}` : ''
    }`
  const last = new Map(entries.map(entry => [keyOf(entry), entry]))
  const handlers = entries.map(entry => {
    const handler = handlerOf(entry, options ?? {})
    // Every entry but the last for its URL answers once, in recorded order.
    return last.get(keyOf(entry)) === entry ? handler : { ...handler, times: 1 }
  })
  // Last registered wins, so the earliest entry has to sit on top.
  return handlers.reverse()
}

function pairs(record: Record<string, string>): { name: string; value: string }[] {
  return Object.entries(record).map(([name, value]) => ({ name, value }))
}

const TEXT_TYPE = /^(text\/|application\/(json|xml|javascript|[a-z.+-]*\+(json|xml)))/i

/** The body as text, or as base64 when its type is not text. */
function contentOf(
  body: ObservedExchange['body'],
  mimeType: string,
): HarEntry['response']['content'] {
  if (body === null) return { size: 0, mimeType }
  const size = body.length
  if (typeof body === 'string' || TEXT_TYPE.test(mimeType)) {
    return { size, mimeType, text: bodyText(body) }
  }
  return { size, mimeType, text: bytesToBase64(body), encoding: 'base64' }
}

function requestOf({ method, url, headers, body }: RawRequest): HarEntry['request'] {
  const { href, searchParams } = new URL(url)
  const text = body === null ? undefined : bodyText(body)
  return {
    method: method.toUpperCase(),
    url: href,
    httpVersion: 'HTTP/1.1',
    headers: pairs(headers),
    queryString: [...searchParams].map(([name, value]) => ({ name, value })),
    headersSize: -1,
    bodySize: text?.length ?? 0,
    cookies: [],
    ...(text === undefined ? {} : { postData: { mimeType: headers['content-type'] ?? '', text } }),
  }
}

function responseOf({ status, statusText, headers, body }: ObservedExchange): HarEntry['response'] {
  const content = contentOf(body, headers['content-type'] ?? '')
  return {
    status,
    statusText,
    httpVersion: 'HTTP/1.1',
    headers: pairs(headers),
    content,
    redirectURL: headers['location'] ?? '',
    headersSize: -1,
    bodySize: content.size,
    cookies: [],
  }
}

/** Builds a HAR from observed exchanges. */
export function toHar(exchanges: readonly ObservedExchange[]): Har {
  const entries = exchanges.map((exchange): HarEntry => ({
    startedDateTime: new Date(exchange.startedAt).toISOString(),
    time: exchange.durationMs,
    request: requestOf(exchange.request),
    response: responseOf(exchange),
    cache: {},
    timings: { send: 0, wait: exchange.durationMs, receive: 0 },
  }))
  return {
    log: { version: '1.2', creator: { name: '@harnessed-ts/mock', version: '1' }, entries },
  }
}
