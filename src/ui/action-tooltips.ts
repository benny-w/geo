/* Button names and current shortcut bindings, shared across the application UI. */
import { getSettings, subscribeSettings } from '../settings/model'
import { shortcutTarget } from '../settings/shortcuts'
import { ariaShortcut, formatShortcut } from './shortcut-labels'

const selector = '[data-shortcut-action], [data-shortcut-keys]'

export function bindActionTooltips(root: HTMLElement) {
  const events = new AbortController(), options = { signal: events.signal }
  function describe(element: HTMLElement) {
    const action = element.dataset.shortcutAction
    const target = action ? shortcutTarget(action) : undefined
    const keys = action ? getSettings().shortcuts.filter(binding => binding.tool === action).map(binding => binding.keys) :
      (element.dataset.shortcutKeys ?? '').split(' ').filter(Boolean)
    const label = element.getAttribute('aria-label') || target?.label || element.textContent?.trim() || ''
    const text = `${label}${keys.length ? ` (${keys.map(formatShortcut).join(', ')})` : ''}`
    element.title = ''
    element.dataset.tooltip = text
    element.setAttribute('aria-description', text)
    if (keys.length) element.setAttribute('aria-keyshortcuts', keys.map(ariaShortcut).join(' '))
    else element.removeAttribute('aria-keyshortcuts')
  }
  function refresh() { root.querySelectorAll<HTMLElement>(selector).forEach(describe) }
  function visit(event: Event) {
    const element = (event.target as HTMLElement | null)?.closest?.<HTMLElement>(selector)
    if (element) describe(element)
  }
  root.addEventListener('pointerover', visit, options)
  root.addEventListener('focusin', visit, options)
  const unsubscribe = subscribeSettings(refresh)
  refresh()
  return { dispose() { unsubscribe(); events.abort() } }
}
