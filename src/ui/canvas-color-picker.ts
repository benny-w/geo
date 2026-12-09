/* Samples the displayed canvas without starting a geometry or image gesture. */
export function createCanvasColorPicker(canvas: HTMLCanvasElement, button: HTMLButtonElement,
  status: HTMLElement, onChange: (color: string) => void) {
  const doc = canvas.ownerDocument
  let picking: AbortController | undefined

  function close() {
    if (picking) {
      picking.abort()
      picking = undefined
      canvas.classList.remove('picking-color')
    }
    button.setAttribute('aria-pressed', 'false')
    status.textContent = ''
    status.hidden = true
  }

  function consume(event: Event) {
    event.preventDefault()
    event.stopImmediatePropagation()
  }

  function open() {
    if (picking) { close(); return }
    picking = new AbortController()
    const options = { signal: picking.signal, capture: true }
    canvas.classList.add('picking-color')
    button.setAttribute('aria-pressed', 'true')
    status.textContent = 'Click the canvas to pick a color. Esc cancels.'
    status.hidden = false
    // Keep focus in the chooser, so its target and undo grouping stay intact.
    button.focus({ preventScroll: true })
    doc.addEventListener('pointerdown', event => {
      if (event.target === canvas) consume(event)
      else if (!button.contains(event.target as Node)) close()
    }, options)
    for (const type of ['pointermove', 'pointerup', 'pointercancel', 'contextmenu']) {
      doc.addEventListener(type, event => { if (event.target === canvas) consume(event) }, options)
    }
    doc.addEventListener('wheel', event => { if (event.target === canvas) consume(event) }, { ...options, passive: false })
    doc.addEventListener('keydown', event => {
      if (event.key === 'Tab') { close(); return }
      consume(event)
      if (event.key === 'Escape') close()
    }, options)
    doc.addEventListener('click', event => {
      if (event.target !== canvas) return
      consume(event)
      const rect = canvas.getBoundingClientRect()
      const x = Math.floor((event.clientX - rect.left) * canvas.width / rect.width)
      const y = Math.floor((event.clientY - rect.top) * canvas.height / rect.height)
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return
      let color: string
      try {
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Canvas unavailable')
        const pixel = context.getImageData(x, y, 1, 1).data
        const alpha = pixel[3]! / 255
        // The transparent bitmap is displayed on the app's white canvas surface.
        color = '#' + Array.from(pixel.slice(0, 3), channel =>
          Math.round(channel * alpha + 255 * (1 - alpha)).toString(16).padStart(2, '0')).join('')
      } catch {
        close()
        status.textContent = 'Cannot read this canvas color.'
        status.hidden = false
        return
      }
      close()
      onChange(color)
    }, options)
    window.addEventListener('blur', close, options)
  }

  return { open, close }
}
