/** Why an element cannot be typed into yet; each may change while a fill waits. */
export type NotEditable = 'disabled' | 'readonly' | 'unfocused'

/**
 * The page side of `fill()`: makes the element ready to take typed text, or
 * says why it cannot yet. Serialised into the page: no closures, so each helper
 * lives inside it.
 */
export function prepareEdit(
  node: Element,
  setValueTypes: string[],
  next: string,
): 'done' | 'type' | NotEditable {
  const element = node as HTMLElement
  const input = node as HTMLInputElement
  const control = node.localName === 'input' || node.localName === 'textarea'

  // `:disabled` covers a control disabled by an ancestor fieldset.
  const blockedReason = (): NotEditable | null => {
    if (node.matches(':disabled')) return 'disabled'
    return input.readOnly ? 'readonly' : null
  }

  const holdsFocus = (): boolean => {
    const active = node.ownerDocument.activeElement
    // Inside a contenteditable host, focus lands on the host.
    const host = active as HTMLElement | null
    if (control) return active === node
    return active === node || (host !== null && host.isContentEditable && host.contains(node))
  }

  const setDirectly = (): void => {
    input.value = next
    if (input.value !== next) throw new Error(`harnessed: malformed value "${next}".`)
    node.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
    node.dispatchEvent(new Event('change', { bubbles: true }))
  }

  const selectText = (): void => {
    if (control) {
      input.select()
      return
    }
    const range = node.ownerDocument.createRange()
    range.selectNodeContents(node)
    const selection = node.ownerDocument.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
  }

  if (!control && !element.isContentEditable) {
    throw new Error(
      `harnessed: fill() needs an <input>, <textarea> or [contenteditable] element, not a <${node.localName}>.`,
    )
  }
  const blocked = control ? blockedReason() : null
  if (blocked !== null) return blocked
  element.focus()
  if (!holdsFocus()) return 'unfocused'
  if (node.localName === 'input' && setValueTypes.includes(input.type)) {
    setDirectly()
    return 'done'
  }
  selectText()
  return 'type'
}
