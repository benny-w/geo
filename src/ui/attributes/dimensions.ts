/* Binds the shared dimension controls and their per-type copies. */
import type { ObjectAttributes } from '../../presentation/attributes'
import { curveWidthRange } from '../../presentation/appearance-defaults'
import { formatNumber } from '../../utils/format-number'
import type { RecentColors } from '../../presentation/recent-colors'
import type { AttributeDimensions } from '../../presentation/objects'
import { createColorControls } from './colors'
import { createMarkerControls } from './markers'
import { numericInputValue } from '../numeric-input'

export type { AttributeDimensions } from '../../presentation/objects'

export function createDimensions(root: HTMLElement, onChange: (patch: Partial<ObjectAttributes>) => void, recent: RecentColors, canvas?: HTMLCanvasElement) {
  const lifetime = new AbortController()
  const options = { signal: lifetime.signal }
  const inputs = {
    thickness: root.querySelector<HTMLInputElement>('.attributes-thickness')!,
    size: root.querySelector<HTMLInputElement>('.attributes-size')!,
    opacity: root.querySelector<HTMLInputElement>('.attributes-opacity')!,
  }
  const pointStyle = root.querySelector<HTMLSelectElement>('.attributes-point-style')
  const precision = root.querySelector<HTMLInputElement>('.attributes-precision')!
  const angle = root.querySelector<HTMLSelectElement>('.attributes-angle-display')!
  const lineStyle = root.querySelector<HTMLSelectElement>('.attributes-line-style')!
  const fillStyle = root.querySelector<HTMLSelectElement>('.attributes-fill-style')!
  const fillSettings = root.querySelector<HTMLFieldSetElement>('.attributes-fill-settings')!
  const fillColors = createColorControls(root.querySelector<HTMLElement>('.attributes-fill-color-controls')!,
    recent, fillColor => onChange({ fillColor }), true, undefined, canvas)
  const markers = createMarkerControls(root.querySelector<HTMLElement>('.attributes-marker-controls')!, onChange)
  let object: AttributeDimensions
  let attributes: ObjectAttributes
  let draftInput: HTMLInputElement | undefined

  function sync(dimensions: AttributeDimensions, value: ObjectAttributes) {
    object = dimensions
    attributes = value
    root.hidden = !object.thickness && !object.size && !object.opacity && !object.angle && !object.stroke && !object.point && !object.marker && !object.precision
    markers.sync(dimensions, value)
    root.querySelector<HTMLElement>('.attributes-dimensions')!.hidden = root.hidden
    for (const property of ['thickness', 'size', 'opacity'] as const) {
      root.querySelector<HTMLElement>(`.attributes-${property}-row`)!.hidden = !object[property]
      inputs[property].disabled = value.hidden || !object[property] || property === 'opacity' && value.fillColor === 'none'
      if (inputs[property] !== draftInput) {
        inputs[property].value = property === 'opacity' ? formatNumber(value.opacity * 100, 12) : String(value[property])
        inputs[property].setAttribute('aria-invalid', 'false')
      }
    }
    root.querySelector<HTMLElement>('.attributes-angle-row')!.hidden = !object.angle
    root.querySelector<HTMLElement>('.attributes-precision-row')!.hidden = !object.precision
    precision.disabled = value.hidden || !object.precision
    if (precision !== draftInput) {
      precision.value = value.decimalPlaces === undefined ? '' : String(value.decimalPlaces)
      precision.setAttribute('aria-invalid', 'false')
    }
    const pointRow = root.querySelector<HTMLElement>('.attributes-point-style-row')
    if (pointRow && pointStyle) {
      pointRow.hidden = !object.point
      pointStyle.value = value.pointStyle ?? 'dot'
      pointStyle.disabled = value.hidden || !object.point
    }
    angle.value = value.angleDisplay ?? 'smaller'
    angle.disabled = value.hidden || !object.angle
    root.querySelector<HTMLElement>('.attributes-line-style-row')!.hidden = !object.stroke
    root.querySelector<HTMLElement>('.attributes-fill-style-row')!.hidden = !object.opacity
    lineStyle.value = value.lineStyle ?? 'solid'
    root.querySelector<HTMLElement>('.attributes-fill-controls')!.hidden = !object.opacity
    fillStyle.value = value.fillStyle === 'none' ? 'solid' : value.fillStyle ?? 'solid'
    lineStyle.disabled = value.hidden || !object.stroke
    fillSettings.disabled = value.hidden || !object.opacity || value.fillColor === 'none'
    fillStyle.disabled = fillSettings.disabled
    fillColors.sync(value.fillColor ?? 'boundary', value.hidden || !object.opacity, value.color)
  }

  for (const [property, min, max] of [['thickness', curveWidthRange.min, curveWidthRange.max], ['size', 2, 40], ['opacity', 0, 100]] as const) {
    const input = inputs[property]
    function update(commit: boolean) {
      if (input.disabled) return
      const value = numericInputValue(input, min, max)
      if (value !== undefined) {
        onChange({ [property]: property === 'opacity' ? value / 100 : value })
      } else if (commit) sync(object, attributes)
    }
    input.addEventListener('change', () => update(true), options)
    input.addEventListener('input', () => {
      // Updating the preview must not replace an in-progress numeric draft.
      draftInput = input
      try { update(false) } finally { draftInput = undefined }
    }, options)
    input.addEventListener('blur', () => sync(object, attributes), options)
  }
  function updatePrecision(commit: boolean) {
    if (precision.disabled) return
    if (!precision.value.trim()) {
      precision.setAttribute('aria-invalid', 'false')
      onChange({ decimalPlaces: undefined })
    } else {
      const value = numericInputValue(precision, 0, 15, true)
      if (value !== undefined) onChange({ decimalPlaces: value })
      else if (commit) sync(object, attributes)
    }
  }
  precision.addEventListener('change', () => updatePrecision(true), options)
  precision.addEventListener('input', () => {
    draftInput = precision
    try { updatePrecision(false) } finally { draftInput = undefined }
  }, options)
  precision.addEventListener('blur', () => sync(object, attributes), options)
  pointStyle?.addEventListener('change', () => {
    if (!pointStyle.disabled && ['dot', 'ring', 'adaptive'].includes(pointStyle.value)) onChange({ pointStyle: pointStyle.value as ObjectAttributes['pointStyle'] })
  }, options)
  angle.addEventListener('change', () => {
    if (angle.disabled) return
    const mode = angle.value
    if (mode === 'smaller' || mode === 'directional') onChange({ angleDisplay: mode })
    else sync(object, attributes)
  }, options)
  for (const [input, property, values] of [[lineStyle, 'lineStyle', ['solid', 'dotted', 'dashed']],
    [fillStyle, 'fillStyle', ['solid', 'striped', 'dotted', 'crosshatched']]] as const) {
    input.addEventListener('change', () => {
      if (input.disabled) return
      if ((values as readonly string[]).includes(input.value)) onChange({ [property]: input.value })
      else sync(object, attributes)
    }, options)
  }

  return { sync, close: fillColors.close, dispose() { lifetime.abort(); fillColors.dispose(); markers.dispose() } }
}
