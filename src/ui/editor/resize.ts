/* Resize the editor along the edge facing the canvas. */
import { keyboardDelta } from '../../canvas/keyboard'

export function bindEditorResize(panel: HTMLElement) {
  const edge = panel.querySelector<HTMLElement>('.editor-resize')!
  const bottom = panel.querySelector<HTMLElement>('.editor-resize-height')
  const handles = bottom ? [edge, bottom] : [edge]
  const events = new AbortController()
  const options = { signal: events.signal }
  let drag: { handle: HTMLElement; id: number; start: number; size: number } | undefined

  function verticalSize(handle: HTMLElement) {
    return handle === bottom || panel.dataset.dock === 'top' || panel.dataset.dock === 'bottom'
  }

  function direction() {
    return panel.dataset.dock === 'right' || panel.dataset.dock === 'bottom' ? -1 : 1
  }

  function container() {
    let element = panel.parentElement
    while (element && element.getBoundingClientRect().width === 0) element = element.parentElement
    return element
  }

  function limits(handle: HTMLElement) {
    const workspace = container()
    const screen = panel.ownerDocument.documentElement
    const bounds = workspace?.getBoundingClientRect() ?? { width: screen.clientWidth, height: screen.clientHeight }
    const sidebars = Array.from(workspace?.children ?? []).filter(child => child.tagName === 'ASIDE' && !child.contains(panel))
    const reserved = sidebars.reduce((width, sidebar) => width + sidebar.getBoundingClientRect().width, 0)
    const available = Math.max(0, bounds.width - reserved)
    const width = available - Math.min(160, available / 2)
    const height = bounds.height - Math.min(100, bounds.height / 2)
    let max = verticalSize(handle) ? height : width
    if (panel.dataset.dock === 'float') max = Math.max(0, verticalSize(handle) ? bounds.height - panel.offsetTop : bounds.width - panel.offsetLeft)
    return { width, height, min: Math.min(verticalSize(handle) ? 96 : 240, max), max }
  }

  function size(handle: HTMLElement) {
    const rect = panel.getBoundingClientRect()
    return verticalSize(handle) ? rect.height : rect.width
  }

  function coordinate(handle: HTMLElement, event: PointerEvent) {
    return verticalSize(handle) ? event.clientY : event.clientX
  }

  function sync() {
    for (const handle of handles) {
      if (handle === bottom && panel.dataset.dock !== 'float') continue
      const { min, max, width, height } = limits(handle)
      if (handle === edge) {
        panel.style.setProperty('--editor-max-width', `${width}px`)
        panel.style.setProperty('--editor-max-height', `${height}px`)
      }
      handle.setAttribute('aria-orientation', verticalSize(handle) ? 'horizontal' : 'vertical')
      handle.setAttribute('aria-valuemin', String(Math.round(min)))
      handle.setAttribute('aria-valuemax', String(Math.round(max)))
      handle.setAttribute('aria-valuenow', String(Math.round(size(handle))))
    }
  }

  function setSize(handle: HTMLElement, value: number) {
    const { min, max } = limits(handle)
    const next = Math.max(min, Math.min(max, value))
    panel.style.setProperty(handle === bottom ? '--floating-editor-height' : verticalSize(handle) ? '--editor-height' : '--editor-width', `${next}px`)
    sync()
  }

  function finish(cancelled = false) {
    if (!drag) return
    const previous = drag
    drag = undefined
    const { handle } = previous
    if (cancelled) setSize(handle, previous.size)
    if (handle.hasPointerCapture(previous.id)) handle.releasePointerCapture(previous.id)
  }

  for (const handle of handles) {
    handle.addEventListener('pointerdown', event => {
      if (event.button !== 0 || drag || panel.classList.contains('is-collapsed')) return
      event.preventDefault()
      drag = { handle, id: event.pointerId, start: coordinate(handle, event), size: size(handle) }
      handle.setPointerCapture(event.pointerId)
      handle.focus({ preventScroll: true })
    }, options)
    handle.addEventListener('pointermove', event => {
      if (drag?.id === event.pointerId) setSize(handle, drag.size + direction() * (coordinate(handle, event) - drag.start))
    }, options)
    handle.addEventListener('pointerup', event => {
      if (drag?.id === event.pointerId) finish()
    }, options)
    for (const type of ['pointercancel', 'lostpointercapture']) handle.addEventListener(type, event => {
      if (drag?.id === (event as PointerEvent).pointerId) finish(true)
    }, options)
    handle.addEventListener('keydown', event => {
      if (event.key === 'Escape' && drag) { event.preventDefault(); finish(true); return }
      if (drag || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
      const delta = keyboardDelta(event.key, event.shiftKey)
      const step = verticalSize(handle) ? delta?.y : delta?.x
      if (!step && event.key !== 'Home' && event.key !== 'End') return
      event.preventDefault()
      const { min, max } = limits(handle)
      setSize(handle, event.key === 'Home' ? min : event.key === 'End' ? max : size(handle) + direction() * step!)
    }, options)
  }
  window.addEventListener('resize', sync, options)
  const workspace = container(), observer = workspace ? new ResizeObserver(sync) : undefined
  if (workspace) {
    observer!.observe(workspace)
    for (const child of workspace.children) observer!.observe(child)
  }
  sync()
  return { cancel: () => finish(true), dispose() { finish(true); observer?.disconnect(); events.abort() } }
}
