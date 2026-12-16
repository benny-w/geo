/* Shows a row's full result and copies it as plain text. */
import { placePopup } from '../popup'

export interface ResultDetails { heading: string; text: string; note?: string }

export function createResultMenu(panel: HTMLElement, input: HTMLTextAreaElement) {
  const doc = panel.ownerDocument
  const menu = doc.createElement('div')
  menu.className = 'editor-result-menu ui-popup ui-menu'
  menu.setAttribute('role', 'dialog')
  menu.setAttribute('aria-labelledby', 'editor-result-heading')
  menu.setAttribute('aria-describedby', 'editor-result-value')
  menu.hidden = true
  const heading = doc.createElement('div')
  heading.id = 'editor-result-heading'
  const value = doc.createElement('div')
  value.id = 'editor-result-value'
  const note = doc.createElement('div')
  const copy = doc.createElement('button')
  copy.type = 'button'
  copy.textContent = 'Copy annotation'
  const status = doc.createElement('div')
  status.className = 'editor-result-copy-status'
  status.setAttribute('role', 'status')
  menu.append(heading, value, note, copy, status)
  panel.append(menu)

  const events = new AbortController()
  const options = { signal: events.signal }
  let active: { details: ResultDetails; x: number; y: number } | undefined

  function close(restoreFocus = false) {
    if (!active) return
    const focused = menu.contains(doc.activeElement)
    active = undefined
    menu.hidden = true
    if (restoreFocus && focused) input.focus({ preventScroll: true })
  }

  function dismissOutside(event: Event) {
    if (!menu.contains(event.target as Node)) close(event.type === 'scroll')
  }
  doc.addEventListener('pointerdown', dismissOutside, options)
  doc.addEventListener('focusin', dismissOutside, options)
  doc.addEventListener('scroll', dismissOutside, { ...options, capture: true })
  window.addEventListener('resize', () => close(true), options)
  menu.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    close(true)
  }, options)
  copy.addEventListener('click', async () => {
    const result = active
    if (!result) return
    try {
      await navigator.clipboard.writeText(result.details.text)
      if (active === result) close(true)
    } catch {
      if (active === result) {
        status.textContent = 'Could not copy annotation.'
        placePopup(menu, result.x, result.y)
      }
    }
  }, options)

  return {
    open(result: ResultDetails, x: number, y: number) {
      active = { details: result, x, y }
      heading.textContent = result.heading
      value.textContent = result.text
      note.textContent = result.note ?? ''
      note.hidden = !result.note
      status.textContent = ''
      menu.hidden = false
      placePopup(menu, x, y)
      copy.focus({ preventScroll: true })
    },
    close,
    dispose() { close(); events.abort(); menu.remove() },
  }
}
