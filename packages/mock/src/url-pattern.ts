/**
 * URL matching, shared by every adapter so no runner re-implements it.
 *
 * - `'/users/:id'` — a path on any origin, with named segments.
 * - `'https://api.example.com/users/:id'` — the origin is pinned too.
 * - `*` matches within one segment, `**` across any number of them.
 * - A `RegExp` is tested against the whole URL.
 */

export type UrlPattern = string | RegExp

/** `{ id: string }` for `'/users/:id'`, so a handler's params are checked against its path. */
export type PathParams<Path> = Path extends string
  ? string extends Path
    ? Record<string, string>
    : ParamsOf<StripQuery<Path>>
  : Record<string, string>

type StripQuery<P extends string> = P extends `${infer Head}?${string}` ? Head : P
type ParamsOf<P extends string> = P extends `${string}:${infer Rest}`
  ? Rest extends `${infer Name}/${infer Tail}`
    ? { [K in CleanName<Name>]: string } & ParamsOf<`/${Tail}`>
    : { [K in CleanName<Rest>]: string }
  : P extends `${string}{${infer Name}}${infer Tail}`
    ? { [K in Name]: string } & ParamsOf<Tail>
    : Record<never, never>
// A segment may carry a suffix after its param, such as `:id.json`.
type CleanName<N extends string> = N extends `${infer Name}.${string}` ? Name : N

export interface CompiledPattern {
  /** As written, for messages. */
  readonly source: string
  /** Named params when the URL matches, else `null`. */
  match(url: URL): Record<string, string> | null
}

function escapeRegExp(value: string): string {
  return value.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * `/**` at the end, `**`, `*`, `:id`, OpenAPI's `{id}` (so a path copied from a
 * spec works as written), or one other character.
 */
const PATH_TOKEN = /\/\*\*$|\*\*?|:([A-Za-z_][A-Za-z0-9_]*)|\{([A-Za-z_][A-Za-z0-9_]*)\}|[^]/g

const PATH_WILDCARDS = new Map([
  // `/**` at the end also matches the bare prefix: `/api/**` covers `/api`.
  ['/**', '(?:/.*)?'],
  ['**', '.*'],
  ['*', '[^/]*'],
])

/** Compiles a path pattern (no origin) into a RegExp over `URL.pathname`. */
function compilePath(path: string): { regexp: RegExp; names: string[] } {
  const names: string[] = []
  const source = path.replace(PATH_TOKEN, (token: string, colon?: string, braces?: string) => {
    const name = colon ?? braces
    if (name === undefined) return PATH_WILDCARDS.get(token) ?? escapeRegExp(token)
    names.push(name)
    return '([^/]+?)'
  })
  // A trailing slash is not significant: `/users` and `/users/` are one resource.
  return { regexp: new RegExp(`^${source.replace(/\/$/, '')}/?$`), names }
}

/** A segment with its escapes read, or as it is when one is not valid (`50%`). */
function decoded(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

const ABSOLUTE = /^[a-z][a-z0-9+.-]*:\/\//i

function compileRegExp(pattern: RegExp): CompiledPattern {
  return {
    source: String(pattern),
    match: url => {
      pattern.lastIndex = 0
      const result = pattern.exec(url.href)
      return result === null ? null : { ...(result.groups ?? {}) }
    },
  }
}

/** A string pattern in its parts. With no `origin`, it matches on any. */
interface Located {
  origin: RegExp | null
  path: string
  source: string
}

/** `https://*.example.com/users`: `*` matches in one label of the host, `**` in any number. */
function locateAbsolute(pattern: string, url: string): Located {
  const at = url.indexOf('/', url.indexOf('//') + 2)
  const host = at === -1 ? url : url.slice(0, at)
  const source = host
    .split('**')
    .map(part => part.split('*').map(escapeRegExp).join('[^./]*'))
    .join('.*')
  return {
    origin: new RegExp(`^${source}$`, 'i'),
    path: at === -1 ? '/' : url.slice(at),
    source: pattern,
  }
}

function locate(pattern: string, baseUrl: string | undefined): Located {
  const path = pattern.split('?')[0]!.split('#')[0]!
  if (ABSOLUTE.test(path)) return locateAbsolute(pattern, path)
  const rooted = path.startsWith('/') ? path : `/${path}`
  if (baseUrl === undefined) {
    return { origin: null, path: path.startsWith('*') ? path : rooted, source: pattern }
  }
  const base = new URL(baseUrl)
  const full = base.pathname.replace(/\/$/, '') + rooted
  return {
    origin: new RegExp(`^${escapeRegExp(base.origin)}$`, 'i'),
    path: full,
    source: `${base.origin}${full}`,
  }
}

/**
 * Turns a pattern into a matcher. A relative pattern matches on any origin,
 * unless a `baseUrl` is given, which pins it to that origin and prefixes its
 * path.
 */
export function compilePattern(pattern: UrlPattern, baseUrl?: string): CompiledPattern {
  if (pattern instanceof RegExp) return compileRegExp(pattern)
  const { origin, path, source } = locate(pattern, baseUrl)
  const { regexp, names } = compilePath(path)
  return {
    source,
    match(url) {
      if (origin !== null && !origin.test(url.origin)) return null
      const result = regexp.exec(url.pathname)
      if (result === null) return null
      const params: Record<string, string> = {}
      names.forEach((name, index) => {
        params[name] = decoded(result[index + 1]!)
      })
      return params
    },
  }
}

/** Whether a URL falls under any of the patterns. */
export function inScope(url: URL, scope: readonly CompiledPattern[]): boolean {
  return scope.some(pattern => pattern.match(url) !== null)
}
