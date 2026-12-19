import { keyboardDelta } from '../canvas/keyboard'
import { navigateMenu } from './menu-navigation'
import { placeAnchoredPopup } from './popup'

const edges = ['left', 'right', 'top', 'bottom'] as const
type Edge = typeof edges[number]
type Dock = Edge | 'float'
type Placement = { dock: Dock; x: number; y: number }

function loadPlacement(key: string, initial: Edge): Placement {
  try {
    const saved = JSON.parse(window.localStorage.getItem(key) ?? 'null')
    if (saved && (saved.dock === 'float' || edges.includes(saved.dock)) && Number.isFinite(saved.x) && Number.isFinite(saved.y)) return saved
  } catch { /* Storage can be unavailable. */ }
  return { dock: initial, x: 32, y: 32 }
}

function snapEdge(x: number, y: number, panel: HTMLElement, bounds: DOMRect, pointer: PointerEvent): Edge | undefined {
  const gaps = { left: x, top: y, right: bounds.width - panel.offsetWidth - x, bottom: bounds.height - panel.offsetHeight - y }
  const contacts = edges.filter(edge => gaps[edge] <= 0)
  // At a corner, either touching edge is valid. Favor the one nearest the grip.
  const distances = { left: pointer.clientX - bounds.left, top: pointer.clientY - bounds.top,
    right: bounds.right - pointer.clientX, bottom: bounds.bottom - pointer.clientY }
  return contacts.sort((a, b) => distances[a] - distances[b])[0]
}

export function bindMovablePanel(panel: HTMLElement, name: 'editor' | 'toolbar', initial: Edge) {
  const space = panel.parentElement!
  const doc = panel.ownerDocument
  const grip = panel.querySelector<HTMLButtonElement>('.panel-grip')!
  const events = new AbortController()
  const options = { signal: events.signal }
  const key = `geometryapp.panel.${name}`
  let placement = loadPlacement(key, initial)
  let drag: { id: number; startX: number; startY: number; gripX: number; gripY: number; moving: boolean } | undefined
  let menu: HTMLElement | undefined
  let preview: HTMLElement | undefined
  let suppressClick = false

  const narrow = name === 'toolbar' ? matchMedia('(max-width: 680px)') : undefined
  function setDock(dock: Dock) {
    panel.dataset.dock = dock
    if (narrow) panel.classList.toggle('compact-toolbar', narrow.matches || dock !== 'top' && dock !== 'bottom')
  }
  narrow?.addEventListener('change', () => setDock(panel.dataset.dock as Dock), options)

  function position(x: number, y: number) {
    const left = Math.max(0, Math.min(x, space.clientWidth - panel.offsetWidth))
    const top = Math.max(0, Math.min(y, space.clientHeight - panel.offsetHeight))
    panel.style.setProperty('--float-x', `${left}px`)
    panel.style.setProperty('--float-y', `${top}px`)
    return { x: left, y: top }
  }

  function render() {
    setDock(placement.dock)
    if (placement.dock === 'float') position(placement.x, placement.y)
  }

  function commit(next: Placement) {
    placement = next
    render()
    try { window.localStorage.setItem(key, JSON.stringify(next)) } catch { /* Keep the session layout. */ }
  }

  function closeMenu() {
    menu?.remove()
    menu = undefined
    grip.setAttribute('aria-expanded', 'false')
  }

  function openMenu() {
    if (menu) { closeMenu(); return }
    menu = doc.createElement('div')
    menu.className = 'panel-position-menu ui-popup ui-menu'
    menu.setAttribute('role', 'menu')
    menu.setAttribute('aria-label', grip.getAttribute('aria-label')!)
    const choices = [...edges, 'float'] as const
    const buttons = choices.map(dock => {
      const button = doc.createElement('button')
      button.type = 'button'
      button.setAttribute('role', 'menuitemradio')
      button.setAttribute('aria-checked', String(placement.dock === dock))
      button.textContent = dock === 'float' ? 'Float' : `Dock ${dock}`
      button.addEventListener('click', () => {
        if (dock === 'float' && placement.dock !== 'float') {
          setDock('float')
          const top = name === 'toolbar' ? 12 : space.clientHeight - panel.offsetHeight - 12
          commit({ dock, ...position(12, top) })
        } else commit({ ...placement, dock })
        closeMenu()
        grip.focus({ preventScroll: true })
      })
      return button
    })
    menu.append(...buttons)
    menu.addEventListener('keydown', event => {
      event.stopPropagation()
      if (event.key === 'Escape') {
        event.preventDefault()
        closeMenu()
        grip.focus({ preventScroll: true })
      } else navigateMenu(event, buttons, doc.activeElement)
    })
    doc.body.append(menu)
    grip.setAttribute('aria-expanded', 'true')
    placeAnchoredPopup(menu, grip)
    buttons[choices.indexOf(placement.dock)].focus({ preventScroll: true })
  }

  function showPreview(edge?: Edge) {
    if (!edge) {
      preview?.remove()
      preview = undefined
      return
    }
    if (preview?.dataset.dock === edge) return
    if (!preview) {
      preview = doc.createElement('div')
      preview.className = 'dock-preview'
      preview.setAttribute('aria-hidden', 'true')
      space.append(preview)
    }
    // Measure the real dock once on entry, including wrapped custom toolbars.
    // Restore the floating layout before paint so the canvas stays still until drop.
    setDock(edge)
    const rect = panel.getBoundingClientRect()
    const bounds = space.getBoundingClientRect()
    setDock('float')
    preview.dataset.dock = edge
    Object.assign(preview.style, { left: `${rect.left - bounds.left}px`, top: `${rect.top - bounds.top}px`,
      width: `${rect.width}px`, height: `${rect.height}px` })
  }

  function move(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return
    if (!drag.moving) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) return
      drag.moving = true
      closeMenu()
      setDock('float')
    }
    const bounds = space.getBoundingClientRect()
    const x = event.clientX - bounds.left - grip.offsetLeft - drag.gripX * grip.offsetWidth
    const y = event.clientY - bounds.top - grip.offsetTop - drag.gripY * grip.offsetHeight
    const point = position(x, y)
    const edge = snapEdge(x, y, panel, bounds, event)
    showPreview(edge)
    return { ...point, dock: edge ?? 'float' } satisfies Placement
  }

  function finish(next?: Placement) {
    if (!drag) return
    const { id, moving } = drag
    drag = undefined
    suppressClick = moving
    showPreview()
    if (next) commit(next)
    else render()
    if (grip.hasPointerCapture(id)) grip.releasePointerCapture(id)
  }

  panel.addEventListener('panelresizeorigin', event => {
    if (placement.dock !== 'float') return
    const { x, y, save } = (event as CustomEvent<{ x: number; y: number; save: boolean }>).detail
    placement = { dock: 'float', ...position(x, y) }
    if (save) commit(placement)
  }, options)

  grip.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return
    event.preventDefault()
    suppressClick = false
    const rect = grip.getBoundingClientRect()
    drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, moving: false,
      gripX: (event.clientX - rect.left) / rect.width, gripY: (event.clientY - rect.top) / rect.height }
    grip.setPointerCapture(event.pointerId)
    grip.focus({ preventScroll: true })
  }, options)
  grip.addEventListener('pointermove', move, options)
  grip.addEventListener('pointerup', event => {
    if (drag?.id === event.pointerId) finish(move(event))
  }, options)
  for (const type of ['pointercancel', 'lostpointercapture']) grip.addEventListener(type, event => {
    if (drag?.id === (event as PointerEvent).pointerId) finish()
  }, options)
  grip.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') event.stopPropagation()
    if (event.key === 'Escape' && drag) {
      event.preventDefault()
      finish()
      return
    }
    if (drag || placement.dock !== 'float' || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return
    const delta = keyboardDelta(event.key, event.shiftKey)
    if (!delta) return
    event.preventDefault()
    commit({ dock: 'float', ...position(panel.offsetLeft + delta.x, panel.offsetTop + delta.y) })
  }, options)
  grip.addEventListener('click', event => {
    if (!suppressClick || event.detail === 0) openMenu()
    suppressClick = false
  }, options)
  for (const type of ['pointerdown', 'focusin']) doc.addEventListener(type, event => {
    if (menu && !menu.contains(event.target as Node) && event.target !== grip) closeMenu()
  }, options)
  window.addEventListener('blur', () => { finish(); closeMenu() }, options)
  window.addEventListener('resize', closeMenu, options)
  const observer = new ResizeObserver(() => {
    if (!drag?.moving && placement.dock === 'float') position(placement.x, placement.y)
  })
  observer.observe(space)
  observer.observe(panel)
  render()
  return { dispose() { finish(); closeMenu(); observer.disconnect(); events.abort() } }
}
