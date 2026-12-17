import type { PageApi, PageApiOptions, WireSelector } from '@harnessed-ts/resolve/inject'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { pageCall, pickTarget } from '../src/page-functions'
import type { Lookup, PageOp, PageResult } from '../src/page-functions'

const NAME = '__harnessedCall'
const OPTIONS: PageApiOptions = { testIdAttribute: 'data-testid', timeout: 0 }
const SELECTOR: WireSelector = { by: 'testId', id: 'card' }
const SCOPE_LINK: WireSelector = { by: 'testId', id: 'list' }

type Fake = Record<string, unknown>

const globals = globalThis as Record<string, unknown>

/** A node with only what the page code reads; each test overrides what it cares about. */
function node(over: Fake = {}): Element {
  return {
    localName: 'div',
    textContent: '',
    getAttribute: () => null,
    closest: () => null,
    matches: () => false,
    ownerDocument: { defaultView: null },
    ...over,
  } as unknown as Element
}

/** A window that holds the resolver `api` under NAME, as the injected build does. */
function pageWith(api: Partial<PageApi> | undefined, href = 'http://test/'): Fake {
  const page: Fake = { location: { href } }
  page.parent = page
  if (api !== undefined) page[NAME] = api
  return page
}

function install(page: Fake): void {
  globals.window = page
}

function resolverFor(target: Element | null, extra: Partial<PageApi> = {}): Partial<PageApi> {
  return {
    oneNow: () => target,
    one: () => Promise.resolve(target as Element),
    visible: () => true,
    ...extra,
  } as Partial<PageApi>
}

interface Call {
  scope?: WireSelector[]
  arg?: unknown
  lookup?: Lookup
  source?: string | null
}

function call(op: PageOp, given: Call = {}): PageResult | Promise<PageResult> {
  return pageCall({
    name: NAME,
    source: given.source ?? null,
    op,
    scope: given.scope ?? [],
    selector: SELECTOR,
    options: OPTIONS,
    arg: given.arg,
    lookup: given.lookup ?? 'now',
  })
}

async function read(op: PageOp, target: Element | null, given: Call = {}): Promise<PageResult> {
  install(pageWith(resolverFor(target)))
  return await call(op, given)
}

afterEach(() => {
  delete globals.window
  delete globals.harnessedTarget
})

describe('pageCall single-target reads', () => {
  it('answers absent for a now lookup that finds nothing', async () => {
    const result = await read('text', null)
    expect(result).toEqual({ value: null, href: 'http://test/', absent: true })
  })

  it('waits in the page for a wait lookup', async () => {
    const one = vi.fn(() => Promise.resolve(node({ textContent: ' hi ' })))
    install(pageWith({ ...resolverFor(null), one } as Partial<PageApi>))
    const result = await call('text', { lookup: 'wait' })
    expect(result).toEqual({ value: 'hi', href: 'http://test/' })
    expect(one).toHaveBeenCalledWith(null, [], SELECTOR, OPTIONS)
  })

  it('trims text, and reads a missing text as empty', async () => {
    expect((await read('text', node({ textContent: '  a b \n' }))).value).toBe('a b')
    expect((await read('text', node({ textContent: null }))).value).toBe('')
  })

  it('reads a value, or empty when there is none', async () => {
    expect((await read('value', node({ value: 'x' }))).value).toBe('x')
    expect((await read('value', node())).value).toBe('')
  })

  it('reads the named attribute', async () => {
    const getAttribute = (name: string): string | null => (name === 'role' ? 'tab' : null)
    expect((await read('attribute', node({ getAttribute }), { arg: 'role' })).value).toBe('tab')
  })

  it('reads enabled from the disabled flag, the fieldset and aria-disabled', async () => {
    const aria = (): string => 'true'
    expect((await read('enabled', node({ disabled: true, getAttribute: aria }))).value).toEqual([
      true,
      'true',
    ])
    const inFieldset = node({ closest: () => ({}) })
    expect((await read('enabled', inFieldset)).value).toEqual([true, null])
    expect((await read('enabled', node())).value).toEqual([false, null])
  })

  it('reads checked from aria-checked and the checked flag', async () => {
    const aria = (): string => 'mixed'
    expect((await read('checked', node({ checked: 1, getAttribute: aria }))).value).toEqual([
      'mixed',
      true,
    ])
    expect((await read('checked', node())).value).toEqual([null, false])
  })

  it('reads the selected option values, and none without a list', async () => {
    const selectedOptions = [{ value: 'a' }, { value: 'b' }]
    expect((await read('selected', node({ selectedOptions }))).value).toEqual(['a', 'b'])
    expect((await read('selected', node())).value).toEqual([])
  })

  it('answers null for resolve, and the resolver file target', async () => {
    expect((await read('resolve', node())).value).toBeNull()
    const target = node({ localName: 'input' })
    const fileTarget = (n: Element): string => (n === target ? 'file' : 'other')
    install(pageWith(resolverFor(target, { fileTarget } as unknown as Partial<PageApi>)))
    expect((await call('fileTarget')).value).toBe('file')
  })

  it('focuses and blurs the node', async () => {
    const focus = vi.fn()
    const blur = vi.fn()
    expect((await read('focus', node({ focus }))).value).toBeNull()
    expect((await read('blur', node({ blur }))).value).toBeNull()
    expect(focus).toHaveBeenCalledTimes(1)
    expect(blur).toHaveBeenCalledTimes(1)
  })
})

describe('pageCall box', () => {
  it('answers an empty box when the node has none', async () => {
    install(pageWith(resolverFor(node(), { box: () => null } as never)))
    expect((await call('box')).value).toEqual({ x: 0, y: 0, width: 0, height: 0 })
  })

  it('offsets the box by each frame up to the window that holds the resolver', async () => {
    const page = pageWith(undefined)
    const inner: Fake = { parent: page }
    const outer: Fake = { parent: page }
    const innerFrame = { ownerDocument: { defaultView: outer } }
    const outerFrame = { ownerDocument: { defaultView: page } }
    inner.frameElement = innerFrame
    outer.frameElement = outerFrame
    const origins = new Map<unknown, { x: number; y: number }>([
      [innerFrame, { x: 10, y: 20 }],
      [outerFrame, { x: 1, y: 2 }],
    ])
    page[NAME] = resolverFor(node({ ownerDocument: { defaultView: inner } }), {
      box: () => ({ x: 5, y: 6, width: 7, height: 8 }),
      origin: (frame: unknown) => origins.get(frame),
    } as never)
    install(page)
    expect((await call('box')).value).toEqual({ x: 16, y: 28, width: 7, height: 8 })
  })

  it('stops at a window that has no frame element', async () => {
    const page = pageWith(undefined)
    const lone: Fake = { frameElement: null }
    page[NAME] = resolverFor(node({ ownerDocument: { defaultView: lone } }), {
      box: () => ({ x: 5, y: 6, width: 7, height: 8 }),
    } as never)
    install(page)
    expect((await call('box')).value).toEqual({ x: 5, y: 6, width: 7, height: 8 })
  })
})

describe('pageCall editable', () => {
  const answer = async (over: Fake): Promise<unknown> => (await read('editable', node(over))).value
  const text = { localName: 'input', type: 'TEXT' }

  it('names the tag of a node that takes no text', async () => {
    expect(await answer({})).toBe('<div>')
  })

  it('accepts a content-editable node', async () => {
    expect(await answer({ isContentEditable: true })).toBe('ok')
    expect(await answer({ isContentEditable: true, getAttribute: () => 'true' })).toBe('disabled')
  })

  it('refuses an input type that takes no text', async () => {
    expect(await answer({ localName: 'input', type: 'Checkbox' })).toBe('<input type="checkbox">')
    expect(await answer({ localName: 'input', type: 'file' })).toBe('<input type="file">')
  })

  it('accepts the fillable input types', async () => {
    expect(await answer(text)).toBe('ok')
    expect(await answer({ localName: 'input', type: '' })).toBe('ok')
    expect(await answer({ localName: 'input', type: 'datetime-local' })).toBe('ok')
  })

  it('refuses a disabled, aria-disabled or readonly control', async () => {
    expect(await answer({ ...text, matches: () => true })).toBe('disabled')
    expect(await answer({ ...text, getAttribute: () => 'true' })).toBe('disabled')
    expect(await answer({ ...text, readOnly: true })).toBe('readonly')
    expect(await answer({ localName: 'textarea', readOnly: true })).toBe('readonly')
    expect(await answer({ localName: 'textarea' })).toBe('ok')
  })

  it('asks matches for :disabled only', async () => {
    const matches = vi.fn(() => false)
    await answer({ ...text, matches })
    expect(matches).toHaveBeenCalledWith(':disabled')
  })
})

describe('pageCall select', () => {
  const option = (value: string, label = value): Fake => ({ value, label, selected: false })

  function fakeSelect(options: Fake[], over: Fake = {}): { select: Element; events: string[] } {
    const events: string[] = []
    class FakeEvent {
      constructor(
        readonly type: string,
        readonly init: Fake,
      ) {}
    }
    const view = { Event: FakeEvent }
    const select = node({
      localName: 'select',
      options,
      multiple: false,
      ownerDocument: { defaultView: view },
      dispatchEvent: (event: FakeEvent) =>
        events.push(`${event.type}:${JSON.stringify(event.init)}`),
      ...over,
    })
    return { select, events }
  }

  const pick = (target: Element, values: string[]): Promise<PageResult> =>
    read('select', target, { arg: { values, target: 'testId(card)' } })

  it('refuses a node that is not a select', async () => {
    await expect(pick(node({ localName: 'div' }), ['a'])).rejects.toThrow(
      'harnessed: selectOption() needs a <select>, but testId(card) is a <div>.',
    )
  })

  it('picks by value, then by label, and fires input and change', async () => {
    const options = [option('a', 'Alpha'), option('b', 'Beta')]
    const { select, events } = fakeSelect(options)
    expect((await pick(select, ['Beta'])).value).toBeNull()
    expect(options.map(o => o.selected)).toEqual([false, true])
    expect(events).toEqual(['input:{"bubbles":true,"composed":true}', 'change:{"bubbles":true}'])
    await pick(select, ['a'])
    expect(options.map(o => o.selected)).toEqual([true, false])
  })

  it('prefers a value match over a label match', async () => {
    const options = [option('x', 'b'), option('b', 'z')]
    await pick(fakeSelect(options).select, ['b'])
    expect(options.map(o => o.selected)).toEqual([false, true])
  })

  it('names a value that no option matches', async () => {
    const { select } = fakeSelect([option('a')])
    await expect(pick(select, ['zz'])).rejects.toThrow(
      'harnessed: no <option> of testId(card) matches "zz".',
    )
  })

  it('refuses several values for a single-select', async () => {
    const { select } = fakeSelect([option('a'), option('b')])
    await expect(pick(select, ['a', 'b'])).rejects.toThrow(
      'harnessed: selectOption() was given several values for testId(card), a single-select.',
    )
  })

  it('replaces the selection of a multiple select', async () => {
    const options = [option('a'), option('b'), option('c')]
    options[0].selected = true
    const { select } = fakeSelect(options, { multiple: true })
    await pick(select, ['b', 'c'])
    expect(options.map(o => o.selected)).toEqual([false, true, true])
  })

  it('falls back to the global window when the document has no view', async () => {
    const { select, events } = fakeSelect([option('a')], { ownerDocument: { defaultView: null } })
    const page = pageWith(resolverFor(select))
    page.Event = class {
      constructor(
        readonly type: string,
        readonly init: Fake,
      ) {}
    }
    install(page)
    await call('select', { arg: { values: ['a'], target: 't' } })
    expect(events).toEqual(['input:{"bubbles":true,"composed":true}', 'change:{"bubbles":true}'])
  })
})

describe('pageCall lists', () => {
  const items = [
    node({ textContent: ' a ' }),
    node({ textContent: null }),
    node({ textContent: 'c' }),
  ]

  it('counts and reads the texts of every match', async () => {
    install(pageWith({ allNow: () => items } as unknown as Partial<PageApi>))
    expect((await call('count')).value).toBe(3)
    expect((await call('texts')).value).toEqual(['a', '', 'c'])
  })

  it('looks the last link of the scope up as an element, without entering its frame', async () => {
    const oneNow = vi.fn(() => node())
    const allNow = vi.fn(() => items)
    install(pageWith({ oneNow, allNow } as unknown as Partial<PageApi>))
    const scope = [
      { by: 'testId', id: 'outer' } as WireSelector,
      { ...SCOPE_LINK, frame: true } as WireSelector,
    ]
    expect((await call('count', { scope })).value).toBe(3)
    expect(oneNow).toHaveBeenCalledWith(null, [scope[0]], { ...scope[1], frame: false }, OPTIONS)
    expect(allNow).toHaveBeenCalledWith(null, scope, SELECTOR, OPTIONS)
  })

  it('answers absent while the scope is not on screen', async () => {
    install(pageWith({ oneNow: () => null } as unknown as Partial<PageApi>))
    const result = await call('texts', { scope: [SCOPE_LINK] })
    expect(result).toEqual({ value: null, href: 'http://test/', absent: true })
  })

  it('holds nothing when the scope link is ambiguous or out of range', async () => {
    const oneNow = (): never => {
      throw new Error('harnessed: strict mode violation')
    }
    install(pageWith({ oneNow, allNow: () => items } as unknown as Partial<PageApi>))
    expect((await call('count', { scope: [SCOPE_LINK] })).value).toBe(0)
    expect((await call('texts', { scope: [SCOPE_LINK] })).value).toEqual([])
  })

  it('lets a frame that cannot be entered through', async () => {
    const oneNow = (): never => {
      throw Object.assign(new Error('cannot enter'), { name: 'FrameEntryError' })
    }
    install(pageWith({ oneNow, allNow: () => items } as unknown as Partial<PageApi>))
    expect(() => call('count', { scope: [SCOPE_LINK] })).toThrow('cannot enter')
  })
})

describe('pageCall visibility through frames', () => {
  it('is hidden when a frame that holds the node is hidden', async () => {
    const page = pageWith(undefined)
    const frame = { ownerDocument: { defaultView: page } }
    const child: Fake = { frameElement: frame }
    const inner = node({ ownerDocument: { defaultView: child } })
    const seen: unknown[] = []
    page[NAME] = resolverFor(inner, {
      visible: (n: unknown) => {
        seen.push(n)
        return n !== frame
      },
    } as never)
    install(page)
    expect((await call('visible')).value).toBe(false)
    expect((await call('hidden')).value).toBe(true)
    expect(seen).toContain(inner)
  })

  it('is visible when the node and its frames are all visible', async () => {
    const page = pageWith(undefined)
    const frame = { ownerDocument: { defaultView: page } }
    const child: Fake = { frameElement: frame }
    page[NAME] = resolverFor(node({ ownerDocument: { defaultView: child } }))
    install(page)
    expect((await call('visible')).value).toBe(true)
    expect((await call('hidden')).value).toBe(false)
  })

  it('stops at a window with no frame element', async () => {
    const page = pageWith(
      resolverFor(node({ ownerDocument: { defaultView: { frameElement: null } } })),
    )
    install(page)
    expect((await call('visible')).value).toBe(true)
  })

  it('answers hidden for a node that is not there', async () => {
    expect((await read('hidden', null)).value).toBe(true)
    expect((await read('visible', null)).value).toBe(false)
  })
})

describe('pageCall finds the resolver', () => {
  it('throws the not-injected marker when there is no resolver and no source', () => {
    install(pageWith(undefined))
    expect(() => call('count')).toThrow('harnessed:not-injected')
  })

  it('installs the resolver from the source it is given', async () => {
    const page = pageWith(undefined, 'http://own/')
    install(page)
    const source = `window.${NAME} = { oneNow: function () { return null }, visible: function () { return true } }`
    const result = await call('visible', { source })
    expect(result).toEqual({ value: false, href: 'http://own/' })
  })

  it('uses the top-most window that has the resolver, and reads its address', async () => {
    const top = pageWith(resolverFor(node({ textContent: 'top' })), 'http://top/')
    const child: Fake = {
      location: { href: 'http://child/' },
      parent: top,
      [NAME]: resolverFor(node({ textContent: 'child' })),
    }
    install(child)
    expect(await call('text')).toEqual({ value: 'top', href: 'http://top/' })
  })

  it('uses a window below the top when the top has none', async () => {
    const top = pageWith(undefined, 'http://top/')
    const child: Fake = {
      location: { href: 'http://child/' },
      parent: top,
      [NAME]: resolverFor(node({ textContent: 'child' })),
    }
    install(child)
    expect(await call('text')).toEqual({ value: 'child', href: 'http://child/' })
  })

  it('stops at an ancestor it cannot read', async () => {
    const hidden = new Proxy(
      {},
      {
        get: () => {
          throw new Error('cross-origin')
        },
      },
    )
    const child: Fake = {
      location: { href: 'http://child/' },
      parent: hidden,
      [NAME]: resolverFor(node({ textContent: 'child' })),
    }
    install(child)
    expect(await call('text')).toEqual({ value: 'child', href: 'http://child/' })
  })
})

describe('pickTarget', () => {
  function dependency(over: Fake = {}): void {
    globals.harnessedTarget = {
      name: NAME,
      scope: [],
      selector: SELECTOR,
      options: OPTIONS,
      ...over,
    }
  }

  it('answers an empty list when the resolver is not there', () => {
    install(pageWith(undefined))
    dependency()
    expect(pickTarget()).toEqual([])
  })

  it('answers an empty list when nothing matches yet', () => {
    install(pageWith(resolverFor(null)))
    dependency()
    expect(pickTarget()).toEqual([])
  })

  it('answers the node it finds', () => {
    const found = node()
    install(pageWith(resolverFor(found)))
    dependency()
    expect(pickTarget()).toEqual([found])
  })

  it('picks the control of a label only when asked to', () => {
    const control = node({ localName: 'input' })
    const label = node({ localName: 'label', control })
    install(pageWith(resolverFor(label)))
    dependency({ control: true })
    expect(pickTarget()).toEqual([control])
    dependency({ control: false })
    expect(pickTarget()).toEqual([label])
    dependency({ control: true })
    expect(pickTarget()).toEqual([control])
  })

  it('answers an empty list for a label with no control', () => {
    install(pageWith(resolverFor(node({ localName: 'label', control: null }))))
    dependency({ control: true })
    expect(pickTarget()).toEqual([])
  })

  it('leaves a node that is not a label alone when asked for a control', () => {
    const found = node({ localName: 'button' })
    install(pageWith(resolverFor(found)))
    dependency({ control: true })
    expect(pickTarget()).toEqual([found])
  })

  it('finds the resolver in the top-most window, and keeps it past an ancestor it cannot read', () => {
    const found = node()
    const top = pageWith(resolverFor(found))
    install({ parent: top, location: { href: 'x' } })
    dependency()
    expect(pickTarget()).toEqual([found])
    const hidden = new Proxy(
      {},
      {
        get: () => {
          throw new Error('cross-origin')
        },
      },
    )
    install({ parent: hidden, [NAME]: resolverFor(found) })
    expect(pickTarget()).toEqual([found])
  })
})
