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
    if (owner) {
      const descriptions = (owner.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(id => id && id !== tooltip.id)
      if (descriptions.length) owner.setAttribute('aria-describedby', descriptions.join(' '))
      else owner.removeAttribute('aria-describedby')
    }
    owner = undefined
    tooltip.hidden = true
    if (tooltip.parentElement !== root) root.append(tooltip)
  }
  function available(element: HTMLElement) {
    if (element.isConnected === false) return false
    for (let current: HTMLElement | null = element; current; current = current.parentElement) {
      if (current.hidden || current.tagName === 'DIALOG' && !(current as HTMLDialogElement).open) return false
    }
    return true
  }
  function show(target: EventTarget | null) {
    const element = (target as HTMLElement | null)?.closest?.<HTMLElement>('[data-tooltip]')
    if (!element?.dataset.tooltip) { hide(); return }
    if (owner === element) return
    hide()
    owner = element
    timer = setTimeout(() => {
      if (!available(element) || !element.dataset.tooltip) { hide(); return }
      // A modal dialog owns its top-layer children; keep its tooltip there too.
      const parent = element.closest('dialog[open]') ?? root
      parent.append(tooltip)
      tooltip.textContent = element.dataset.tooltip ?? ''
      tooltip.hidden = false
      const descriptions = new Set((element.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean))
      descriptions.add(tooltip.id)
      element.setAttribute('aria-describedby', [...descriptions].join(' '))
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
  root.addEventListener('close', hide, { ...options, capture: true })
  window.addEventListener('resize', hide, options)
  return { dispose() { events.abort(); hide() } }
}
