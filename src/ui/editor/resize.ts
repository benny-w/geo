/* Owns pointer and keyboard resizing of the editor's right edge. */
export function bindEditorResize(panel: HTMLElement) {
  const handle = panel.querySelector<HTMLElement>('.editor-resize')!
  const events = new AbortController()
  const options = { signal: events.signal }
  let drag: { id: number; x: number; width: number } | undefined

  function limits() {
    const available = panel.parentElement?.getBoundingClientRect().width ?? panel.ownerDocument.documentElement.clientWidth
    const max = Math.max(0, available - 160)
    return { min: Math.min(240, max), max }
  }

  function sync() {
    const { min, max } = limits()
    handle.setAttribute('aria-valuemin', String(Math.round(min)))
    handle.setAttribute('aria-valuemax', String(Math.round(max)))
    handle.setAttribute('aria-valuenow', String(Math.round(panel.getBoundingClientRect().width)))
  }

  function setWidth(width: number) {
    const { min, max } = limits()
    const next = Math.max(min, Math.min(max, width))
    panel.style.setProperty('--editor-width', `${next}px`)
    handle.setAttribute('aria-valuenow', String(Math.round(next)))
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
    if (drag || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const { min, max } = limits()
    const width = panel.getBoundingClientRect().width
    setWidth(event.key === 'Home' ? min : event.key === 'End' ? max : width + (event.key === 'ArrowLeft' ? -16 : 16))
  }, options)
  window.addEventListener('resize', sync, options)
  sync()
  return { cancel: () => finish(true), dispose() { finish(true); events.abort() } }
}
