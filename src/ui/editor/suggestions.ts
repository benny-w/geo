/* Compact, explicit completion popup shared by both text editors. */
import { functionSignatureHelp, type SignatureHelp } from '../../language/signatures'
import { functionSuggestions, type FunctionSuggestions } from '../../language/suggestions'
import { placePopup } from '../popup'

export function bindSuggestions(input: HTMLTextAreaElement | HTMLInputElement, popup: HTMLElement | null, enabled: () => boolean) {
  if (!popup) return { refresh() {}, dispose() {} }
  const target: HTMLElement = input
  const list = popup
  const doc = input.ownerDocument
  const events = new AbortController()
  const options = { signal: events.signal }
  let matches: FunctionSuggestions | undefined
  let selected = 0
  let composing = false
  let dismissed = ''
  let typedAt: string | undefined
  let itemEvents = new AbortController()
  const identity = () => `${input.value}:${input.selectionStart}:${input.selectionEnd}`
  input.setAttribute('aria-autocomplete', 'list')
  input.setAttribute('aria-controls', list.id)

  function hide() {
    list.hidden = true
    input.setAttribute('aria-expanded', 'false')
    input.removeAttribute('aria-activedescendant')
    matches = undefined
  }
  function stopTyping() { typedAt = undefined; hide() }

  function position() {
    const rect = input.getBoundingClientRect()
    // A mirror follows wrapped rows, horizontal scroll, and the editor's typography.
    const mirror = doc.createElement('div')
    const style = getComputedStyle(input)
    Object.assign(mirror.style, { position: 'fixed', visibility: 'hidden', left: `${rect.left}px`, top: `${rect.top}px`,
      width: `${rect.width}px`, boxSizing: style.boxSizing, font: style.font, lineHeight: style.lineHeight,
      padding: style.padding, border: style.border, whiteSpace: !('wrap' in input) || input.wrap === 'off' ? 'pre' : 'pre-wrap', overflowWrap: 'break-word' })
    mirror.textContent = input.value.slice(0, input.selectionStart ?? input.value.length)
    const marker = doc.createElement('span')
    marker.textContent = '\u200b'
    mirror.append(marker)
    doc.body.append(mirror)
    const caret = marker.getBoundingClientRect()
    mirror.remove()
    const screen = doc.documentElement
    const x = caret.left - input.scrollLeft, y = caret.bottom - input.scrollTop
    placePopup(list, x, y + list.offsetHeight > screen.clientHeight - 8 ? y - list.offsetHeight - 24 : y + 3)
  }

  function mark() {
    Array.from(list.children).forEach((item, index) => item.setAttribute('aria-selected', String(index === selected)))
    input.setAttribute('aria-activedescendant', `${list.id}-${selected}`)
  }

  function accept() {
    if (!matches) return
    const { start, end, names } = matches
    const name = names[selected]
    input.setSelectionRange(start, end)
    // The ordinary editor path records an accurate replacement range and undo step.
    input.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertReplacementText', data: name }))
    input.setRangeText(name, start, end, 'end')
    dismissed = ''
    hide()
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.focus({ preventScroll: true })
  }

  function showSignatures(help: SignatureHelp) {
    matches = undefined
    list.setAttribute('role', 'note')
    list.setAttribute('aria-label', 'Function arguments')
    list.classList.toggle('shows-signatures', true)
    list.replaceChildren(...[...(help.tip ? [help.tip] : []), ...help.signatures].map(signature => {
      const item = doc.createElement('div')
      item.className = 'function-signature'
      item.textContent = signature
      return item
    }))
    input.setAttribute('aria-expanded', 'false')
    input.removeAttribute('aria-activedescendant')
  }

  function refresh() {
    const caret = input.selectionStart ?? input.value.length
    const atLineEnd = caret === input.value.length || input.value[caret] === '\n'
    if (typeof input.selectionStart !== 'number' || !enabled() || composing || doc.activeElement !== input || identity() === dismissed ||
      typedAt !== identity() || input.selectionStart !== input.selectionEnd || !atLineEnd) { hide(); return }
    const row = input.value.slice(input.value.lastIndexOf('\n', caret - 1) + 1, caret)
    const opening = row.indexOf('(')
    if (opening !== -1 && row.length > opening + 1) { hide(); return }
    const help = functionSignatureHelp(input.value, caret, input.selectionEnd ?? caret)
    matches = functionSuggestions(input.value, caret, input.selectionEnd ?? caret)
    itemEvents.abort()
    itemEvents = new AbortController()
    if (help && (help.atName || !matches)) showSignatures(help)
    else if (matches) {
      selected = 0
      list.setAttribute('role', 'listbox')
      list.setAttribute('aria-label', 'Functions')
      list.classList.toggle('shows-signatures', false)
      list.replaceChildren(...matches.names.map((name, index) => {
        const item = doc.createElement('button')
        item.type = 'button'
        item.className = 'ui-menu-item'
        item.id = `${list.id}-${index}`
        item.tabIndex = -1
        item.setAttribute('role', 'option')
        item.textContent = name
        item.addEventListener('pointerdown', event => { event.preventDefault(); selected = index; accept() }, { signal: itemEvents.signal })
        return item
      }))
      input.setAttribute('aria-expanded', 'true')
      mark()
    } else { hide(); return }
    list.hidden = false
    position()
  }

  target.addEventListener('keydown', event => {
    if (list.hidden || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismissed = identity(); hide(); return }
    if (!matches) return
    if (event.key === 'Tab' && !event.shiftKey) { event.preventDefault(); accept() }
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      selected = (selected + (event.key === 'ArrowDown' ? 1 : matches.names.length - 1)) % matches.names.length
      mark()
    }
  }, options)
  target.addEventListener('input', () => { typedAt = identity(); refresh() }, options)
  target.addEventListener('pointerdown', stopTyping, options)
  target.addEventListener('click', stopTyping, options)
  target.addEventListener('keyup', event => {
    if (['Escape', 'Tab'].includes(event.key) || matches && ['ArrowDown', 'ArrowUp'].includes(event.key)) return
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) stopTyping()
    else refresh()
  }, options)
  target.addEventListener('blur', stopTyping, options)
  target.addEventListener('compositionstart', () => { composing = true; stopTyping() }, options)
  target.addEventListener('compositionend', () => { composing = false; typedAt = identity(); refresh() }, options)
  doc.addEventListener('scroll', event => {
    if (!list.contains(event.target as Node)) stopTyping()
  }, { ...options, capture: true })
  window.addEventListener('resize', stopTyping, options)
  hide()
  return { refresh, dispose() { events.abort(); itemEvents.abort(); hide() } }
}
