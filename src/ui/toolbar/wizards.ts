/* Dropdown navigation and a visible return-focus anchor for wizard controls. */
import { placePopup } from '../popup'

export function wizardAnchor(toggle: HTMLElement): HTMLElement {
  return toggle.closest?.('.wizard-menu')?.querySelector<HTMLElement>('.wizard-menu-toggle') ?? toggle
}

export function createWizardMenu(toolbar: HTMLElement, beforeOpen: () => void) {
  const root = toolbar.querySelector<HTMLElement>('.wizard-menu')
  if (!root) return undefined
  const toggle = root.querySelector<HTMLButtonElement>('.wizard-menu-toggle')!
  const menu = root.querySelector<HTMLElement>('.wizard-menu-popup')!
  const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('button'))
  const doc = toolbar.ownerDocument
  const events = new AbortController(), options = { signal: events.signal }

  function close() { menu.hidden = true; toggle.setAttribute('aria-expanded', 'false') }
  function open(index = 0) {
    beforeOpen()
    menu.hidden = false; toggle.setAttribute('aria-expanded', 'true')
    const rect = toggle.getBoundingClientRect()
    placePopup(menu, rect.left, rect.bottom + 4, 4)
    items[index]?.focus()
  }
  toggle.addEventListener('click', () => menu.hidden ? open() : close(), options)
  toggle.addEventListener('keydown', event => {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return
    event.preventDefault(); open(event.key === 'ArrowUp' ? items.length - 1 : 0)
  }, options)
  items.forEach((item, index) => {
    // Close before the wizard's own click handler opens and focuses its contents.
    item.addEventListener('click', () => { close(); toggle.focus() }, { ...options, capture: true })
    item.addEventListener('keydown', event => {
      let next: number
      if (event.key === 'ArrowDown') next = (index + 1) % items.length
      else if (event.key === 'ArrowUp') next = (index + items.length - 1) % items.length
      else if (event.key === 'Home') next = 0
      else if (event.key === 'End') next = items.length - 1
      else return
      event.preventDefault(); items[next]?.focus()
    }, options)
  })
  doc.addEventListener('keydown', event => {
    if (menu.hidden || event.key !== 'Escape') return
    event.preventDefault(); close(); toggle.focus()
  }, options)
  for (const type of ['pointerdown', 'focusin']) doc.addEventListener(type, event => {
    if (!root.contains(event.target as Node)) close()
  }, options)
  toolbar.addEventListener('scroll', close, options)
  window.addEventListener('resize', close, options)
  close()
  return { close, dispose() { events.abort(); close() } }
}
