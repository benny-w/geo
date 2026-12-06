/*
 * Handles modifier/rectangle selection, hover, panning, object gestures, and zoom.
 * bindInteraction() installs handlers and returns cleanup plus cancel().
 * pointerPosition() converts event coordinates to canvas CSS pixels; clearHover()
 * resets hover; startDrag() captures a pointer; moveDrag() moves objects or pans;
 * finishDrag() commits/rolls back a gesture and detects clicks; zoom() preserves the
 * world point under the pointer; cancel() rolls back and releases an active gesture,
 * including a right-button selection rectangle.
 */
import { getSettings } from '../settings/model'
import { toWorld, type ScreenPoint, type ScreenRect, type View, type ViewState } from './view'

export interface ObjectDrag { move(point: ScreenPoint): void; finish(cancelled: boolean): void }
export interface ViewGesture { start(): void; finish(cancelled: boolean): void }
interface BoxSelection {
  start(): void
  change(rectangle?: ScreenRect): void
  finish(rectangle: ScreenRect, additive: boolean): void
}

export function bindInteraction(canvas: HTMLCanvasElement, view: View, invalidate: () => void, onClick?: (point: ScreenPoint, additive?: boolean) => void, onHover?: (point: ScreenPoint | null) => void, onObjectStart?: (point: ScreenPoint) => ObjectDrag | undefined, isInteractionBlocked = () => false, canDrag = () => true, onPress?: (point: ScreenPoint) => boolean, selection?: BoxSelection, viewGesture?: ViewGesture, onContextMenu?: (point: ScreenPoint) => void, canNavigate = () => true, suppressHeldZoom = () => false, onZoom?: (point: ScreenPoint, factor: number) => void) {
  const events = new AbortController()
  const options = { signal: events.signal }
  let drag: { id: number; x: number; y: number; startX: number; startY: number; screen: ScreenPoint;
    moved: boolean; navigable: boolean; box: boolean; additive: boolean; handled?: boolean; object?: ObjectDrag } | null = null

  let viewBefore: ViewState | undefined
  let viewKind: 'pan' | 'zoom' | undefined
  let zoomTimer: ReturnType<typeof setTimeout> | undefined
  let contextHandled = false

  function beginView(kind: 'pan' | 'zoom') {
    if (viewBefore) return
    viewBefore = { center: { ...view.center }, scale: view.scale, rotation: view.rotation }
    viewKind = kind
    viewGesture?.start()
  }

  function finishView(cancelled = false) {
    clearTimeout(zoomTimer)
    zoomTimer = undefined
    const before = viewBefore
    viewBefore = undefined
    viewKind = undefined
    if (!before) return
    if (cancelled) { view.center = { ...before.center }; view.scale = before.scale; invalidate() }
    const changed = view.center.x !== before.center.x || view.center.y !== before.center.y || view.scale !== before.scale
    viewGesture?.finish(cancelled || !changed)
  }

  function flushView() { if (viewKind === 'zoom') finishView() }

  function pointerPosition(event: MouseEvent): ScreenPoint {
    const rect = canvas.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  function clearHover() {
    onHover?.(null)
  }

  function startDrag(event: PointerEvent) {
    contextHandled = false
    const box = event.button === 2 && !!selection
    if ((event.button !== 0 && !box) || drag || isInteractionBlocked()) return
    flushView()
    const additive = !!(event.shiftKey || event.ctrlKey || event.metaKey)
    const navigable = canDrag() && !additive && !box
    const started = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY,
      screen: pointerPosition(event), moved: false, navigable, box, additive,
      handled: false, object: navigable ? onObjectStart?.(pointerPosition(event)) : undefined }
    drag = started
    canvas.setPointerCapture(event.pointerId)
    canvas.classList.add('dragging')
    if (box) {
      event.preventDefault()
      canvas.focus({ preventScroll: true })
      selection!.start()
      clearHover()
    } else if (navigable) clearHover()
    else onHover?.(pointerPosition(event))
    started.handled = !box && !additive && !!onPress?.(pointerPosition(event))
  }

  function rectangle(from: ScreenPoint, to: ScreenPoint): ScreenRect {
    return { left: Math.min(from.x, to.x), right: Math.max(from.x, to.x),
      top: Math.min(from.y, to.y), bottom: Math.max(from.y, to.y) }
  }

  function moveDrag(event: PointerEvent) {
    if (!drag) {
      onHover?.(pointerPosition(event))
      return
    }
    if (!drag || drag.id !== event.pointerId) return
    if (!drag.navigable && !drag.box) onHover?.(pointerPosition(event))
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) <= 4) return
    if (!drag.moved) clearHover()
    drag.moved = true
    if (drag.box) {
      selection!.change(rectangle(drag.screen, pointerPosition(event)))
      return
    }
    if (!drag.navigable || !canDrag()) return
    if (drag.object) {
      drag.object.move(pointerPosition(event))
      return
    }
    if (!canNavigate()) return
    if (viewKind === 'zoom') flushView()
    beginView('pan')
    const dx = (event.clientX - drag.x) / view.scale, dy = (event.clientY - drag.y) / view.scale
    const cos = Math.cos(view.rotation ?? 0), sin = Math.sin(view.rotation ?? 0)
    view.center.x -= cos * dx - sin * dy
    view.center.y += sin * dx + cos * dy
    drag.x = event.clientX
    drag.y = event.clientY
    invalidate()
  }

  function finishDrag(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return
    const clicked = event.type === 'pointerup' && !drag.moved &&
      Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) <= 4
    const finished = drag
    drag = null
    finished.object?.finish(event.type !== 'pointerup')
    if (viewKind === 'pan') finishView(event.type !== 'pointerup')
    canvas.classList.remove('dragging')
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
    if (finished.box) {
      contextHandled = true
      selection!.change()
      if (finished.moved && event.type === 'pointerup') selection!.finish(rectangle(finished.screen, pointerPosition(event)), finished.additive)
      else if (clicked) onContextMenu?.(pointerPosition(event))
    } else if (clicked && !finished.handled) {
      onClick?.(pointerPosition(event), finished.additive)
    }
    onHover?.(event.type === 'pointerup' ? pointerPosition(event) : null)
  }

  function zoom(event: WheelEvent) {
    event.preventDefault()
    if (!getSettings().canvas.wheelZoom || drag && suppressHeldZoom() || drag?.object || drag?.box || isInteractionBlocked() || !canNavigate()) return
    if (drag) drag.moved = true
    const rect = canvas.getBoundingClientRect()
    const pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top }
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? view.height : 1)
    const factor = Math.exp(-delta * 0.001 * getSettings().canvas.zoomSpeed)
    if (onZoom) { onZoom(pointer, factor); return }
    const before = toWorld(pointer, view)
    const scale = Math.max(0.01, Math.min(100_000, view.scale * factor))
    if (!Number.isFinite(scale) || scale === view.scale) return
    beginView(viewKind === 'pan' ? 'pan' : 'zoom')
    view.scale = scale
    const after = toWorld(pointer, view)
    view.center.x += before.x - after.x
    view.center.y += before.y - after.y
    invalidate()
    if (viewKind === 'zoom') {
      clearTimeout(zoomTimer)
      zoomTimer = setTimeout(() => finishView(), 250)
    }
  }

  canvas.addEventListener('pointerdown', startDrag, options)
  canvas.addEventListener('pointermove', moveDrag, options)
  canvas.addEventListener('pointerleave', clearHover, options)
  canvas.addEventListener('pointerup', finishDrag, options)
  canvas.addEventListener('pointercancel', finishDrag, options)
  canvas.addEventListener('lostpointercapture', finishDrag, options)
  canvas.addEventListener('wheel', zoom, { ...options, passive: false })
  if (selection || onContextMenu) canvas.addEventListener('contextmenu', event => {
    event.preventDefault()
    if (drag?.box || contextHandled) { contextHandled = false; return }
    onContextMenu?.(pointerPosition(event))
  }, options)
  canvas.addEventListener('keydown', event => {
    if (event.key === 'ContextMenu' || event.shiftKey && event.key === 'F10') {
      event.preventDefault()
      onContextMenu?.({ x: view.width / 2, y: view.height / 2 })
    }
    if (event.key === 'Escape' && drag?.box) { event.preventDefault(); cancel() }
  }, options)

  function cancel() {
    flushView()
    if (!drag) return
    const finished = drag
    drag = null
    finished?.object?.finish(true)
    if (viewKind === 'pan') finishView(true)
    if (finished.box) selection?.change()
    if (finished && canvas.hasPointerCapture(finished.id)) canvas.releasePointerCapture(finished.id)
    canvas.classList.remove('dragging')
    clearHover()
  }

  return Object.assign(() => {
    events.abort()
    cancel()
    clearHover()
  }, { cancel, flushView })
}
