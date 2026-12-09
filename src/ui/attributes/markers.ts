/* Edits equality marks shared by segments and angles. */
import type { ObjectAttributes } from '../../presentation/attributes'
import type { AttributeDimensions } from '../../presentation/objects'
import { numericInputValue } from '../numeric-input'

export function createMarkerControls(root: HTMLElement, onChange: (patch: Partial<ObjectAttributes>) => void) {
  const style = root.querySelector<HTMLSelectElement>('.attributes-marker-style')!
  const arcs = root.querySelector<HTMLOptionElement>('.attributes-marker-arcs')!
  const count = root.querySelector<HTMLInputElement>('.attributes-marker-count')!
  const size = root.querySelector<HTMLInputElement>('.attributes-marker-size')!
  const lifetime = new AbortController()
  const options = { signal: lifetime.signal }
  let object: AttributeDimensions
  let attributes: ObjectAttributes
  let draft: HTMLInputElement | undefined

  function sync(dimensions: AttributeDimensions, value: ObjectAttributes) {
    object = dimensions
    attributes = value
    root.hidden = !object.marker
    style.disabled = value.hidden || !object.marker
    style.value = value.markerStyle === 'arcs' && !object.angle ? 'none' : value.markerStyle ?? 'none'
    arcs.hidden = arcs.disabled = !object.angle
    root.querySelector<HTMLElement>('.attributes-marker-count-row')!.hidden = style.value === 'none'
    root.querySelector<HTMLElement>('.attributes-marker-size-row')!.hidden = style.value === 'none'
    count.disabled = size.disabled = style.disabled || style.value === 'none'
    if (draft !== count) { count.value = String(value.markerCount ?? 1); count.setAttribute('aria-invalid', 'false') }
    if (draft !== size) { size.value = String(value.markerSize ?? 10); size.setAttribute('aria-invalid', 'false') }
  }

  style.addEventListener('change', () => {
    if (style.disabled) return
    if (['none', 'ticks', 'slashes', 'crosses', ...(object.angle ? ['arcs'] : [])].includes(style.value)) {
      onChange({ markerStyle: style.value as ObjectAttributes['markerStyle'] })
    } else sync(object, attributes)
  }, options)
  for (const [input, property, min, max] of [[count, 'markerCount', 1, 4], [size, 'markerSize', 4, 24]] as const) {
    function update(commit: boolean) {
      if (input.disabled) return
      const value = numericInputValue(input, min, max, property === 'markerCount')
      if (value !== undefined) onChange({ [property]: value })
      else if (commit) sync(object, attributes)
    }
    input.addEventListener('input', () => {
      draft = input
      try { update(false) } finally { draft = undefined }
    }, options)
    input.addEventListener('change', () => update(true), options)
    input.addEventListener('blur', () => sync(object, attributes), options)
  }

  return { sync, dispose() { lifetime.abort() } }
}
