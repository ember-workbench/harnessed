import { frame, role, testId } from '@harnessed-ts/core'
import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'
// The built entry, as a driver loads it: it finds the injectable build beside it.
import { callPage, classicScript } from '../dist/webdriver.js'
import type { PageOp } from '../dist/webdriver.js'
import type { PageScriptArgs, WebDriverLike, WebDriverSite } from '../src/webdriver'

/**
 * Each operation of the page script, one by one, against a jsdom document: what
 * it reads or does in the page, and what it hands back to the driver.
 */

interface FakeSite extends WebDriverSite {
  readonly window: object
}

function open(html: string): {
  client: WebDriverLike<FakeSite, Element>
  window: JSDOM['window']
} {
  const dom = new JSDOM(`<!doctype html><body>${html}</body>`, {
    runScripts: 'outside-only',
    url: 'http://fixture.test/start',
  })
  const evaluate = (body: string, args: readonly unknown[]): unknown => {
    const script: unknown = Reflect.apply(Reflect.get(dom.window, 'eval'), dom.window, [
      `(function () {${body}\n})`,
    ])
    if (typeof script !== 'function') throw new Error('the body did not evaluate to a function')
    return Reflect.apply(script, undefined, args)
  }
  const client: WebDriverLike<FakeSite, Element> = {
    top: () => ({ window: dom.window, top: true, origin: { x: 0, y: 0 } }),
    run: async (_site, args: PageScriptArgs) => evaluate(classicScript(), args),
    async inject(_site, code) {
      evaluate(code, [])
    },
    element: async (_site, ref) => ref as object as Element,
    async enterFrame() {
      throw new Error('no frames here')
    },
    async leaveFrames() {},
  }
  return { client, window: dom.window }
}

async function ask(
  html: string,
  op: PageOp,
  selector = testId('t'),
  arg: string | null = null,
): Promise<{ value: unknown; window: JSDOM['window'] }> {
  const { client, window } = open(html)
  const value = await callPage(client, client.top(), op, [], selector, 0, arg)
  return { value, window }
}

const refOf = (window: JSDOM['window'], selector = '[data-testid="t"]') =>
  window.document.querySelector(selector)

describe('the page script, operation by operation', () => {
  it('element: hands back the one match', async () => {
    const { value, window } = await ask('<p data-testid="t">x</p>', 'element')
    expect(value).toEqual({ element: refOf(window) })
    expect((value as { element: unknown }).element).toBe(refOf(window))
  })

  it('probe: counts the matches and hands back the element only when it is the one', async () => {
    const one = await ask('<p data-testid="t">x</p>', 'probe')
    expect((one.value as { count: number }).count).toBe(1)
    expect((one.value as { element: unknown }).element).toBe(refOf(one.window))
    const two = await ask('<p data-testid="t">x</p><p data-testid="t">y</p>', 'probe')
    expect(two.value).toEqual({ count: 2, element: null })
    const none = await ask('<p>x</p>', 'probe')
    expect(none.value).toEqual({ count: 0, element: null })
  })

  it('count: counts the matches', async () => {
    const { value } = await ask('<i data-testid="t"></i><i data-testid="t"></i>', 'count')
    expect(value).toBe(2)
  })

  it('texts: lists the text of every match, or of the one that nth picks', async () => {
    const html = '<i data-testid="t">a</i><i data-testid="t">b</i><i data-testid="t">c</i>'
    expect((await ask(html, 'texts')).value).toEqual(['a', 'b', 'c'])
    const second = { ...testId('t'), nth: 1 }
    expect((await ask(html, 'texts', second)).value).toEqual(['b'])
  })

  it('text: reads the text content, and an empty string when there is none', async () => {
    expect((await ask('<p data-testid="t">Hello</p>', 'text')).value).toBe('Hello')
    expect((await ask('<p data-testid="t"></p>', 'text')).value).toBe('')
  })

  it('value: reads the value of a control', async () => {
    const { value } = await ask('<input data-testid="t" value="v1">', 'value')
    expect(value).toBe('v1')
  })

  it('value: answers an empty string where the element has no value', async () => {
    const { value } = await ask('<p data-testid="t">x</p>', 'value')
    expect(value).toBe('')
  })

  it('attribute: reads the named attribute, or null', async () => {
    const html = '<a data-testid="t" href="/go">x</a>'
    expect((await ask(html, 'attribute', testId('t'), 'href')).value).toBe('/go')
    expect((await ask(html, 'attribute', testId('t'), 'title')).value).toBeNull()
  })

  it('attribute: reads the attribute named by an empty string as null', async () => {
    const { value } = await ask('<a data-testid="t">x</a>', 'attribute')
    expect(value).toBeNull()
  })

  it('enabled: sees the own disabled property, an ancestor fieldset and aria-disabled', async () => {
    const free = await ask('<button data-testid="t">x</button>', 'enabled')
    expect(free.value).toEqual({ disabled: false, aria: null })
    const own = await ask('<button data-testid="t" disabled>x</button>', 'enabled')
    expect(own.value).toEqual({ disabled: true, aria: null })
    const fieldset = await ask(
      '<fieldset disabled><button data-testid="t">x</button></fieldset>',
      'enabled',
    )
    expect(fieldset.value).toEqual({ disabled: true, aria: null })
    const aria = await ask('<div data-testid="t" aria-disabled="true">x</div>', 'enabled')
    expect(aria.value).toEqual({ disabled: false, aria: 'true' })
  })

  it('checked: hands back the element with its aria and native state', async () => {
    const native = await ask('<input data-testid="t" type="checkbox" checked>', 'checked')
    expect(native.value).toEqual({ element: refOf(native.window), aria: null, native: true })
    const aria = await ask(
      '<div data-testid="t" role="checkbox" aria-checked="mixed"></div>',
      'checked',
    )
    expect(aria.value).toEqual({ element: refOf(aria.window), aria: 'mixed', native: false })
  })

  it('selected: lists the values of the chosen options, and nothing for a non-select', async () => {
    const html =
      '<select data-testid="t" multiple><option value="a" selected>A</option><option value="b">B</option><option value="c" selected>C</option></select>'
    expect((await ask(html, 'selected')).value).toEqual(['a', 'c'])
    expect((await ask('<div data-testid="t"></div>', 'selected')).value).toEqual([])
  })

  it('select: hands back the element, its choice and what each option can be chosen by', async () => {
    const html =
      '<select data-testid="t"><option value="a">  Alpha </option><option value="b" selected>Beta</option></select>'
    const { value, window } = await ask(html, 'select')
    expect(value).toEqual({
      element: refOf(window),
      multiple: false,
      selected: ['b'],
      options: [
        { value: 'a', label: 'Alpha' },
        { value: 'b', label: 'Beta' },
      ],
    })
  })

  it('select: gives no options for an element that is not a select', async () => {
    const { value, window } = await ask('<div data-testid="t"></div>', 'select')
    expect(value).toEqual({
      element: refOf(window),
      multiple: undefined,
      selected: [],
      options: [],
    })
  })

  it('clear: focuses and selects an input, and says whether it holds text', async () => {
    const full = await ask('<input data-testid="t" value="abc">', 'clear')
    expect(full.value).toEqual({ element: refOf(full.window), direct: false, filled: true })
    expect(full.window.document.activeElement).toBe(refOf(full.window))
    const empty = await ask('<input data-testid="t">', 'clear')
    expect(empty.value).toEqual({ element: refOf(empty.window), direct: false, filled: false })
  })

  it('clear: marks the input types that WebDriver sets directly', async () => {
    const direct = await ask('<input data-testid="t" type="range">', 'clear')
    expect((direct.value as { direct: boolean }).direct).toBe(true)
    const typed = await ask('<input data-testid="t" type="text" value="x">', 'clear')
    expect((typed.value as { direct: boolean }).direct).toBe(false)
  })

  it('clear: selects the contents of an element that has no select method', async () => {
    const { value, window } = await ask(
      '<div data-testid="t" contenteditable="true" tabindex="0">text</div>',
      'clear',
    )
    expect(value).toEqual({ element: refOf(window), direct: false, filled: true })
    expect(window.getSelection()?.toString()).toBe('text')
  })

  it('box: answers null for an element that renders no box', async () => {
    const { value } = await ask('<p data-testid="t">x</p>', 'box')
    expect(value).toBeNull()
  })

  it('box: measures the element in its own document', async () => {
    const { client, window } = open('<p data-testid="t">x</p>')
    const element = refOf(window)!
    Object.assign(element, {
      getClientRects: () => [{}],
      getBoundingClientRect: () => ({ x: 3, y: 4, width: 5, height: 6 }),
    })
    const value = await callPage(client, client.top(), 'box', [], testId('t'), 0)
    expect(value).toEqual({ x: 3, y: 4, width: 5, height: 6 })
  })

  it('upload: names the input a label points to', async () => {
    const html = '<label data-testid="t" for="f">Pick</label><input id="f" type="file">'
    const { value, window } = await ask(html, 'upload')
    expect(value).toEqual({
      element: refOf(window, '#f'),
      target: expect.anything(),
      filled: false,
    })
  })

  it('upload: takes an input as it is', async () => {
    const { value, window } = await ask('<input data-testid="t" type="file">', 'upload')
    expect((value as { element: unknown }).element).toBe(refOf(window))
    expect((value as { filled: boolean }).filled).toBe(false)
  })

  it('focus and blur: act on the element and answer null', async () => {
    const { client, window } = open('<input data-testid="t">')
    const site = client.top()
    await expect(callPage(client, site, 'focus', [], testId('t'), 0)).resolves.toBeNull()
    expect(window.document.activeElement).toBe(refOf(window))
    await expect(callPage(client, site, 'blur', [], testId('t'), 0)).resolves.toBeNull()
    expect(window.document.activeElement).toBe(window.document.body)
  })

  it('answers a page error as a thrown error with its own name and message', async () => {
    const error = await ask('<p>x</p>', 'text', role('button')).catch((caught: unknown) => caught)
    expect((error as Error).message).toMatch(/button/)
  })

  it('frame: refuses a link that is not an iframe, and answers null for no match', async () => {
    const { client } = open('<div data-testid="t"></div>')
    const site = client.top()
    await expect(callPage(client, site, 'frame', [], frame(testId('t')), 0)).rejects.toMatchObject({
      name: 'FrameEntryError',
    })
    await expect(callPage(client, site, 'frameNow', [], testId('missing'), 0)).resolves.toEqual({
      element: null,
      origin: { x: 0, y: 0 },
      visible: false,
    })
  })

  it('frame: answers the iframe with its origin and visibility', async () => {
    const { client, window } = open('<iframe data-testid="t"></iframe>')
    const value = await callPage(client, client.top(), 'frame', [], testId('t'), 0)
    expect(value).toMatchObject({ origin: { x: 2, y: 2 }, visible: false })
    expect((value as { element: unknown }).element).toBe(refOf(window))
  })
  // The old `switch` had no case for an operation that it did not know, so the reply had no
  // value. A name that every object has (`constructor`, `toString`) is such an operation too.
  it.each(['nope', 'constructor', 'toString', 'hasOwnProperty', 'valueOf', '__proto__'])(
    'answers undefined for the operation %s, which the page script does not have',
    async op => {
      const { client } = open('<p data-testid="t">x</p>')
      const value = await callPage(client, client.top(), op as PageOp, [], testId('t'), 0)
      expect(value).toBeUndefined()
    },
  )
})
