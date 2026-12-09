/* Owns pointer and keyboard resizing of the editor's right edge. */
import { keyboardDelta } from '../../canvas/keyboard'

export function bindEditorResize(panel: HTMLElement) {
  const handle = panel.querySelector<HTMLElement>('.editor-resize')!
  const events = new AbortController()
  const options = { signal: events.signal }
  let drag: { id: number; x: number; width: number } | undefined

  function container() {
    let element = panel.parentElement
    // A display: contents wrapper has no box; measure the surrounding workspace.
    while (element && element.getBoundingClientRect().width === 0) element = element.parentElement
    return element
  }

  function limits() {
    const workspace = container()
    const available = workspace?.getBoundingClientRect().width ?? panel.ownerDocument.documentElement.clientWidth
    const sidebars = Array.from(workspace?.children ?? []).filter(child => child.tagName === 'ASIDE' && !child.contains(panel))
    const reserved = sidebars.reduce((width, sidebar) => width + sidebar.getBoundingClientRect().width, 0)
    const max = Math.max(0, available - reserved - 160)
    return { min: Math.min(240, max), max }
  }

  function sync() {
    const { min, max } = limits()
    panel.style.setProperty('--editor-max-width', `${max}px`)
    handle.setAttribute('aria-valuemin', String(Math.round(min)))
    handle.setAttribute('aria-valuemax', String(Math.round(max)))
    handle.setAttribute('aria-valuenow', String(Math.round(panel.getBoundingClientRect().width)))
  }

  function setWidth(width: number) {
    const { min, max } = limits()
    const next = Math.max(min, Math.min(max, width))
    panel.style.setProperty('--editor-width', `${next}px`)
    sync()
  }

  function finish(cancelled = false) {
    if (!drag) return
    const previous = drag
    drag = undefined
    if (cancelled) setWidth(previous.width)
    if (handle.hasPointerCapture(previous.id)) handle.releasePointerCapture(previous.id)
  }

  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag || panel.classList.contains('is-collapsed')) return
    event.preventDefault()
    drag = { id: event.pointerId, x: event.clientX, width: panel.getBoundingClientRect().width }
    handle.setPointerCapture(event.pointerId)
    handle.focus({ preventScroll: true })
  }, options)
  handle.addEventListener('pointermove', event => {
    if (drag?.id === event.pointerId) setWidth(drag.width + event.clientX - drag.x)
  }, options)
  handle.addEventListener('pointerup', event => {
    if (drag?.id === event.pointerId) finish()
  }, options)
  for (const type of ['pointercancel', 'lostpointercapture']) handle.addEventListener(type, event => {
    if (drag?.id === (event as PointerEvent).pointerId) finish(true)
  }, options)
  handle.addEventListener('keydown', event => {
    if (event.key === 'Escape' && drag) { event.preventDefault(); finish(true); return }
    if (drag || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const { min, max } = limits()
    const width = panel.getBoundingClientRect().width
    setWidth(event.key === 'Home' ? min : event.key === 'End' ? max : width + keyboardDelta(event.key, event.shiftKey)!.x)
  }, options)
  window.addEventListener('resize', sync, options)
  const workspace = container(), observer = workspace ? new ResizeObserver(sync) : undefined
  if (workspace) {
    observer!.observe(workspace)
    for (const child of workspace.children) observer!.observe(child)
  }
  sync()
  return { cancel: () => finish(true), dispose() { finish(true); observer?.disconnect(); events.abort() } }
}
