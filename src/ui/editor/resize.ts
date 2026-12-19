/* Resize the editor along the edge facing the canvas. */
import { keyboardDelta } from '../../canvas/keyboard'

export function bindEditorResize(panel: HTMLElement) {
  const edge = panel.querySelector<HTMLElement>('.editor-resize')!
  const bottom = panel.querySelector<HTMLElement>('.editor-resize-height')
  const handles = bottom ? [edge, bottom] : [edge]
  const events = new AbortController()
  const options = { signal: events.signal }
  const left = panel.querySelector<HTMLElement>('.editor-resize-left')
  const top = panel.querySelector<HTMLElement>('.editor-resize-top')
  const corner = panel.querySelector<HTMLElement>('.editor-resize-corner')
  const pointerHandles = [...handles, ...[left, top, corner].filter((node): node is HTMLElement => !!node)]
  let drag: { handle: HTMLElement; id: number; x: number; y: number; width: number; height: number; left: number; top: number } | undefined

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

  function resize(dx: number, dy: number, save = false) {
    if (!drag) return
    const { handle, width, height } = drag
    if (handle === left || handle === top) {
      const horizontal = handle === left
      const origin = horizontal ? drag.left : drag.top
      const length = horizontal ? width : height
      const min = Math.min(length, horizontal ? 240 : 96)
      const shift = Math.max(-origin, Math.min(length - min, horizontal ? dx : dy))
      panel.style.setProperty(horizontal ? '--editor-width' : '--floating-editor-height', `${length - shift}px`)
      panel.dispatchEvent(new CustomEvent('panelresizeorigin', { detail: {
        x: drag.left + (horizontal ? shift : 0), y: drag.top + (horizontal ? 0 : shift), save,
      } }))
      sync()
    } else if (handle === corner && bottom) {
      setSize(edge, width + dx)
      setSize(bottom, height + dy)
    } else {
      setSize(handle, verticalSize(handle) ? height + direction() * dy : width + direction() * dx)
    }
  }

  function finish(cancelled = false) {
    if (!drag) return
    const { handle, id } = drag
    if (cancelled) resize(0, 0)
    drag = undefined
    if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id)
  }

  for (const handle of pointerHandles) {
    handle.addEventListener('pointerdown', event => {
      if (event.button !== 0 || drag || panel.classList.contains('is-collapsed')) return
      event.preventDefault()
      const { width, height } = panel.getBoundingClientRect()
      drag = { handle, id: event.pointerId, x: event.clientX, y: event.clientY, width, height,
        left: panel.offsetLeft, top: panel.offsetTop }
      handle.setPointerCapture(event.pointerId)
      if (handles.includes(handle)) handle.focus({ preventScroll: true })
    }, options)
    handle.addEventListener('pointermove', event => {
      if (drag?.id === event.pointerId) resize(event.clientX - drag.x, event.clientY - drag.y)
    }, options)
    handle.addEventListener('pointerup', event => {
      if (drag?.id === event.pointerId) {
        resize(event.clientX - drag.x, event.clientY - drag.y, true)
        finish()
      }
    }, options)
    for (const type of ['pointercancel', 'lostpointercapture']) handle.addEventListener(type, event => {
      if (drag?.id === (event as PointerEvent).pointerId) finish(true)
    }, options)
    handle.addEventListener('keydown', event => {
      if (drag || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
      const delta = keyboardDelta(event.key, event.shiftKey)
      const step = verticalSize(handle) ? delta?.y : delta?.x
      if (!step && event.key !== 'Home' && event.key !== 'End') return
      event.preventDefault()
      const { min, max } = limits(handle)
      setSize(handle, event.key === 'Home' ? min : event.key === 'End' ? max : size(handle) + direction() * step!)
    }, options)
  }
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && drag) {
      event.preventDefault()
      finish(true)
    }
  }, { ...options, capture: true })
  window.addEventListener('resize', sync, options)
  const workspace = container(), observer = workspace ? new ResizeObserver(sync) : undefined
  if (workspace) {
    observer!.observe(workspace)
    for (const child of workspace.children) observer!.observe(child)
  }
  sync()
  return { cancel: () => finish(true), dispose() { finish(true); observer?.disconnect(); events.abort() } }
}
