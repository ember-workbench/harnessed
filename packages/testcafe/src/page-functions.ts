import type { PageApi, PageApiOptions, WireSelector } from '@harnessed-ts/resolve/inject'

/**
 * Code that runs in the browser, not in Node.
 *
 * TestCafe ships a client function to the page as its source text, so nothing
 * here may close over a module binding — every value it needs is an argument
 * or a dependency, and every helper is declared inside the function that uses
 * it. No `async` either: TestCafe refuses client functions that compile to a
 * regenerator, so waiting is written with `.then`. TestCafe also compiles the
 * module with Babel before it reads the text, so a construct that Babel turns
 * into a helper call is a break too: no object spread (`{ ...a }`), no array
 * spread, no rest in a destructuring, no class field. `tests/page-compile.test.ts`
 * compiles each function the way TestCafe does and fails on such a construct.
 */

/** Thrown in the page when the resolver is not there and no source came with the call. */
export const NOT_INJECTED = 'harnessed:not-injected'

/** Every operation answered by one round trip through `pageCall`. */
export type PageOp =
  | 'count'
  | 'texts'
  | 'text'
  | 'value'
  | 'attribute'
  | 'enabled'
  | 'checked'
  | 'selected'
  | 'visible'
  | 'hidden'
  | 'resolve'
  | 'editable'
  | 'focus'
  | 'blur'
  | 'select'
  | 'box'
  | 'fileTarget'

/**
 * How a single-target operation looks for its node. `now` answers at once,
 * with `absent` when nothing matches yet, so the driver polls from Node; `wait`
 * waits in the page for `options.timeout`, and is what the last poll uses so
 * that a target never found fails in the resolver's own words. `count` and
 * `texts` never wait in the page: they answer `absent` while their scope is
 * not on screen, whichever lookup is asked for.
 */
export type Lookup = 'now' | 'wait'

/** What a page call answers with: the value, and the top-level URL it was read at. */
export interface PageResult {
  value: unknown
  href: string
  /** A `now` lookup, or a list's scope, found nothing to answer about yet. */
  absent?: true
}

/** What `select` takes: the values to pick, and the target named for its errors. */
export interface SelectArg {
  values: string[]
  target: string
}

/**
 * Whether a node can be typed into: `ok`, why not yet (`disabled`, `readonly`),
 * or — when it is not a text control at all — its tag, as `<div>`.
 */
export type Editable = 'ok' | 'disabled' | 'readonly' | `<${string}>`

/** What `pageCall` is called with: the resolver, the operation and the selector chain. */
export interface PageRequest {
  /** The global that holds the resolver. */
  name: string
  /** The resolver's build, or `null` when the page is known to have it. */
  source: string | null
  op: PageOp
  scope: WireSelector[]
  selector: WireSelector
  options: PageApiOptions
  arg: unknown
  lookup: Lookup
}

/** What the driver adds to a request: everything but the resolver's name and build. */
export type ReadRequest = Omit<PageRequest, 'name' | 'source'>

/**
 * One client function for every read: compiled once per test, called with the
 * operation as an argument.
 *
 * `source` is the resolver's injectable build, or `null`. A document that lacks
 * the resolver installs it from the source in the same round trip; without a
 * source it refuses, and the driver calls again with one. `new Function` rather
 * than `eval`: TestCafe rewrites `eval` to process the code it runs, which costs
 * several times what installing the build does.
 *
 * The resolver is looked up in the top-most window that has it, so a call made
 * while TestCafe is switched into an iframe still resolves from the page's own
 * document — the scope chain crosses frames itself, exactly as it does under
 * every other resolver-based driver.
 */
export function pageCall(request: PageRequest): PageResult | Promise<PageResult> {
  const { name, source, op, scope, selector, options, arg, lookup } = request

  // The top-most window that has the resolver, and the resolver it has.
  const search = (): { api: PageApi | null; home: Window } => {
    let api: PageApi | null = null
    let home: Window = window
    let current: Window = window
    for (;;) {
      try {
        const found = (current as unknown as Record<string, PageApi | undefined>)[name]
        if (found !== undefined) {
          api = found
          home = current
        }
      } catch {
        // A cross-origin ancestor: the resolver could not cross into it anyway.
        break
      }
      if (current === current.parent) break
      current = current.parent
    }
    return { api, home }
  }
  const install = (): PageApi => {
    // NOT_INJECTED, spelled out: page code cannot reach a module constant.
    if (source === null) throw new Error('harnessed:not-injected')
    // The build installs itself as a global of the window it runs in.
    new Function(source)()
    return (window as unknown as Record<string, PageApi>)[name]
  }
  const found = search()
  const resolver: PageApi = found.api === null ? install() : found.api
  const home: Window = found.api === null ? window : found.home
  const href = home.location.href
  const done = (value: unknown): PageResult => ({ value, href })

  // The shared layout rule, judged in each element's own document, carried on
  // through every iframe the scope entered: a hidden frame hides its content.
  const isVisible = (element: Element): boolean => {
    let node: Element | null = element
    while (node !== null) {
      if (!resolver.visible(node)) return false
      const view: Window | null = node.ownerDocument.defaultView
      node = view === null || view === home ? null : view.frameElement
    }
    return true
  }

  // The single target now, for a yes/no question: `null` when it is not there,
  // including an index past the last match. Everything else the resolver
  // raises still throws — ambiguity, a frame that cannot be entered, a
  // selector it refuses — since none of them is an answer.
  const present = (): Element | null => {
    try {
      return resolver.oneNow(null, scope, selector, options)
    } catch (error) {
      const message = (error as { message?: unknown } | null)?.message
      if (typeof message === 'string' && /^harnessed: index \d+ is out of range/.test(message)) {
        return null
      }
      throw error
    }
  }

  // A single target. `now` hands back `null` for "not there yet"; the driver
  // polls, so a wait never holds TestCafe's one command queue for long.
  const target = (): Promise<Element | null> =>
    lookup === 'now'
      ? Promise.resolve(resolver.oneNow(null, scope, selector, options))
      : resolver.one(null, scope, selector, options)
  const withTarget = (read: (node: Element) => unknown): Promise<PageResult> =>
    target().then(node => (node === null ? { value: null, href, absent: true } : done(read(node))))

  // Every match now, or `null` while a link of the scope is not on screen yet —
  // the driver polls that, as it does a single target. The last link is looked
  // up as the element it names, so "absent" is told apart from what
  // `allNow` folds into an empty list: an ambiguous or out-of-range link, which
  // holds nothing at once, as `count` says under every driver. A frame that
  // cannot be entered still throws.
  const list = (): Element[] | null => {
    if (scope.length > 0) {
      const last = Object.assign({}, scope[scope.length - 1], { frame: false })
      let link: Element | null
      try {
        link = resolver.oneNow(null, scope.slice(0, -1), last, options)
      } catch (error) {
        if ((error as { name?: string } | null)?.name === 'FrameEntryError') throw error
        return []
      }
      if (link === null) return null
    }
    // `nth` picks one match, or none: a list read through `nth()` is that one.
    return resolver.allNow(null, scope, selector, options)
  }
  const withList = (read: (matches: Element[]) => unknown): PageResult => {
    const matches = list()
    return matches === null ? { value: null, href, absent: true } : done(read(matches))
  }

  // Measured in the node's own document, then offset by each frame up to `home`.
  const boxOf = (node: Element): unknown => {
    const box = resolver.box(node)
    if (box === null) return { x: 0, y: 0, width: 0, height: 0 }
    let view: Window | null = node.ownerDocument.defaultView
    while (view !== null && view !== home) {
      const frame: Element | null = view.frameElement
      if (frame === null) break
      const origin = resolver.origin(frame)
      box.x += origin.x
      box.y += origin.y
      view = frame.ownerDocument.defaultView
    }
    return box
  }

  // TestCafe's typeText types into the first editable descendant of a wrapper,
  // and does nothing at all to a disabled or readonly control; both are refused
  // before it is asked. So is an <input> that takes no text — a checkbox, a
  // file — which Playwright's fill refuses too, and a control `aria-disabled`
  // marks, which `isEnabled()` reads as disabled.
  const isControl = (node: Element): boolean =>
    node.localName === 'input' || node.localName === 'textarea'
  // The tag of a node that takes no text at all, or `null`.
  const notText = (node: Element): Editable | null => {
    if (!isControl(node)) {
      return (node as HTMLElement).isContentEditable ? null : `<${node.localName}>`
    }
    if (node.localName !== 'input') return null
    const type = (node as HTMLInputElement).type.toLowerCase()
    // Typed into, or set as a value: the types Playwright's fill takes.
    const fillable =
      /^(?:|email|number|password|search|tel|text|url|color|date|time|datetime|datetime-local|month|range|week)$/
    return fillable.test(type) ? null : `<input type="${type}">`
  }
  const editable = (node: Element): Editable => {
    const refused = notText(node)
    if (refused !== null) return refused
    const control = isControl(node)
    if (control && node.matches(':disabled')) return 'disabled'
    if (node.getAttribute('aria-disabled') === 'true') return 'disabled'
    return control && (node as HTMLInputElement).readOnly ? 'readonly' : 'ok'
  }

  // By value first, then by label — what Playwright's selectOption matches.
  const optionFor = (all: HTMLOptionElement[], value: string, named: string): HTMLOptionElement => {
    const option =
      all.find(candidate => candidate.value === value) ??
      all.find(candidate => candidate.label === value)
    if (option === undefined) {
      throw new Error(`harnessed: no <option> of ${named} matches "${value}".`)
    }
    return option
  }
  const choose = (node: Element): null => {
    const { values, target: named } = arg as SelectArg
    if (node.localName !== 'select') {
      throw new Error(
        `harnessed: selectOption() needs a <select>, but ${named} is a <${node.localName}>.`,
      )
    }
    const element = node as HTMLSelectElement
    const all: HTMLOptionElement[] = Array.prototype.slice.call(element.options)
    const picked = values.map(value => optionFor(all, value, named))
    if (!element.multiple && picked.length > 1) {
      throw new Error(
        `harnessed: selectOption() was given several values for ${named}, a single-select.`,
      )
    }
    // Replaces the selection, as Playwright does, rather than adding to it.
    for (const option of all) option.selected = picked.includes(option)
    const view = element.ownerDocument.defaultView ?? window
    element.dispatchEvent(new view.Event('input', { bubbles: true, composed: true }))
    element.dispatchEvent(new view.Event('change', { bubbles: true }))
    return null
  }

  const operations: Record<PageOp, () => PageResult | Promise<PageResult>> = {
    count: () => withList(matches => matches.length),
    texts: () => withList(matches => matches.map(node => (node.textContent ?? '').trim())),
    visible: () => {
      const node = present()
      return done(node !== null && isVisible(node))
    },
    hidden: () => {
      const node = present()
      return done(node === null || !isVisible(node))
    },
    text: () => withTarget(node => (node.textContent ?? '').trim()),
    value: () => withTarget(node => (node as HTMLInputElement).value ?? ''),
    attribute: () => withTarget(node => node.getAttribute(arg as string)),
    // `disabled` is inherited from an ancestor fieldset; `:disabled` sees that
    // where the element's own attribute does not.
    enabled: () =>
      withTarget(node => [
        (node as HTMLInputElement).disabled === true || node.closest(':disabled') !== null,
        node.getAttribute('aria-disabled'),
      ]),
    checked: () =>
      withTarget(node => [
        node.getAttribute('aria-checked'),
        Boolean((node as HTMLInputElement).checked),
      ]),
    selected: () =>
      withTarget(node =>
        Array.prototype.map.call(
          (node as HTMLSelectElement).selectedOptions ?? [],
          (option: HTMLOptionElement) => option.value,
        ),
      ),
    resolve: () => withTarget(() => null),
    fileTarget: () => withTarget(node => resolver.fileTarget(node)),
    box: () => withTarget(boxOf),
    editable: () => withTarget(editable),
    focus: () =>
      withTarget(node => {
        ;(node as HTMLElement).focus()
        return null
      }),
    blur: () =>
      withTarget(node => {
        ;(node as HTMLElement).blur()
        return null
      }),
    select: () => withTarget(choose),
  }
  // An own name only: `constructor` is on every object and is no operation.
  if (!Object.prototype.hasOwnProperty.call(operations, op)) return undefined as never
  const answer = operations[op]
  return answer()
}

/**
 * The node an action targets, for a TestCafe `Selector`. Synchronous, as a
 * selector's init function must be: "not there yet" is an empty list and
 * TestCafe's own retry does the waiting. An empty list rather than `null` keeps
 * the return within TestCafe's declared selector types.
 */
export function pickTarget(): Element[] {
  // Dependencies, declared for the type checker. TestCafe defines each one as a
  // variable in the function's scope before running it.
  const { name, scope, selector, options, control } = harnessedTarget
  const resolverOf = (): PageApi | null => {
    let api: PageApi | null = null
    let current: Window = window
    for (;;) {
      try {
        const found = (current as unknown as Record<string, PageApi | undefined>)[name]
        if (found !== undefined) api = found
      } catch {
        break
      }
      if (current === current.parent) break
      current = current.parent
    }
    return api
  }
  const api = resolverOf()
  if (api === null) return []
  const node = api.oneNow(null, scope, selector, options)
  if (node === null) return []
  // An upload through a <label> acts on the input it labels.
  const labelled = control === true && node.localName === 'label'
  const target = labelled ? (node as HTMLLabelElement).control : node
  return target === null ? [] : [target]
}

/** The shape of `pickTarget`'s one dependency. */
export interface TargetDependency {
  name: string
  scope: WireSelector[]
  selector: WireSelector
  options: PageApiOptions
  /** Pick a label's control instead of the label. */
  control?: boolean
}

declare const harnessedTarget: TargetDependency

/** The current top-level URL, without needing the resolver. */
export function currentHref(): string {
  return window.location.href
}

/** The browser's platform, which decides what `ControlOrMeta` presses. */
export function browserPlatform(): string {
  return window.navigator.platform
}
