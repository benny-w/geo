/* Shared hover/focus explanations, including help controls inside modal dialogs. */
import { placePopup } from './popup'

export function createHelpButton(doc: Document, label: string, description: string) {
  const button = doc.createElement('button')
  button.type = 'button'; button.className = 'settings-help'; button.textContent = '?'
  button.dataset.tooltip = description
  button.setAttribute('aria-label', `Help for ${label}`)
  button.setAttribute('aria-description', description)
  return button
}

export function bindTooltips(root: HTMLElement) {
  const doc = root.ownerDocument
  const tooltip = doc.querySelector<HTMLElement>('#ui-tooltip')!
  const events = new AbortController()
  const options = { signal: events.signal }
  let owner: HTMLElement | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  function hide() {
    clearTimeout(timer)
    owner?.removeAttribute('aria-describedby')
    owner = undefined
    tooltip.hidden = true
  }
  function show(target: EventTarget | null) {
    const element = (target as HTMLElement | null)?.closest?.<HTMLElement>('[data-tooltip]')
    if (!element?.dataset.tooltip) { hide(); return }
    if (owner === element) return
    hide()
    owner = element
    timer = setTimeout(() => {
      // A modal dialog owns its top-layer children; keep its tooltip there too.
      const parent = element.closest('dialog[open]') ?? root
      parent.append(tooltip)
      tooltip.textContent = element.dataset.tooltip ?? ''
      tooltip.hidden = false
      element.setAttribute('aria-describedby', tooltip.id)
      const rect = element.getBoundingClientRect(), screen = doc.documentElement
      placePopup(tooltip, rect.left, rect.bottom + tooltip.offsetHeight + 10 > screen.clientHeight ?
        rect.top - tooltip.offsetHeight - 6 : rect.bottom + 6)
    }, 300)
  }
  root.addEventListener('pointerover', event => show(event.target), options)
  root.addEventListener('focusin', event => show(event.target), options)
  root.addEventListener('pointerout', event => { if (owner && !owner.contains(event.relatedTarget as Node)) hide() }, options)
  root.addEventListener('focusout', hide, options)
  root.addEventListener('pointerdown', hide, options)
  doc.addEventListener('keydown', event => { if (event.key === 'Escape') hide() }, options)
  doc.addEventListener('scroll', hide, { ...options, capture: true })
  window.addEventListener('resize', hide, options)
  return { dispose() { events.abort(); hide() } }
}
