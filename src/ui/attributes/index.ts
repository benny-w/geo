/* Presents appearance controls and owns popup placement, dismissal, and cleanup. */
import { lineLabelPosition, type ObjectAttributes } from '../../presentation/attributes'
import { createDimensions, type AttributeDimensions } from './dimensions'
import { createColorControls } from './colors'
import { createLineControls } from './lines'
import type { AttributeChange, AttributeEntry, AttributeObject, AttributePatch } from './types'
import type { RecentColors } from '../../presentation/recent-colors'
import { observePopup, placePopup } from '../popup'

export type { AttributeChange, AttributeObject } from './types'
export type AttributeAnchor = Pick<HTMLElement, 'getBoundingClientRect' | 'setAttribute' | 'contains' | 'focus'>

export function createAttributes(popup: HTMLElement, onChange: (changes: readonly AttributeChange[]) => void, recent: RecentColors, canvas?: HTMLCanvasElement) {
  const doc = popup.ownerDocument
  const title = popup.querySelector<HTMLElement>('.attributes-title')!
  const visible = popup.querySelector<HTMLInputElement>('.attributes-visible')!
  const locked = popup.querySelector<HTMLInputElement>('.attributes-locked')!
  const lockRow = popup.querySelector<HTMLElement>('.attributes-lock-row')!
  const controls = popup.querySelector<HTMLFieldSetElement>('.attributes-controls')!
  const typeControls = popup.querySelector<HTMLElement>('.attributes-type-controls')!
  const groups = popup.querySelector<HTMLElement>('.attributes-groups')!
  const labelRow = popup.querySelector<HTMLElement>('.attributes-label-row')!
  const labelVisible = popup.querySelector<HTMLInputElement>('.attributes-label-visible')!
  const label = popup.querySelector<HTMLInputElement>('.attributes-label')!
  const lineLabelRow = popup.querySelector<HTMLElement>('.attributes-line-label-position-row')!
  const lineLabel = popup.querySelector<HTMLSelectElement>('.attributes-line-label-position')!
  const labelToggleText = popup.querySelector<HTMLElement>('.attributes-label-toggle-text')!
  const lineRoot = popup.querySelector<HTMLElement>('.attributes-line-controls')!
  const lifetime = new AbortController()
  const options = { signal: lifetime.signal }
  let active: { object: AttributeObject; attributes: ObjectAttributes; anchor: AttributeAnchor; entries: AttributeEntry[] } | undefined
  let opened: AbortController | undefined
  const dimensions = createDimensions(typeControls, change, recent, canvas)
  const lines = createLineControls(lineRoot, (patch, entries) => change(patch, true, entries))
  const noLines: AttributeEntry[] = []
  let labelLines: AttributeEntry[] = []
  let grouped: { dimensions: ReturnType<typeof createDimensions>; lines: ReturnType<typeof createLineControls>;
    object: AttributeDimensions; entries: AttributeEntry[] }[] = []

  const palette = createColorControls(popup.querySelector<HTMLElement>('.attributes-color-controls')!, recent, color => change({ color }), false, undefined, canvas)

  function sync(refreshLabel = true) {
    if (!active) return
    const { attributes, object, entries } = active
    title.textContent = object.name ? `${object.type} ${object.name}` : object.type
    visible.checked = !attributes.hidden
    const lockable = entries.filter(entry => entry.object.lockable)
    lockRow.hidden = !lockable.length
    locked.checked = !!lockable.length && lockable.every(entry => entry.object.locked)
    locked.indeterminate = lockable.some(entry => entry.object.locked) && !locked.checked
    controls.disabled = attributes.hidden
    palette.sync(attributes.color, attributes.hidden)
    dimensions.sync(object, attributes)
    for (const group of grouped) {
      group.dimensions.sync(group.object, { ...group.entries[0]!.attributes, hidden: attributes.hidden })
      group.lines.sync(group.entries.every(entry => entry.object.linePoints !== undefined) ? group.entries : noLines, attributes.hidden)
    }
    lines.sync(entries.every(entry => entry.object.linePoints !== undefined) ? entries : noLines, attributes.hidden)
    labelVisible.checked = attributes.labelVisible
    labelRow.hidden = object.label === false
    labelVisible.disabled = attributes.hidden || object.label === false
    labelLines = entries.filter(entry => entry.object.label !== false && entry.object.linePoints !== undefined)
    lineLabelRow.hidden = !labelLines.some(entry => entry.attributes.labelVisible)
    lineLabel.value = labelLines[0] ? lineLabelPosition(labelLines[0].attributes) : 'screen'
    lineLabel.disabled = attributes.hidden || lineLabelRow.hidden
    const multiple = entries.length > 1
    label.hidden = multiple
    label.disabled = multiple || attributes.hidden || !attributes.labelVisible
    labelToggleText.hidden = !multiple
    labelVisible.setAttribute('aria-label', multiple ? 'Show labels' : 'Show label')
    labelVisible.dataset.tooltip = multiple ? 'Show labels' : 'Show label'
    const slider = object.type === 'Slider'
    label.setAttribute('aria-label', slider ? 'Slider caption' : 'Label content')
    label.placeholder = slider ? object.defaultLabel : ''
    const text = attributes.label ?? (slider ? '' : object.defaultLabel)
    if (refreshLabel && label.value !== text) label.value = text
  }

  function change(patch: AttributePatch, refreshLabel = true, entries = active?.entries) {
    if (!active || (active.attributes.hidden && (typeof patch === 'function' || patch.hidden === undefined && patch.locked === undefined))) return
    if (!entries) return
    const changes = entries.map(entry => {
      const value = { ...(typeof patch === 'function' ? patch(entry) : patch) }
      if (entry.object.label === false) {
        delete value.label
        delete value.labelVisible
        delete value.lineLabelPosition
      }
      if (!entry.object.lockable) delete value.locked
      if (value.locked !== undefined) entry.object.locked = value.locked
      const { locked: _locked, ...appearance } = value
      entry.attributes = { ...entry.attributes, ...appearance }
      return { row: entry.object.row, patch: value }
    })
    active.attributes = { ...active.entries[0]!.attributes, hidden: active.entries.every(entry => entry.attributes.hidden) }
    onChange(changes)
    sync(refreshLabel)
    position()
  }

  visible.addEventListener('change', () => change({ hidden: !visible.checked }), options)
  locked.addEventListener('change', () => change({ locked: locked.checked }), options)
  labelVisible.addEventListener('change', () => change({ labelVisible: labelVisible.checked }), options)
  lineLabel.addEventListener('change', () => {
    if (!lineLabel.disabled && (lineLabel.value === 'screen' || lineLabel.value === 'parameter')) {
      change({ lineLabelPosition: lineLabel.value }, true, labelLines)
    }
  }, options)
  label.addEventListener('input', () => {
    if (!label.disabled) change({ label: label.value.trim() ? label.value :
      active?.object.allowEmptyLabel ? '' : undefined }, false)
  }, options)
  label.addEventListener('blur', () => sync(), options)

  function position() {
    if (!active) return
    const rect = active.anchor.getBoundingClientRect()
    const width = popup.offsetWidth
    const page = doc.documentElement
    let left = rect.right + 8
    if (left + width > page.clientWidth - 8) left = rect.left - width - 8
    placePopup(popup, left, rect.top)
  }

  function close(restoreFocus = false) {
    const anchor = active?.anchor
    active = undefined
    labelLines = []
    opened?.abort()
    opened = undefined
    for (const group of grouped) { group.dimensions.dispose(); group.lines.dispose() }
    grouped = []
    groups.replaceChildren()
    palette.close()
    dimensions.close()
    lines.close()
    popup.hidden = true
    anchor?.setAttribute('aria-expanded', 'false')
    if (restoreFocus) anchor?.focus({ preventScroll: true })
  }

  function open(entries: AttributeEntry[], row: number, anchor: AttributeAnchor) {
    close()
    // Prefer the opened object's values when a control has mixed values.
    entries = [...entries].sort((a, b) => Number(b.object.row === row) - Number(a.object.row === row))
    const first = entries[0]!
    const object = { ...first.object }
    const attributes = { ...first.attributes }
    if (entries.length > 1) {
      object.type = `${entries.length} objects`
      object.name = undefined
      object.label = entries.some(entry => entry.object.label !== false)
      attributes.hidden = entries.every(entry => entry.attributes.hidden)
      for (const property of ['thickness', 'size', 'opacity', 'angle', 'stroke', 'point', 'marker', 'precision'] as const) {
        object[property] = entries.every(entry => entry.object[property])
      }
      const types = new Map<string, AttributeEntry[]>()
      const sharedLines = entries.every(entry => entry.object.linePoints !== undefined)
      for (const entry of entries) {
        const group = types.get(entry.object.type) ?? []
        group.push(entry)
        types.set(entry.object.type, group)
      }
      for (const [type, entries] of types) {
        const dimensions: AttributeDimensions = {
          thickness: !object.thickness && entries.some(entry => entry.object.thickness),
          point: !object.point && entries.some(entry => entry.object.point),
          size: !object.size && entries.some(entry => entry.object.size),
          opacity: !object.opacity && entries.some(entry => entry.object.opacity),
          angle: !object.angle && entries.some(entry => entry.object.angle),
          stroke: !object.stroke && entries.some(entry => entry.object.stroke),
          precision: !object.precision && entries.some(entry => entry.object.precision),
          marker: !object.marker && entries.some(entry => entry.object.marker),
        }
        const line = !sharedLines && entries.every(entry => entry.object.linePoints !== undefined)
        if (!dimensions.thickness && !dimensions.size && !dimensions.opacity && !dimensions.angle && !dimensions.stroke && !dimensions.point && !dimensions.marker && !dimensions.precision && !line) continue
        const section = doc.createElement('fieldset')
        section.className = 'attributes-group'
        const legend = doc.createElement('legend')
        legend.textContent = type
        const content = typeControls.cloneNode(true) as HTMLElement
        const lineContent = lineRoot.cloneNode(true) as HTMLElement
        section.append(legend, content, lineContent)
        groups.append(section)
        grouped.push({ object: dimensions, entries,
          dimensions: createDimensions(content, patch => change(patch, true, entries), recent, canvas),
          lines: createLineControls(lineContent, (patch, entries) => change(patch, true, entries)) })
      }
    }
    active = { object, attributes, anchor, entries }
    anchor.setAttribute('aria-expanded', 'true')
    popup.hidden = false
    sync()
    position()
    visible.focus({ preventScroll: true })
    opened = new AbortController()
    opened.signal.addEventListener('abort', observePopup(popup, position), { once: true })
    const options = { signal: opened.signal }
    doc.addEventListener('pointerdown', event => {
      if (!popup.contains(event.target as Node) && !anchor.contains(event.target as Node)) close()
    }, options)
    doc.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); close(true) }
    }, options)
    doc.addEventListener('focusin', event => {
      if (!popup.contains(event.target as Node) && !anchor.contains(event.target as Node)) close()
    }, options)
    // Scrolling can remove the row from view; dismiss rather than leave a detached popup.
    doc.addEventListener('scroll', event => {
      if (!popup.contains(event.target as Node)) close()
    }, { ...options, capture: true })
    window.addEventListener('resize', position, options)
  }

  popup.addEventListener('toggle', position, { ...options, capture: true })

  return { open, close, dispose() {
    close()
    lifetime.abort()
    dimensions.dispose()
    lines.dispose()
    palette.dispose()
  } }
}
