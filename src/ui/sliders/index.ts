/* Presents numeric sliders, manages gestures, and supplies selector label anchors. */
import type { DisplayedSlider } from '../../language/types'
import type { ScreenLabel } from '../../canvas/rendering/labels'
import { defaultAttributes, selectionColor, type ObjectAttributes } from '../../presentation/attributes'
import { formatNumber } from '../../utils/format-number'
import { clampPosition, placeSlider, sliderSize, type Position } from './layout'

export interface SliderControl extends DisplayedSlider { id: number; attributes?: ObjectAttributes }
interface SliderCallbacks {
  isBlocked?(): boolean
  select?(row: number, toggle: boolean): void
  contextMenu?(row: number, position: Position): void
  start(row: number): void
  move(value: number): void
  finish(cancelled: boolean): void
  change?(): void
}
interface Widget {
  element: HTMLElement
  thumb: HTMLElement
  slider: SliderControl
  position: Position
  events: AbortController
}

function selectorPosition(slider: DisplayedSlider): Position {
  return {
    x: sliderSize.inset + sliderSize.track * (slider.value - slider.min) / (slider.max - slider.min),
    y: sliderSize.thumbY,
  }
}

function sliderLabel(slider: SliderControl, value: string): string {
  const caption = slider.attributes?.label ?? slider.name
  return caption ? `${caption}=${value}` : value
}

export function createSliders(layer: HTMLElement, canvas: HTMLCanvasElement, callbacks: SliderCallbacks, initialPositions: ReadonlyMap<number, Position> = new Map()) {
  const widgets = new Map<number, Widget>()
  const positions = new Map(initialPositions)
  let suspended = false
  let gesture: { widget: Widget; id: number; start: Position; pointer: Position; offset: number; value: boolean; started: boolean } | undefined
  const size = () => canvas.getBoundingClientRect()

  function positionWidget(widget: Widget) {
    if (!suspended) widget.position = clampPosition(widget.position, size())
    positions.set(widget.slider.id, widget.position)
    widget.element.style.left = `${widget.position.x}px`
    widget.element.style.top = `${widget.position.y}px`
    callbacks.change?.()
  }

  function finish(cancelled: boolean) {
    if (!gesture) return
    const finished = gesture
    gesture = undefined
    if (cancelled && !finished.value) {
      finished.widget.position = finished.start
      positionWidget(finished.widget)
    }
    if (finished.widget.element.hasPointerCapture(finished.id)) finished.widget.element.releasePointerCapture(finished.id)
    if (finished.value && finished.started) callbacks.finish(cancelled)
  }

  function startDrag(widget: Widget, event: PointerEvent) {
    if (event.defaultPrevented || event.button !== 0 || gesture || suspended || callbacks.isBlocked?.()) return
    event.preventDefault()
    const additive = !!(event.shiftKey || event.ctrlKey || event.metaKey)
    callbacks.select?.(widget.slider.row, additive)
    if (event.target === widget.thumb) widget.thumb.focus({ preventScroll: true })
    else canvas.focus({ preventScroll: true })
    if (additive) return
    const bounds = canvas.getBoundingClientRect()
    const dotX = widget.position.x + selectorPosition(widget.slider).x
    gesture = {
      widget, id: event.pointerId, start: { ...widget.position },
      pointer: { x: event.clientX, y: event.clientY }, offset: event.clientX - bounds.left - dotX,
      value: event.target === widget.thumb, started: false,
    }
    widget.element.setPointerCapture(event.pointerId)
  }

  function moveDrag(widget: Widget, event: PointerEvent) {
    if (!gesture || gesture.widget !== widget || gesture.id !== event.pointerId) return
    if (!gesture.started && Math.hypot(event.clientX - gesture.pointer.x, event.clientY - gesture.pointer.y) <= 4) return
    const starting = !gesture.started
    gesture.started = true
    if (gesture.value) {
      if (starting) callbacks.start(widget.slider.row)
      const bounds = canvas.getBoundingClientRect()
      const fraction = (event.clientX - bounds.left - widget.position.x - sliderSize.inset - gesture.offset) / sliderSize.track
      callbacks.move(widget.slider.min + Math.max(0, Math.min(1, fraction)) * (widget.slider.max - widget.slider.min))
    } else {
      widget.position = {
        x: gesture.start.x + event.clientX - gesture.pointer.x,
        y: gesture.start.y + event.clientY - gesture.pointer.y,
      }
      positionWidget(widget)
    }
  }

  function adjustValue(widget: Widget, event: KeyboardEvent) {
    if (event.defaultPrevented || event.isComposing || suspended || callbacks.isBlocked?.() ||
      event.ctrlKey || event.metaKey || event.altKey) return
    const { min, max, value, increment } = widget.slider
    const index = Number(((value - min) / increment).toPrecision(15))
    let target: number
    switch (event.key) {
      case 'ArrowLeft': case 'ArrowDown': target = min + (Math.ceil(index) - 1) * increment; break
      case 'ArrowRight': case 'ArrowUp': target = min + (Math.floor(index) + 1) * increment; break
      case 'Home': target = min; break
      case 'End': target = max; break
      default: return
    }
    event.preventDefault()
    finish(true)
    callbacks.select?.(widget.slider.row, false)
    widget.thumb.focus({ preventScroll: true })
    callbacks.start(widget.slider.row)
    callbacks.move(target)
    callbacks.finish(false)
  }

  function createWidget(slider: SliderControl): Widget {
    const doc = layer.ownerDocument
    const element = doc.createElement('div')
    element.className = 'canvas-slider'
    const track = doc.createElement('div')
    track.className = 'canvas-slider-track'
    const thumb = doc.createElement('div')
    thumb.className = 'canvas-slider-thumb'
    thumb.setAttribute('role', 'slider')
    thumb.setAttribute('tabindex', '0')
    thumb.setAttribute('aria-orientation', 'horizontal')
    thumb.style.top = `${sliderSize.thumbY}px`
    element.append(track, thumb)
    const events = new AbortController()
    const options = { signal: events.signal }
    const widget: Widget = {
      element, thumb, slider, events,
      position: positions.get(slider.id) ?? placeSlider(size(), [...widgets.values()].map(widget => widget.position)),
    }
    element.addEventListener('pointerdown', event => startDrag(widget, event), options)
    element.addEventListener('pointermove', event => moveDrag(widget, event), options)
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      element.addEventListener(type, event => {
        if (gesture?.widget === widget && gesture.id === event.pointerId) finish(type !== 'pointerup')
      }, options)
    }
    element.addEventListener('wheel', event => event.preventDefault(), { ...options, passive: false })
    element.addEventListener('contextmenu', event => {
      event.preventDefault()
      if (suspended || callbacks.isBlocked?.()) return
      finish(true)
      const bounds = canvas.getBoundingClientRect()
      callbacks.contextMenu?.(widget.slider.row, { x: event.clientX - bounds.left, y: event.clientY - bounds.top })
    }, options)
    thumb.addEventListener('keydown', event => adjustValue(widget, event), options)
    layer.append(element)
    return widget
  }

  function render(sliders: readonly SliderControl[]) {
    const active = new Set(sliders.map(slider => slider.id))
    for (const [id, widget] of widgets) {
      if (active.has(id)) continue
      if (gesture?.widget === widget) finish(true)
      if (widget.element.contains(layer.ownerDocument.activeElement)) canvas.focus({ preventScroll: true })
      widget.events.abort()
      widget.element.remove()
      widgets.delete(id)
    }
    for (const slider of sliders) {
      let widget = widgets.get(slider.id)
      if (!widget) {
        widget = createWidget(slider)
        widgets.set(slider.id, widget)
      }
      widget.slider = slider
      const attributes = slider.attributes ?? { ...defaultAttributes, size: 14 }
      widget.element.hidden = attributes.hidden
      if (attributes.hidden && widget.element.contains(layer.ownerDocument.activeElement)) canvas.focus({ preventScroll: true })
      widget.element.style.setProperty('--slider-color', attributes.color)
      widget.element.style.setProperty('--slider-selection', selectionColor(attributes.color))
      widget.element.style.setProperty('--slider-thickness', `${attributes.thickness}px`)
      widget.thumb.style.width = `${attributes.size}px`
      widget.thumb.style.height = `${attributes.size}px`
      widget.thumb.dataset.tooltip = sliderLabel(slider, String(slider.value))
      widget.thumb.style.left = `${selectorPosition(slider).x}px`
      widget.thumb.setAttribute('aria-label', attributes.label || slider.name || `Slider on line ${slider.row}`)
      widget.thumb.setAttribute('aria-valuemin', String(slider.min))
      widget.thumb.setAttribute('aria-valuemax', String(slider.max))
      widget.thumb.setAttribute('aria-valuenow', String(slider.value))
      positionWidget(widget)
    }
    callbacks.change?.()
  }

  const observer = new ResizeObserver(() => {
    if (suspended) return
    // A resize ends an active gesture before clamping to the new canvas bounds.
    finish(true)
    for (const widget of widgets.values()) positionWidget(widget)
  })
  observer.observe(canvas)

  return {
    setSuspended(value: boolean) {
      finish(true)
      if (value && layer.contains(layer.ownerDocument.activeElement)) canvas.focus({ preventScroll: true })
      suspended = value; layer.hidden = value
    },
    render,
    selectRows(rows: ReadonlySet<number>) {
      for (const widget of widgets.values()) widget.element.classList.toggle('is-selected', rows.has(widget.slider.row))
    },
    contains(target: Node | null) {
      return !suspended && [...widgets.values()].some(widget => !widget.element.hidden && widget.element.contains(target))
    },
    getPositions: (): ReadonlyMap<number, Position> => new Map(positions),
    getLabels(): ScreenLabel[] {
      return [...widgets.values()].filter(widget => !widget.element.hidden &&
        (widget.slider.attributes ?? defaultAttributes).labelVisible).map(widget => {
        const { value } = widget.slider
        const selector = selectorPosition(widget.slider)
        const attributes = widget.slider.attributes ?? defaultAttributes
        return { text: sliderLabel(widget.slider, formatNumber(value, 15)), color: attributes.color,
          row: widget.slider.row, offset: Math.max(8, attributes.size / 2 + 1), anchor: {
          x: widget.position.x + selector.x, y: widget.position.y + selector.y,
        } }
      })
    },
    cancelDrag: () => finish(true),
    get isDragging() { return gesture !== undefined },
    dispose() {
      finish(true)
      observer.disconnect()
      for (const widget of widgets.values()) {
        widget.events.abort()
        widget.element.remove()
      }
      widgets.clear()
      positions.clear()
    },
  }
}
