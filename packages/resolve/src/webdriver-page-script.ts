import type { PageApi, PageApiOptions } from './page-api'
import type { WireSelector } from './wire'

/**
 * What the in-page script does with the target it resolves. Reads happen in the
 * page, in the same round-trip as the resolution: a WebDriver command costs a
 * few milliseconds each way, and a read that first fetched an element reference
 * and then asked about it would pay that twice.
 */
export type PageOp =
  | 'frame'
  | 'frameNow'
  | 'element'
  | 'probe'
  | 'visible'
  | 'count'
  | 'texts'
  | 'text'
  | 'value'
  | 'attribute'
  | 'enabled'
  | 'checked'
  | 'selected'
  | 'select'
  | 'clear'
  | 'focus'
  | 'blur'
  | 'box'
  | 'upload'

/**
 * The script's answer. A page error comes back as a value rather than a thrown
 * script error, so its name and message arrive intact — a thrown one reaches the
 * test wrapped in protocol noise, and under WebDriver Classic is logged as a
 * driver failure as well.
 */
export type PageReply =
  | { kind: 'missing' }
  | { kind: 'ok'; value: unknown; url: string }
  | { kind: 'error'; name: string; message: string }

/** The page script's handlers, one for each operation it answers. */
type Ops<K extends PageOp> = Record<K, () => unknown>

/** Raised in the page by the shared resolver: strictness, index and frame rules. */
export class PageError extends Error {
  constructor(name: string, message: string) {
    super(message)
    this.name = name
  }
}

/** The shared resolver's refusal of a frame it cannot enter. Never "not there yet". */
export function isFrameEntryError(error: unknown): boolean {
  return error instanceof PageError && error.name === 'FrameEntryError'
}

/**
 * An element as WebDriver returns it from a script, before the driver's client
 * wraps it (WebdriverIO's `$()`; selenium-webdriver hands back a `WebElement`
 * already).
 */
export type ElementRef = { 'element-6066-11e4-a52e-4f735466cecf': string }

/**
 * Runs IN THE PAGE, serialised with `Function.prototype.toString`, so it must
 * close over nothing: every input arrives as an argument. Elements are
 * only ever returned as object properties, each at most once — WebDriver BiDi
 * serialises an element repeated in a result, or one inside an array, as `{}`.
 */
// skillsaw-exempt CQ-PARAM: Public API. A change of the parameters breaks the callers.
export async function pageScript(
  name: string,
  op: PageOp,
  scope: WireSelector[],
  selector: WireSelector,
  options: PageApiOptions,
  arg: string | null,
): Promise<PageReply> {
  const api = (window as unknown as Record<string, PageApi | undefined>)[name]
  // Navigation replaces the window, and the resolver with it.
  if (api === undefined) return { kind: 'missing' }
  const one = async <T extends Element = Element>() =>
    (await api.one(null, scope, selector, options)) as T
  // `allNow` applies `nth` and answers at once; the caller decides what more
  // than one match means, with the whole scope chain in hand.
  const now = () => api.allNow(null, scope, selector, options)
  const chosen = (element: HTMLSelectElement) =>
    [...(element.selectedOptions ?? [])].map(option => option.value)
  /**
   * A frame link must land on an iframe. When it does not, walking through the
   * same link with the shared resolver raises its FrameEntryError, so the
   * refusal and its wording stay the resolver's rather than a copy kept here.
   */
  const iframe = async (found: Element | null) => {
    if (found !== null && found.localName !== 'iframe') {
      await api.count(null, [...scope, selector], selector, options)
    }
    return {
      element: found,
      origin: found === null ? { x: 0, y: 0 } : api.origin(found),
      // Whether the iframe is visible in its own document: content in a hidden
      // frame is hidden, whatever its own style says.
      visible: found !== null && api.visible(found),
    }
  }
  const locate = (): Ops<
    'frame' | 'frameNow' | 'element' | 'probe' | 'visible' | 'count' | 'texts'
  > => ({
    frame: async () => iframe(await one()),
    frameNow: async () => iframe(api.oneNow(null, scope, selector, options)),
    element: async () => ({ element: await one() }),
    probe: () => {
      const matches = now()
      return { count: matches.length, element: matches.length === 1 ? matches[0] : null }
    },
    // `probe`'s answer, with the layout check made in the same round-trip.
    visible: () => {
      const matches = now()
      return {
        count: matches.length,
        visible: matches.length === 1 && api.visible(matches[0] as Element),
      }
    },
    count: () => api.count(null, scope, selector, options),
    texts: async () => {
      const matches = await api.all(null, scope, selector, options)
      const index = (selector as { nth?: number }).nth
      const listed = index === undefined ? matches : matches.slice(index, index + 1)
      return listed.map(element => element.textContent ?? '')
    },
  })
  const read = (): Ops<
    'text' | 'value' | 'attribute' | 'enabled' | 'checked' | 'selected' | 'select' | 'box'
  > => ({
    text: async () => (await one()).textContent ?? '',
    value: async () => (await one<HTMLInputElement>()).value ?? '',
    attribute: async () => (await one()).getAttribute(arg ?? ''),
    enabled: async () => {
      const element = await one<HTMLInputElement>()
      // The property, and the closest `:disabled`, both see an ancestor
      // fieldset's `disabled`; the element's own attribute does not.
      return {
        disabled: element.disabled === true || element.closest(':disabled') !== null,
        aria: element.getAttribute('aria-disabled'),
      }
    },
    checked: async () => {
      const element = await one<HTMLInputElement>()
      return {
        element,
        aria: element.getAttribute('aria-checked'),
        native: Boolean(element.checked),
      }
    },
    selected: async () => chosen(await one<HTMLSelectElement>()),
    select: async () => {
      const element = await one<HTMLSelectElement>()
      return {
        element,
        multiple: element.multiple,
        selected: chosen(element),
        // What each option can be chosen by: its value, or the label it shows.
        options: [...(element.options ?? [])].map(option => ({
          value: option.value,
          label: option.label.trim(),
        })),
      }
    },
    // In this document's viewport; the driver adds the frames' origins.
    box: async () => api.box(await one()),
  })
  const act = (): Ops<'clear' | 'upload' | 'focus' | 'blur'> => ({
    clear: async () => {
      const element = await one<HTMLInputElement>()
      // WebDriver sets these input types' values directly: they take no typing.
      const direct = ['range', 'date', 'datetime-local', 'month', 'week', 'time', 'color']
      element.focus()
      // Selected, so one Backspace deletes it all: a real edit, which fires the
      // input events a controlled component listens for.
      if (typeof element.select === 'function') element.select()
      else window.getSelection()?.selectAllChildren(element)
      return {
        element,
        direct: element.localName === 'input' && direct.includes(element.type),
        filled: (element.value ?? element.textContent ?? '') !== '',
      }
    },
    upload: async () => {
      const element = await one()
      const control = element.localName === 'label' ? (element as HTMLLabelElement).control : null
      // The input itself, where a label is the target: WebDriver types paths into the input.
      const input = (control ?? element) as HTMLInputElement
      return {
        element: input,
        target: api.fileTarget(element),
        filled: (input.files?.length ?? 0) > 0,
      }
    },
    focus: async () => {
      ;(await one<HTMLElement>()).focus()
      return null
    },
    blur: async () => {
      ;(await one<HTMLElement>()).blur()
      return null
    },
  })
  const ops: Ops<PageOp> = { ...locate(), ...read(), ...act() }
  const failure = (error: unknown): PageReply => {
    const { name = 'Error', message = String(error) } = (error ?? {}) as Partial<Error>
    return { kind: 'error', name, message }
  }
  // An own key of a string only: `constructor` and `toString` are keys of each object, and they
  // are not operations. An operation that is not known gives no value. The page script closes
  // over nothing, so this test is inline.
  const run =
    typeof op === 'string' && Object.prototype.hasOwnProperty.call(ops, op) ? ops[op] : undefined
  try {
    return { kind: 'ok', value: await run?.(), url: location.href }
  } catch (error) {
    return failure(error)
  }
}
