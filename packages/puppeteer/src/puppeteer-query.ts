import { Query, registerDriver, registerNavigation } from '@harnessed-ts/core'
import type { BoundingBox, EnvConfig, Selector, WaitOptions, WaitState } from '@harnessed-ts/core'
import {
  checkedFrom,
  checkFileTarget,
  checkTestIds,
  describeScope,
  enabledFrom,
  timeoutFor,
} from '@harnessed-ts/core'
import { filesOnDisk } from '@harnessed-ts/resolve/inject'
import type { ElementHandle, KeyInput, Page } from 'puppeteer'
import { PUPPETEER_DRIVER } from './driver-id'
import type { PuppeteerEnv } from './env'
import { prepareEdit } from './page-edit'
import type { NotEditable } from './page-edit'
import {
  countIn,
  disposeAll,
  enterFrames,
  fileTargetOf,
  isAbsence,
  isNavigationError,
  isResolverOutcome,
  oneIn,
  POLL_MS,
  sleep,
  visibleInOwnDocument,
} from './resolve'
import type { Entered, Lookup } from './resolve'

/** A resolved target: the node, plus the frames crossed to reach it. */
interface Target {
  readonly element: ElementHandle<Element>
  readonly entered: Entered
}

/**
 * Input types Playwright's `fill()` sets directly rather than types into: their
 * value is not text, so typing characters into them means nothing.
 */
const SET_VALUE_TYPES = ['color', 'date', 'time', 'datetime-local', 'month', 'range', 'week']

const NOT_EDITABLE: Record<NotEditable, string> = {
  disabled: 'it is disabled',
  readonly: 'it is readonly',
  unfocused: 'focus did not land on it',
}

/**
 * Playwright's chord syntax (`Shift+ArrowLeft`, `Control+a`), which Puppeteer's
 * `press` does not parse. A lone `+` is the plus key, and `Control++` holds
 * Control while pressing it.
 */
function chord(key: string): { modifiers: string[]; key: string } {
  if (key.length <= 1) return { modifiers: [], key }
  const plus = key.endsWith('++')
  const parts = (plus ? key.slice(0, -2) : key).split('+')
  const main = plus ? '+' : (parts.pop() ?? key)
  return { modifiers: parts, key: main }
}

/**
 * Puppeteer driver. Resolution runs inside the page, through the shared
 * resolver it injects; actions go through Puppeteer's ElementHandles, so they
 * are real input events from the browser rather than synthesised DOM events.
 */
export class PuppeteerQuery extends Query {
  constructor(
    private readonly page: Page,
    scope: readonly Selector[],
    selector: Selector,
  ) {
    super(scope, selector)
  }

  protected override clone(selector: Selector): Query {
    return new PuppeteerQuery(this.page, this.scope, selector)
  }

  /**
   * The target and the frames crossed to reach it, or `null` under `now` when
   * something on the way is not on screen yet. The caller owns every handle.
   */
  private async resolve(lookup: Lookup, timeout?: number): Promise<Target | null> {
    // Refused here, so no frame walk reads a refusal as "nothing there".
    checkTestIds(this.scope, this.selector)
    const entered = await enterFrames(this.page, this.scope, lookup, timeout)
    if (entered === null) return null
    try {
      const element = await oneIn({ ...entered, selector: this.selector }, lookup, timeout)
      if (element === null) {
        await disposeAll(entered.hosts)
        return null
      }
      return { element, entered }
    } catch (error) {
      await disposeAll(entered.hosts)
      throw error
    }
  }

  /** The single target, waiting for it to appear. */
  private async target(timeout?: number): Promise<Target> {
    const target = await this.resolve('wait', timeout)
    // A waiting lookup finds the node or throws the resolver's own error; this
    // only narrows the type.
    if (target === null) {
      throw new Error(`harnessed: ${describeScope(this.scope, this.selector)} resolved to nothing.`)
    }
    return target
  }

  /** Resolves the single target, runs `use`, and lets go of every handle after. */
  private async withTarget<T>(
    options: WaitOptions | undefined,
    use: (element: ElementHandle<Element>) => Promise<T>,
  ): Promise<T> {
    const target = await this.target(options?.timeout)
    try {
      return await use(target.element)
    } finally {
      await release(target)
    }
  }

  /**
   * Visible by the shared layout rule, in a visible frame. Each iframe crossed is
   * judged in its own document, which is how a cross-origin frame is covered.
   */
  private async visible(target: Target): Promise<boolean> {
    for (const element of [...target.entered.hosts, target.element]) {
      if (!(await visibleInOwnDocument(element))) return false
    }
    return true
  }

  /** Whether the target is visible now. Absent is not visible; ambiguity still throws. */
  private async visibleNow(timeout: number): Promise<boolean> {
    let target: Target | null
    try {
      target = await this.resolve('now', timeout)
    } catch (error) {
      // An index past the last match names nothing, as an absent target does.
      if (!isAbsence(error)) throw error
      return false
    }
    if (target === null) return false
    try {
      return await this.visible(target)
    } finally {
      await release(target)
    }
  }

  // --- interactions -------------------------------------------------------

  override async click(options?: WaitOptions): Promise<void> {
    await this.withTarget(options, element => element.click())
  }

  override async fill(value: string, options?: WaitOptions): Promise<void> {
    await this.replaceValue('fill', value, options)
  }

  override async clear(options?: WaitOptions): Promise<void> {
    await this.replaceValue('clear', '', options)
  }

  /**
   * Replaces the value, as Playwright's `fill()` does: select what is there, then
   * insert the new text as one input event — or delete the selection, which is
   * what makes `fill('')` clear rather than type nothing.
   *
   * The keys go to whatever has focus, so the target must be editable and hold
   * focus first. Until it does — disabled, readonly, or focus refused — this
   * waits, within the same timeout as the lookup, and then fails rather than
   * typing into some other element.
   */
  private async replaceValue(
    action: 'fill' | 'clear',
    value: string,
    options?: WaitOptions,
  ): Promise<void> {
    const timeout = timeoutFor(options?.timeout)
    const deadline = Date.now() + timeout
    await this.withTarget(options, async element => {
      for (;;) {
        const mode = await element.evaluate(prepareEdit, SET_VALUE_TYPES, value)
        if (mode === 'done') return
        if (mode === 'type') break
        if (Date.now() >= deadline) {
          throw new Error(
            `harnessed: ${action}() could not edit ${describeScope(this.scope, this.selector)} within ${timeout}ms: ${NOT_EDITABLE[mode]}.`,
          )
        }
        await sleep(POLL_MS)
      }
      if (value === '') await this.page.keyboard.press('Delete')
      else await this.page.keyboard.sendCharacter(value)
    })
  }

  override async check(options?: WaitOptions): Promise<void> {
    await this.setChecked(true, options)
  }

  override async uncheck(options?: WaitOptions): Promise<void> {
    await this.setChecked(false, options)
  }

  /** Idempotent, and verified: a click that did not change the state is an error. */
  private async setChecked(wanted: boolean, options?: WaitOptions): Promise<void> {
    await this.withTarget(options, async element => {
      if ((await checkedOf(element)) === wanted) return
      await element.click()
      if ((await checkedOf(element)) !== wanted) {
        throw new Error(
          `harnessed: clicking ${describeScope(this.scope, this.selector)} did not ${wanted ? 'check' : 'uncheck'} it.`,
        )
      }
    })
  }

  /**
   * Matches each value against an option's value, then its label, as Playwright
   * does — and replaces a multi-select's selection rather than adding to it.
   */
  override async selectOption(value: string | string[], options?: WaitOptions): Promise<void> {
    const wanted = Array.isArray(value) ? value : [value]
    await this.withTarget(options, element =>
      element.evaluate((node, values) => {
        if (node.localName !== 'select') {
          throw new Error(`harnessed: selectOption() needs a <select>, not a <${node.localName}>.`)
        }
        const select = node as HTMLSelectElement
        const all = [...select.options]
        const picked = values.map(
          want => all.find(option => option.value === want) ?? all.find(o => o.label === want),
        )
        const missing = values.filter((_, index) => picked[index] === undefined)
        if (missing.length > 0) {
          throw new Error(`harnessed: no option matches ${missing.map(m => `"${m}"`).join(', ')}.`)
        }
        if (!select.multiple && picked.length > 1) {
          throw new Error('harnessed: cannot select several options in a single-select.')
        }
        for (const option of all) option.selected = picked.includes(option)
        select.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
        select.dispatchEvent(new Event('change', { bubbles: true }))
      }, wanted),
    )
  }

  override async hover(options?: WaitOptions): Promise<void> {
    await this.withTarget(options, element => element.hover())
  }

  override async focus(options?: WaitOptions): Promise<void> {
    await this.withTarget(options, element => element.focus())
  }

  override async blur(options?: WaitOptions): Promise<void> {
    await this.withTarget(options, element =>
      element.evaluate(node => (node as HTMLElement).blur()),
    )
  }

  override async press(key: string, options?: WaitOptions): Promise<void> {
    await this.withTarget(options, async element => {
      await element.focus()
      // Puppeteer types keys as a closed union; the name is passed through as
      // Playwright spells it, and Puppeteer rejects one it does not know.
      const { modifiers, key: main } = chord(key)
      const held: KeyInput[] = []
      try {
        for (const modifier of modifiers as KeyInput[]) {
          await this.page.keyboard.down(modifier)
          held.unshift(modifier)
        }
        await this.page.keyboard.press(main as KeyInput)
      } finally {
        for (const modifier of held) await this.page.keyboard.up(modifier)
      }
    })
  }

  /**
   * Puppeteer sets files only from paths, so each File is written to disk
   * first (see `filesOnDisk`): the name and bytes arrive, and the browser
   * infers the type from the extension.
   */
  override async upload(files: File | File[], options?: WaitOptions): Promise<void> {
    const list = Array.isArray(files) ? files : [files]
    await this.withTarget(options, async element => {
      checkFileTarget(await fileTargetOf(element), list.length, this.scope, this.selector)
      const paths = await filesOnDisk(list)
      // A label hands the files to its control, as under every other driver.
      const input = (await element.evaluateHandle(node =>
        node.localName === 'label' ? (node as HTMLLabelElement).control : node,
      )) as ElementHandle<HTMLInputElement>
      try {
        await input.uploadFile(...paths)
      } finally {
        await input.dispose()
      }
    })
  }

  // --- observations -------------------------------------------------------

  override async text(options?: WaitOptions): Promise<string> {
    return this.withTarget(options, element =>
      element.evaluate(node => (node.textContent ?? '').trim()),
    )
  }

  override async inputValue(options?: WaitOptions): Promise<string> {
    return this.withTarget(options, element =>
      element.evaluate(node => (node as HTMLInputElement).value ?? ''),
    )
  }

  override async attribute(name: string, options?: WaitOptions): Promise<string | null> {
    return this.withTarget(options, element =>
      element.evaluate((node, attribute) => node.getAttribute(attribute), name),
    )
  }

  /** Puppeteer's own box, relative to the main frame; `null` (no box) reads as zeros. */
  override async boundingBox(options?: WaitOptions): Promise<BoundingBox> {
    const box = await this.withTarget(options, element => element.boundingBox())
    return box ?? { x: 0, y: 0, width: 0, height: 0 }
  }

  override async isVisible(options?: WaitOptions): Promise<boolean> {
    let target: Target
    try {
      target = await this.target(options?.timeout)
    } catch (error) {
      // Only the resolver's own "nothing there" is an answer. A broken
      // connection, an ambiguous match or a frame that cannot be entered is not.
      if (!isAbsence(error)) throw error
      // Not on screen at all, or an index past the last match. Prefer isAbsent()
      // to ask this — it answers without first waiting out the retry timeout.
      return false
    }
    try {
      return await this.visible(target)
    } finally {
      await release(target)
    }
  }

  override async isEnabled(options?: WaitOptions): Promise<boolean> {
    return this.withTarget(options, async element => {
      // `:disabled` covers a control disabled by an ancestor fieldset, which its
      // own `disabled` attribute does not.
      const [disabled, aria] = await element.evaluate(
        node => [node.matches(':disabled'), node.getAttribute('aria-disabled')] as const,
      )
      return enabledFrom(disabled, aria)
    })
  }

  override async isChecked(options?: WaitOptions): Promise<boolean> {
    return this.withTarget(options, element => checkedOf(element))
  }

  override async selectedOptions(options?: WaitOptions): Promise<string[]> {
    return this.withTarget(options, element =>
      element.evaluate(node =>
        [...((node as HTMLSelectElement).selectedOptions ?? [])].map(option => option.value),
      ),
    )
  }

  // --- waiting ------------------------------------------------------------

  /**
   * Polls from Node rather than waiting inside the page: the target can sit
   * behind frames, each its own document, and a navigation mid-wait would take
   * an in-page wait down with the document it ran in. A poll a navigation tore
   * down answers nothing, and the next poll asks the new document.
   */
  override async waitFor(state: WaitState, options?: WaitOptions): Promise<void> {
    const timeout = timeoutFor(options?.timeout)
    const deadline = Date.now() + timeout
    for (;;) {
      // A frame that cannot be entered never becomes enterable: that throws at once.
      const visible = await this.visibleNow(Math.max(0, deadline - Date.now())).catch(
        (error: unknown) => {
          if (isNavigationError(error)) return undefined
          throw error
        },
      )
      if (visible !== undefined && visible === (state === 'visible')) return
      if (Date.now() >= deadline) {
        throw new Error(
          `harnessed: ${describeScope(this.scope, this.selector)} did not become ${state} within ${timeout}ms.`,
        )
      }
      await sleep(POLL_MS)
    }
  }

  override async count(): Promise<number> {
    checkTestIds(this.scope, this.selector)
    let entered: Entered | null
    try {
      entered = await enterFrames(this.page, this.scope, 'wait')
    } catch (error) {
      // A frame on the way that is not on screen, or not one frame, holds
      // nothing: the resolver's own rule for a scope. Anything else, from a
      // frame that cannot be entered to a broken connection, is an error.
      if (!isResolverOutcome(error)) throw error
      return 0
    }
    if (entered === null) return 0
    try {
      return await countIn({ ...entered, selector: this.selector })
    } finally {
      await disposeAll(entered.hosts)
    }
  }
}

async function release(target: Target): Promise<void> {
  await disposeAll([target.element, ...target.entered.hosts])
}

/** An explicit `aria-checked` wins over native checkedness, under every driver. */
async function checkedOf(element: ElementHandle<Element>): Promise<boolean> {
  const [aria, native] = await element.evaluate(
    node =>
      [node.getAttribute('aria-checked'), Boolean((node as HTMLInputElement).checked)] as const,
  )
  return checkedFrom(aria, native)
}

registerDriver(PUPPETEER_DRIVER, (env: EnvConfig, scope, selector) => {
  return new PuppeteerQuery((env as PuppeteerEnv).page, scope, selector)
})

/** A page's `path` is relative; Puppeteer, unlike Playwright, has no baseURL of its own. */
function absolute(env: PuppeteerEnv, url: string): string {
  const base = env.baseURL ?? env.page.url()
  try {
    return new URL(url, base).href
  } catch {
    throw new Error(
      `harnessed: cannot resolve "${url}" against "${base}". Pass a baseURL: puppeteer(page, { baseURL: 'http://localhost:3000' }).`,
    )
  }
}

/**
 * This driver can navigate, so it also registers the capability a page's
 * `goto()` runs on.
 */
registerNavigation(PUPPETEER_DRIVER, {
  async goto(env, url) {
    const puppeteerEnv = env as PuppeteerEnv
    await puppeteerEnv.page.goto(absolute(puppeteerEnv, url), { waitUntil: 'domcontentloaded' })
  },
  currentUrl(env) {
    return (env as PuppeteerEnv).page.url()
  },
  /**
   * Polled from Node: `page.url()` is tracked by Puppeteer across every kind of
   * navigation, including a client-side `history.pushState`, where an in-page
   * wait would not survive a full navigation.
   */
  async waitForUrl(env, matches, timeout) {
    const { page } = env as PuppeteerEnv
    const deadline = Date.now() + timeout
    while (!matches(new URL(page.url()))) {
      if (Date.now() >= deadline) {
        throw new Error(
          `harnessed: the URL did not match within ${timeout}ms; it is still ${page.url()}.`,
        )
      }
      await sleep(POLL_MS)
    }
  },
})
