/* Searches the full tool catalog and delegates selection to the toolbar. */
import { menuToolbarButtons, type ToolbarButton } from '../../settings/toolbar'
import { getSettings, subscribeSettings } from '../../settings/model'
import { isOtherTextInput, isShortcutDialog } from '../../settings/shortcuts'
import { placeAnchoredPopup } from '../popup'
import { ariaShortcut, formatShortcut } from '../shortcut-labels'
import { createHelpButton } from '../tooltip'

export function createToolSearch(element: HTMLElement,
  onChoose: (tool: ToolbarButton, keyboard: boolean, anchor: HTMLElement) => void, beforeOpen: () => void) {
  const root = element.querySelector<HTMLElement>('.tool-search')
  if (!root) return undefined
  const popup = root.querySelector<HTMLElement>('.tool-search-popup')!
  const input = root.querySelector<HTMLInputElement>('.tool-search-input')!
  const field = root.querySelector<HTMLElement>('.tool-search-field')
  const compact = root.querySelector<HTMLButtonElement>('.tool-search-compact')
  const results = root.querySelector<HTMLElement>('.tool-search-results')!
  const empty = root.querySelector<HTMLElement>('.tool-search-empty')!
  const doc = element.ownerDocument
  const events = new AbortController(), options = { signal: events.signal }
  let resultEvents = new AbortController()
  let restoringFocus = false
  function focusInput() { restoringFocus = true; input.focus(); restoringFocus = false }
  let matches: ToolbarButton[] = []
  let items: HTMLButtonElement[] = []
  const catalog = [...menuToolbarButtons].sort((a, b) => a.label.localeCompare(b.label))
  input.placeholder = `Search tools (${formatShortcut('Mod+K')})`
  input.dataset.tooltip = `Search tools (${formatShortcut('Mod+K')})`
  input.setAttribute('aria-keyshortcuts', ariaShortcut('Mod+K'))
  if (compact) compact.dataset.tooltip = input.dataset.tooltip

  function anchor() {
    return compact?.offsetWidth ? compact : input
  }

  function updateFade() {
    const overflow = input.value.length > 0 && input.scrollWidth > input.clientWidth
    input.classList.toggle('overflow-left', overflow && input.scrollLeft > 1)
    input.classList.toggle('overflow-right', overflow && input.scrollWidth - input.clientWidth - input.scrollLeft > 1)
  }
  let fadeFrame = 0
  function scheduleFade() {
    updateFade()
    cancelAnimationFrame(fadeFrame)
    fadeFrame = requestAnimationFrame(() => { fadeFrame = 0; updateFade() })
  }
  for (const type of ['input', 'scroll', 'focus', 'blur', 'select', 'keyup', 'pointerup']) {
    input.addEventListener(type, scheduleFade, options)
  }
  const fadeObserver = new ResizeObserver(scheduleFade)
  fadeObserver.observe(input)

  function close() {
    popup.hidden = true
    input.setAttribute('aria-expanded', 'false')
    compact?.setAttribute('aria-expanded', 'false')
    if (field?.parentElement === popup) root!.insertBefore(field, popup)
  }

  function returnFocus() {
    if (anchor() === input) focusInput()
    else compact!.focus({ preventScroll: true })
  }

  function choose(index: number, keyboard: boolean) {
    if (element.closest?.('.inversion-active')) return
    const tool = matches[index]
    if (!tool) return
    close(); input.value = ''; updateFade(); returnFocus()
    onChoose(tool, keyboard, anchor())
  }

  function render() {
    resultEvents.abort(); resultEvents = new AbortController()
    const query = input.value.trim().toLowerCase()
    matches = catalog.filter(tool => `${tool.label} ${tool.command ?? ''}`.toLowerCase().includes(query))
    const shortcuts = getSettings().shortcuts
    const rows = matches.map((tool, index) => {
      const row = doc.createElement('div'); row.className = 'tool-search-result'
      const item = doc.createElement('button'); item.type = 'button'
      item.className = 'tool-search-choice ui-menu-item'
      item.dataset.tool = tool.id
      const bindings = shortcuts.filter(binding => binding.tool === tool.id)
      const keys = bindings.map(binding => formatShortcut(binding.keys)).join(', ')
      const description = `${tool.label}${keys ? ` (${keys})` : ''}\n${tool.description}`
      item.setAttribute('aria-keyshortcuts', bindings.map(binding => ariaShortcut(binding.keys)).join(' '))
      const icon = doc.createElement('img'); icon.src = tool.icon; icon.alt = ''; icon.draggable = false
      const label = doc.createElement('span'); label.textContent = tool.label
      item.append(icon, label)
      const opts = { signal: resultEvents.signal }
      item.addEventListener('click', event => choose(index, event.detail === 0), opts)
      item.addEventListener('keydown', event => {
        let next: number
        if (event.key === 'ArrowDown') next = (index + 1) % items.length
        else if (event.key === 'ArrowUp') {
          if (index === 0) { event.preventDefault(); input.focus(); return }
          next = index - 1
        }
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = items.length - 1
        else return
        event.preventDefault(); items[next].focus()
      }, opts)
      row.append(item, createHelpButton(doc, tool.label, description))
      return row
    })
    items = rows.map(row => row.querySelector<HTMLButtonElement>('.tool-search-choice')!)
    results.replaceChildren(...rows)
    results.scrollTop = 0
    empty.hidden = matches.length > 0
    if (!popup.hidden) placeAnchoredPopup(popup, anchor())
  }

  function open() {
    if (element.closest?.('.inversion-active')) return
    if (!popup.hidden) { focusInput(); return }
    beforeOpen()
    render()
    if (compact?.offsetWidth && field) popup.insertBefore(field, results)
    popup.hidden = false
    input.setAttribute('aria-expanded', 'true')
    compact?.setAttribute('aria-expanded', 'true')
    placeAnchoredPopup(popup, anchor())
    focusInput()
  }

  compact?.addEventListener('click', () => popup.hidden ? open() : close(), options)
  input.addEventListener('click', open, options)
  input.addEventListener('focus', () => { if (!restoringFocus) open() }, options)
  input.addEventListener('input', () => popup.hidden ? open() : render(), options)
  input.addEventListener('keydown', event => {
    if (event.isComposing) return
    if (popup.hidden) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); open() }
      return
    }
    if (event.key === 'Enter') { event.preventDefault(); choose(0, true) }
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      items[event.key === 'ArrowDown' ? 0 : items.length - 1]?.focus()
    }
  }, options)
  doc.addEventListener('pointerdown', event => { if (!root.contains(event.target as Node)) close() }, options)
  doc.addEventListener('focusin', event => { if (!root.contains(event.target as Node)) close() }, options)
  doc.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey || event.shiftKey ||
      !!event.ctrlKey === !!event.metaKey || event.getModifierState?.('AltGraph') ||
      (event.code ? event.code !== 'KeyK' : event.key.toLowerCase() !== 'k') ||
      element.closest?.('.inversion-active')) return
    if ([event.target, doc.activeElement].some(target =>
      (isShortcutDialog(target) || isOtherTextInput(target)) && !root.contains(target as Node))) return
    event.preventDefault(); open()
  }, options)
  doc.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || popup.hidden) return
    event.preventDefault(); close(); returnFocus()
  }, options)

  const unsubscribe = subscribeSettings((next, previous) => {
    if (!popup.hidden && JSON.stringify(next.shortcuts) !== JSON.stringify(previous.shortcuts)) render()
  })
  close()
  return { close, dispose() { unsubscribe(); events.abort(); resultEvents.abort(); fadeObserver.disconnect(); cancelAnimationFrame(fadeFrame); close() } }
}
