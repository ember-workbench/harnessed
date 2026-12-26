import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { configure, createQuery, resetConfig, testId } from '@harnessed-ts/core'
import type { Query } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'

/**
 * What the catalog's single hover/focus/press spec cannot see: keys pressed the
 * way a browser would handle them, hover leaving one element for another,
 * options picked by label, and focus on elements test-helpers will not focus.
 * Each case is what the dom and Playwright drivers already do.
 */
function target(id: string): Query {
  return createQuery(ember(), [], testId(id))
}

/** Not `input`: in a strict-mode template that name would shadow `<input>`. */
function field(id: string): HTMLInputElement {
  return document.querySelector(`[data-testid="${id}"]`) as HTMLInputElement
}

function recordKeys(log: string[]) {
  return (event: KeyboardEvent) => log.push(event.key)
}

module('Ember driver | interactions', function (hooks) {
  setupRenderingTest(hooks)

  test('press dispatches the key as given, on any element', async function (assert) {
    const keys: string[] = []
    const record = recordKeys(keys)
    await render(
      <template>
        <button type="button" data-testid="b" {{on "keydown" record}}>B</button>
      </template>,
    )
    await target('b').press('j')
    await target('b').press('Escape')
    assert.deepEqual(keys, ['j', 'Escape'])
  })

  test('press on an element that cannot take focus goes where a browser sends it', async function (assert) {
    // As under the dom and Playwright drivers: the element cannot be focused,
    // so the key goes to whatever has focus — not a refusal, as test-helpers'
    // focus() would make it.
    const keys: string[] = []
    const record = recordKeys(keys)
    document.addEventListener('keydown', record)
    try {
      await render(<template><div role="dialog" data-testid="d">Dialog</div></template>)
      await target('d').press('Escape')
    } finally {
      document.removeEventListener('keydown', record)
    }
    assert.deepEqual(keys, ['Escape'])
  })

  test('focus and blur do not throw on an element that is not focusable', async function (assert) {
    await render(<template><p data-testid="p">text</p></template>)
    await target('p').focus()
    await target('p').blur()
    assert.ok(true)
  })

  test('Backspace deletes before the caret, and nothing at position 0', async function (assert) {
    await render(<template><input data-testid="t" value="abc" /></template>)
    field('t').focus()
    field('t').setSelectionRange(1, 1)
    await target('t').press('Backspace')
    assert.strictEqual(field('t').value, 'bc')
    field('t').setSelectionRange(0, 0)
    await target('t').press('Backspace')
    assert.strictEqual(field('t').value, 'bc')
  })

  test('a printable key is inserted at the caret', async function (assert) {
    await render(<template><input data-testid="t" value="abc" /></template>)
    field('t').focus()
    field('t').setSelectionRange(1, 1)
    await target('t').press('x')
    assert.strictEqual(field('t').value, 'axbc')
  })

  test('Delete deletes after the caret, and nothing at the end', async function (assert) {
    await render(<template><input data-testid="t" value="abc" /></template>)
    field('t').focus()
    field('t').setSelectionRange(1, 1)
    await target('t').press('Delete')
    assert.deepEqual([field('t').value, field('t').selectionStart], ['ac', 1])
    field('t').setSelectionRange(2, 2)
    await target('t').press('Delete')
    assert.strictEqual(field('t').value, 'ac')
  })

  test('a key that deletes nothing sends no input event', async function (assert) {
    let inputs = 0
    const count = () => inputs++
    await render(<template><input data-testid="t" value="a" {{on "input" count}} /></template>)
    field('t').focus()
    field('t').setSelectionRange(0, 0)
    await target('t').press('Backspace')
    field('t').setSelectionRange(1, 1)
    await target('t').press('Delete')
    assert.strictEqual(inputs, 0)
  })

  test('each editing key replaces the selection, and says so in its input event', async function (assert) {
    const inputs: unknown[] = []
    const record = (event: Event) => {
      const { inputType, data } = event as InputEvent
      inputs.push([inputType, data])
    }
    await render(
      <template><textarea data-testid="t" maxlength="6" {{on "input" record}}></textarea></template>,
    )
    const results: unknown[] = []
    for (const key of ['x', 'Backspace', 'Delete', 'Enter', 'Escape']) {
      field('t').value = 'abcdef'
      field('t').focus()
      field('t').setSelectionRange(1, 3)
      await target('t').press(key)
      results.push([field('t').value, field('t').selectionStart, field('t').selectionEnd])
    }
    assert.deepEqual(results, [
      ['axdef', 2, 2],
      ['adef', 1, 1],
      ['adef', 1, 1],
      ['a\ndef', 2, 2],
      ['abcdef', 1, 3],
    ])
    assert.deepEqual(inputs, [
      ['insertText', 'x'],
      ['deleteContentBackward', null],
      ['deleteContentForward', null],
      ['insertLineBreak', null],
    ])
  })

  test('a key changes no field that a user cannot edit', async function (assert) {
    await render(
      <template>
        <input data-testid="readonly" value="a" readonly />
        <input data-testid="checkbox" type="checkbox" value="a" />
        <button type="button" data-testid="button" value="a">B</button>
      </template>,
    )
    for (const id of ['readonly', 'checkbox', 'button']) {
      await target(id).press('x')
      await target(id).press('Delete')
      assert.strictEqual(field(id).value, 'a', id)
    }
  })

  test('Enter in a field with no form does nothing', async function (assert) {
    await render(<template><input data-testid="t" value="a" /></template>)
    await target('t').press('Enter')
    assert.strictEqual(field('t').value, 'a')
  })

  test('ControlOrMeta is one modifier, and Meta and Alt chords type nothing', async function (assert) {
    const keys: string[] = []
    const record = recordKeys(keys)
    await render(<template><input data-testid="t" {{on "keydown" record}} /></template>)
    await target('t').press('ControlOrMeta+a')
    assert.true(['Control', 'Meta'].includes(keys[0]!), keys[0])
    await target('t').press('Meta+b')
    await target('t').press('Alt+c')
    await target('t').press('Shift+D')
    assert.strictEqual(field('t').value, 'D')
  })

  test('two keys that are not modifiers are pressed one after the other', async function (assert) {
    const events: string[] = []
    const record = (event: KeyboardEvent) => events.push(`${event.type} ${event.key}`)
    await render(
      <template>
        <input data-testid="t" {{on "keydown" record}} {{on "keyup" record}} />
      </template>,
    )
    await target('t').press('a+Shift')
    assert.deepEqual(events, ['keydown a', 'keyup a', 'keydown Shift', 'keyup Shift'])
    assert.strictEqual(field('t').value, 'a')
  })

  test('Backspace works in an email input, which has no selection API', async function (assert) {
    // Typed first, as the catalog's own frame spec does: where a bare focus()
    // leaves the caret is not something browsers agree on.
    await render(<template><input type="email" data-testid="e" /></template>)
    await target('e').fill('a@b')
    await target('e').press('Backspace')
    assert.strictEqual(field('e').value, 'a@')
  })

  test('a key past maxlength is dropped, not thrown', async function (assert) {
    await render(<template><input data-testid="m" maxlength="2" value="ab" /></template>)
    await target('m').press('c')
    assert.strictEqual(field('m').value, 'ab')
  })

  test('click sends the pointer events a browser sends, around the mouse ones', async function (assert) {
    // Handlers on pointerup (links that must survive a re-render mid-click) never ran:
    // test-helpers' click sends only mousedown, mouseup and click.
    const events: string[] = []
    const record = (event: Event) => events.push(event.type)
    await render(
      <template>
        <button
          type="button"
          data-testid="b"
          {{on "pointerdown" record}}
          {{on "mousedown" record}}
          {{on "pointerup" record}}
          {{on "mouseup" record}}
          {{on "click" record}}
        >B</button>
      </template>,
    )
    await target('b').click()
    assert.deepEqual(events, ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
  })

  test('hovering one element and then another leaves the first', async function (assert) {
    const events: string[] = []
    const leftA = () => events.push('leave a')
    const enteredB = () => events.push('enter b')
    await render(
      <template>
        <span data-testid="a" {{on "mouseleave" leftA}}>A</span>
        <span data-testid="b" {{on "mouseenter" enteredB}}>B</span>
      </template>,
    )
    await target('a').hover()
    await target('b').hover()
    assert.deepEqual(events, ['leave a', 'enter b'])
  })

  test('selectOption matches a label as well as a value, and refuses a miss', async function (assert) {
    await render(
      <template>
        <select data-testid="s">
          <option value="free">Free</option>
          <option value="pro">Pro</option>
        </select>
      </template>,
    )
    await target('s').selectOption('Pro')
    assert.strictEqual(field('s').value, 'pro')
    await assert.rejects(target('s').selectOption('nope'))
    assert.strictEqual(field('s').value, 'pro', 'a miss leaves the selection alone')
  })

  test('upload leaves the document unpatched for later tests', async function (assert) {
    // user-event's setup patches a document for good: every input focused after
    // it reads back a number as `String(Number(value))`, "42.50" as "42.5". An
    // iframe's document, so no earlier test has patched it.
    const frame = document.createElement('iframe')
    document.body.append(frame)
    try {
      const doc = frame.contentDocument!
      doc.body.innerHTML = '<input type="file" data-testid="f"><input type="number" data-testid="n">'
      await createQuery(ember({ root: doc.body }), [], testId('f')).upload(new File(['x'], 'x.txt'))
      const amount = doc.querySelector<HTMLInputElement>('[data-testid="n"]')!
      // A capture listener on the document is what patches: a synthetic focus
      // reaches it whether or not the frame has the browser's focus.
      amount.dispatchEvent(new FocusEvent('focus'))
      amount.value = '42.50'
      assert.strictEqual(amount.value, '42.50')
    } finally {
      frame.remove()
    }
  })

  test('click leaves the document unpatched for later tests', async function (assert) {
    // As upload above: clicking through user-event patched the shared document.
    const frame = document.createElement('iframe')
    document.body.append(frame)
    try {
      const doc = frame.contentDocument!
      doc.body.innerHTML = '<button type="button" data-testid="b">B</button><input type="number" data-testid="n">'
      await createQuery(ember({ root: doc.body }), [], testId('b')).click()
      const amount = doc.querySelector<HTMLInputElement>('[data-testid="n"]')!
      amount.dispatchEvent(new FocusEvent('focus'))
      amount.value = '42.50'
      assert.strictEqual(amount.value, '42.50')
    } finally {
      frame.remove()
    }
  })

  for (const [name, act] of [
    ['press', (query: Query) => query.press('Enter')],
    ['hover', (query: Query) => query.hover()],
    ['selectOption', (query: Query) => query.selectOption('Pro')],
  ] as const) {
    test(`${name} leaves the document unpatched for later tests`, async function (assert) {
      // As click and upload above: user-event patched the shared document.
      const frame = document.createElement('iframe')
      document.body.append(frame)
      try {
        const doc = frame.contentDocument!
        doc.body.innerHTML =
          '<select data-testid="t"><option value="free">Free</option><option value="pro">Pro</option></select>' +
          '<input type="number" data-testid="n">'
        await act(createQuery(ember({ root: doc.body }), [], testId('t')))
        const amount = doc.querySelector<HTMLInputElement>('[data-testid="n"]')!
        amount.dispatchEvent(new FocusEvent('focus'))
        amount.value = '42.50'
        assert.strictEqual(amount.value, '42.50')
      } finally {
        frame.remove()
      }
    })
  }

  test('a multi-select picks exactly the given options', async function (assert) {
    await render(
      <template>
        <select multiple data-testid="s">
          <option value="a" selected>A</option>
          <option value="b">B</option>
          <option value="c">C</option>
        </select>
      </template>,
    )
    await target('s').selectOption(['B', 'c'])
    assert.deepEqual(
      [...(field('s') as unknown as HTMLSelectElement).selectedOptions].map(option => option.value),
      ['b', 'c'],
    )
  })

  test('press sends keydown and keyup, and a prevented keydown types nothing', async function (assert) {
    const events: string[] = []
    const record = (event: KeyboardEvent) => events.push(`${event.type} ${event.key}`)
    const block = (event: KeyboardEvent) => event.preventDefault()
    await render(
      <template>
        <input data-testid="t" {{on "keydown" record}} {{on "keyup" record}} />
        <input data-testid="p" {{on "keydown" block}} />
      </template>,
    )
    await target('t').press('x')
    await target('p').press('y')
    assert.deepEqual(events, ['keydown x', 'keyup x'])
    assert.strictEqual(field('t').value, 'x')
    assert.strictEqual(field('p').value, '')
  })

  test('a chord holds its modifiers down around the key, as Playwright names it', async function (assert) {
    const events: string[] = []
    const record = (event: KeyboardEvent) =>
      events.push(`${event.type} ${event.key}${event.shiftKey ? ' shift' : ''}${event.ctrlKey ? ' ctrl' : ''}`)
    await render(
      <template>
        <input data-testid="t" {{on "keydown" record}} {{on "keyup" record}} />
      </template>,
    )
    await target('t').press('Control+Shift+ArrowDown')
    assert.deepEqual(events, [
      'keydown Control ctrl',
      'keydown Shift shift ctrl',
      'keydown ArrowDown shift ctrl',
      'keyup ArrowDown shift ctrl',
      'keyup Shift ctrl',
      'keyup Control',
    ])
  })

  test('each key event carries the code a US keyboard sends, as a browser does', async function (assert) {
    // Apps match shortcuts on `code` (`event.code === 'ArrowRight'`), so a key with no code matches nothing.
    const codes: string[] = []
    const record = (event: KeyboardEvent) => codes.push(`${event.type} ${event.code}`)
    await render(
      <template>
        <input data-testid="t" {{on "keydown" record}} {{on "keyup" record}} />
      </template>,
    )
    for (const chord of ['Shift+ArrowRight', 'a', 'Q', '7', ' ', '/', 'Control+Alt+Meta+Enter']) {
      await target('t').press(chord)
    }
    assert.deepEqual(codes, [
      'keydown ShiftLeft',
      'keydown ArrowRight',
      'keyup ArrowRight',
      'keyup ShiftLeft',
      'keydown KeyA',
      'keyup KeyA',
      'keydown KeyQ',
      'keyup KeyQ',
      'keydown Digit7',
      'keyup Digit7',
      'keydown Space',
      'keyup Space',
      'keydown Slash',
      'keyup Slash',
      'keydown ControlLeft',
      'keydown AltLeft',
      'keydown MetaLeft',
      'keydown Enter',
      'keyup Enter',
      'keyup MetaLeft',
      'keyup AltLeft',
      'keyup ControlLeft',
    ])
  })

  test('a shortcut chord types nothing, and + alone is the plus key', async function (assert) {
    await render(<template><input data-testid="t" /></template>)
    await target('t').press('Control+a')
    await target('t').press('+')
    assert.strictEqual(field('t').value, '+')
  })

  test('Tab moves focus to the next field, from where keydown left it', async function (assert) {
    // A popup's search field sends focus back to its trigger on Tab; Tab then
    // goes on from the trigger, not from the field.
    const back = () => field('trigger').focus()
    await render(
      <template>
        <button type="button" data-testid="trigger">Open</button>
        <input disabled />
        <input data-testid="next" />
        <input data-testid="search" {{on "keydown" back}} />
      </template>,
    )
    await target('search').press('Tab')
    assert.strictEqual(document.activeElement, field('next'))
  })

  test('Shift+Tab moves focus to the previous field', async function (assert) {
    await render(
      <template>
        <input data-testid="before" />
        <input disabled />
        <input data-testid="here" />
      </template>,
    )
    await target('here').press('Shift+Tab')
    assert.strictEqual(document.activeElement, field('before'))
  })

  test('Tab goes into the element that has focus, and Shift+Tab out to it', async function (assert) {
    // A dialog that takes focus when it opens: Tab goes to its first button.
    await render(
      <template>
        <button type="button" data-testid="before">Before</button>
        {{! template-lint-disable no-noninteractive-tabindex }}
        <div tabindex="0" data-testid="dialog">
          <button type="button" data-testid="first">First</button>
          <button type="button">Second</button>
        </div>
      </template>,
    )
    await target('dialog').press('Tab')
    assert.strictEqual(document.activeElement, field('first'))
    await target('first').press('Shift+Tab')
    assert.strictEqual(document.activeElement, field('dialog'))
    await target('dialog').press('Shift+Tab')
    assert.strictEqual(document.activeElement, field('before'))
  })

  test('Tab with nothing focused goes to the first field, and past the last one to none', async function (assert) {
    const frame = document.createElement('iframe')
    document.body.append(frame)
    try {
      const doc = frame.contentDocument!
      doc.body.innerHTML =
        '<p data-testid="p">text</p><a>no link</a><input type="hidden"><button hidden>H</button><button data-testid="b">B</button>'
      const press = (id: string, key: string) =>
        createQuery(ember({ root: doc.body }), [], testId(id)).press(key)
      await press('p', 'Tab')
      assert.strictEqual(doc.activeElement, doc.querySelector('[data-testid="b"]'))
      await press('b', 'Tab')
      assert.strictEqual(doc.activeElement, doc.body)
    } finally {
      frame.remove()
    }
  })

  test('Enter in a form field submits the form', async function (assert) {
    let submits = 0
    const submit = (event: Event) => {
      event.preventDefault()
      submits++
    }
    await render(
      <template>
        <form {{on "submit" submit}}>
          <input data-testid="t" />
          <button type="submit">Go</button>
        </form>
      </template>,
    )
    await target('t').press('Enter')
    assert.strictEqual(submits, 1)
  })

  test('upload drops files the input does not accept, and skips a disabled input', async function (assert) {
    const names: string[] = []
    const record = (event: Event) =>
      names.push(...[...((event.target as HTMLInputElement).files ?? [])].map(file => file.name))
    await render(
      <template>
        <input type="file" multiple accept=".csv,image/*" data-testid="f" {{on "change" record}} />
        <input type="file" disabled data-testid="d" {{on "change" record}} />
      </template>,
    )
    await target('f').upload([
      new File(['a'], 'a.CSV'),
      new File(['b'], 'b.txt', { type: 'text/plain' }),
      new File(['c'], 'c.png', { type: 'image/png' }),
    ])
    await target('d').upload(new File(['d'], 'd.csv'))
    assert.deepEqual(names, ['a.CSV', 'c.png'])
    assert.strictEqual(field('d').files?.length, 0)
  })

  test('a test id that is not a plain name is refused, not read as absent', async function (assert) {
    configure({ testIdAttribute: 'data-test-*' })
    try {
      await render(<template><p data-test-here>text</p></template>)
      const bad = testId('not a name')
      for (const query of [
        createQuery(ember(), [], bad),
        createQuery(ember(), [bad], testId('here')),
      ]) {
        const refusal = /not a valid data-test-\* test id/
        await assert.rejects(query.isVisible({ timeout: 100 }), refusal, 'isVisible')
        await assert.rejects(query.count(), refusal, 'count')
        await assert.rejects(query.waitFor('hidden', { timeout: 500 }), refusal, 'waitFor')
      }
    } finally {
      resetConfig()
    }
  })
})

import { on } from '@ember/modifier'
