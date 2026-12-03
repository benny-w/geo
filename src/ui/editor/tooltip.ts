/*
 * Binds accessible error tooltips to editor row markers.
 * bindErrorTooltip() installs hover/focus handlers; showTooltip() displays and clamps
 * the message to the window; hideTooltip() dismisses it. Returned hide() delegates
 * to dismissal; dispose() hides the tooltip and removes listeners.
 */
import { placePopup } from '../popup'

export function bindErrorTooltip(gutter: HTMLElement, tooltip: HTMLElement) {
  const doc = gutter.ownerDocument
  const events = new AbortController()
  const options = { signal: events.signal }

  function hideTooltip() { tooltip.hidden = true }

  function showTooltip(event: Event) {
    const target = event.target as HTMLElement
    const marker = target.closest<HTMLElement>('[data-error]')
    if (!marker) return
    tooltip.textContent = `${marker.dataset.errorKind === 'syntax' ? 'Syntax' : 'Value'} error: ${marker.dataset.error!}`
    tooltip.hidden = false
    const rect = marker.getBoundingClientRect()
    placePopup(tooltip, rect.right + 8, rect.top)
  }

  gutter.addEventListener('pointerover', showTooltip, options)
  gutter.addEventListener('focusin', showTooltip, options)
  gutter.addEventListener('pointerout', hideTooltip, options)
  gutter.addEventListener('focusout', hideTooltip, options)
  window.addEventListener('resize', hideTooltip, options)
  doc.addEventListener('keydown', event => {
    if (event.key === 'Escape') hideTooltip()
  }, options)

  return { hide: hideTooltip, dispose: () => { hideTooltip(); events.abort() } }
}
