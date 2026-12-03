/* Short clicks toggle visibility; a stationary long press opens attributes. */
export function bindAttributePress(button: HTMLButtonElement, signal: AbortSignal, toggle: () => void, open: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let pointer: { id: number; x: number; y: number } | undefined
  let suppressClick = false
  const options = { signal }

  function stop() {
    clearTimeout(timer)
    timer = undefined
    const id = pointer?.id
    pointer = undefined
    if (id !== undefined && button.hasPointerCapture(id)) button.releasePointerCapture(id)
  }

  button.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointer) return
    suppressClick = false
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
    button.setPointerCapture(event.pointerId)
    timer = setTimeout(() => {
      timer = undefined
      suppressClick = true
      open()
    }, 500)
  }, options)
  button.addEventListener('pointermove', event => {
    if (pointer?.id !== event.pointerId) return
    if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 8) {
      suppressClick = true
      clearTimeout(timer)
      timer = undefined
    }
  }, options)
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    button.addEventListener(type, event => {
      if (pointer?.id !== event.pointerId) return
      if (type !== 'pointerup') suppressClick = true
      stop()
    }, options)
  }
  button.addEventListener('click', event => {
    if (suppressClick && event.detail !== 0) { event.preventDefault(); suppressClick = false }
    else toggle()
  }, options)
  button.addEventListener('contextmenu', event => {
    event.preventDefault()
    clearTimeout(timer)
    suppressClick = true
    open()
  }, options)
  button.addEventListener('keydown', event => {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault()
      open()
    }
  }, options)
  signal.addEventListener('abort', stop, { once: true })
}
