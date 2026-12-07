/* Sidebar controls and downloadable source; rendering stays in the viewport. */
import { initialUnitSize, type AsymptoteAxes, type AsymptoteSettings } from '../../presentation/asymptote'
import type { Bounds } from '../../geometry/types'
import { wizardAnchor } from '../toolbar/wizards'
import { applyDefaultSizing } from '../../settings/asymptote'
import { getSettings, updateSettings, saveSettings } from '../../settings/model'
import { bindExportDimensions } from './dimensions'
import { setDiagramBounds, diagramBounds, type AsymptoteLayout } from '../../presentation/asymptote-layout'
import { convertSize, type SizeUnit, formatExportSize } from '../../presentation/asymptote-units'
import type { AppearanceSettings } from '../../presentation/appearance-defaults'
import { listPresets, type AppearancePreset } from '../../settings/presets'

export interface AsymptoteEditorSnapshot {
  settings: AsymptoteSettings
  beforePreset?: Pick<AsymptoteSettings, 'fontSizePt' | 'labelSizes' | 'labelOutline'>
}

export interface AsymptoteActions {
  initial?: AsymptoteSettings
  resetStyles?(): void
  defaultAppearance?(): AppearanceSettings
  open(settings: AsymptoteSettings): { scale: number; bounds: Bounds; clipBounds: Bounds }
  axesVisible?(visible: boolean): void
  preview(settings: AsymptoteSettings): void
  close(): void
  history?(direction: -1 | 1): void
  changed?(before: AsymptoteEditorSnapshot): void
  labels(): { id: string; text: string }[]
  source(): Promise<string>
}

export function createAsymptoteWizard(element: HTMLElement, toggle: HTMLButtonElement, badge: HTMLElement, actions: AsymptoteActions) {
  const events = new AbortController(), options = { signal: events.signal }
  const find = <T extends HTMLElement>(selector: string) => element.querySelector<T>(selector)!
  const unitSize = find<HTMLInputElement>('.asymptote-unitsize')
  const sides = ['left', 'right', 'bottom', 'top'] as const
  const crop = Object.fromEntries(sides.map(side => [side, find<HTMLInputElement>(`.asymptote-crop-${side}`)])) as Record<keyof Bounds, HTMLInputElement>
  const axes = find<HTMLInputElement>('.asymptote-axes'), axisOptions = find<HTMLElement>('.asymptote-axes-options')
  const axisInputs = Object.fromEntries(['grid', 'ticks', 'numbers', 'axis-scale', 'step-x', 'step-y', 'axis-style', 'axis-x', 'axis-y', 'axis-font', 'origin-x', 'origin-y'].map(key => [key, find<HTMLInputElement>(`.asymptote-${key}`)]))
  const font = find<HTMLInputElement>('.asymptote-font'), automatic = find<HTMLInputElement>('.asymptote-automatic')
  const outline = find<HTMLInputElement>('.asymptote-outline'), hideShading = find<HTMLInputElement>('.asymptote-hide-shading')
  const labels = find<HTMLElement>('.asymptote-labels'), status = find<HTMLOutputElement>('.asymptote-status')
  const source = find<HTMLTextAreaElement>('.asymptote-source')
  const preset = find<HTMLSelectElement>('.asymptote-preset')
  let presets: AppearancePreset[] = []
  const generate = find<HTMLButtonElement>('.asymptote-generate'), download = find<HTMLButtonElement>('.asymptote-download')
  let labelEvents = new AbortController(), generation = 0, initialized = false
  let settings: AsymptoteSettings = structuredClone(actions.initial ?? getSettings().asymptote.style)
  let beforePreset: Pick<AsymptoteSettings, 'fontSizePt' | 'labelSizes' | 'labelOutline'> | undefined
  let lastPreview: AsymptoteEditorSnapshot | undefined
  const editorSnapshot = (): AsymptoteEditorSnapshot => structuredClone({ settings, beforePreset })
  const labelInputs = new Map<string, HTMLInputElement>()
  const invalidInputs = new Set<HTMLInputElement>()

  const concise = formatExportSize
  const dimensions = bindExportDimensions(element, () => settings, () => actions.defaultAppearance?.() ?? getSettings().appearance, valid, preview, events.signal)
  const imageDimensions = (['width', 'height'] as const).flatMap(name => {
    const input = element.querySelector<HTMLInputElement>(`.asymptote-image-${name}`)
    const unit = element.querySelector<HTMLSelectElement>(`.asymptote-image-${name}-unit`)
    return input && unit ? [{ name, input, unit }] : []
  })
  function renderImageDimensions() {
    const bounds = settings.clipBounds
    if (!bounds) return
    for (const { name, input, unit } of imageDimensions) {
      const size = (name === 'width' ? bounds.right - bounds.left : bounds.top - bounds.bottom) * settings.unitSizeCm
      input.value = concise(unit.value === 'coordinate' ? size / settings.unitSizeCm : convertSize({ value: size, unit: 'cm' }, unit.value as SizeUnit, 1).value)
      invalidInputs.delete(input); input.setAttribute('aria-invalid', 'false')
    }
  }
  for (const { name, input, unit } of imageDimensions) {
    unit.addEventListener('change', () => { renderImageDimensions(); invalidate() }, options)
    input.addEventListener('input', () => {
      const value = valid(input, 1e-6, 1e6)
      if (value === undefined) return
      const distance = unit.value === 'coordinate' ? value : convertSize({ value, unit: unit.value as SizeUnit }, 'cm', 1).value / settings.unitSizeCm
      const b = { ...settings.clipBounds! }
      if (name === 'width') { const x = (b.left + b.right) / 2; b.left = x - distance / 2; b.right = x + distance / 2 }
      else { const y = (b.bottom + b.top) / 2; b.bottom = y - distance / 2; b.top = y + distance / 2 }
      setDiagramBounds(settings, b); renderCrop(); preview()
    }, options)
  }
  element.querySelector('.asymptote-save-default')?.addEventListener('click', () => {
    if (invalidInputs.size) return
    const next = structuredClone(getSettings())
    const { layout: _layout, clipBounds: _clip, ...style } = structuredClone(settings)
    next.asymptote.style = { ...style, labelSizes: {} }
    const mode = next.asymptote.sizing === 'fit' ? 'unit' : next.asymptote.sizing
    next.asymptote.sizing = mode
    next.asymptote.sizeCm = mode === 'unit' ? settings.unitSizeCm : settings.unitSizeCm *
      (mode === 'width' ? settings.clipBounds!.right - settings.clipBounds!.left : settings.clipBounds!.top - settings.clipBounds!.bottom)
    if (updateSettings(next)) {
      let saved = false
      try { saved = saveSettings(window.localStorage) } catch { /* Session defaults still apply. */ }
      status.textContent = saved ? 'Default wizard style saved.' : 'Default wizard style applied for this session.'
    }
  }, options)
  element.querySelector('.asymptote-reset')?.addEventListener('click', () => {
    const { layout, clipBounds } = settings
    settings = { ...structuredClone(getSettings().asymptote.style), layout, clipBounds }
    applyDefaultSizing(settings, getSettings().asymptote)
    beforePreset = undefined; invalidInputs.clear()
    for (const input of [unitSize, font, ...dimensions.inputs, ...Object.values(axisInputs)]) input.setAttribute('aria-invalid', 'false')
    actions.resetStyles?.()
    unitSize.value = concise(settings.unitSizeCm); font.value = concise(settings.fontSizePt)
    automatic.checked = settings.automatic; outline.checked = settings.labelOutline !== false; hideShading.checked = !!settings.hideShading
    preset.value = settings.presetId ?? ''
    renderAxes(); actions.axesVisible?.(settings.axes!.visible)
    dimensions.render(); renderCrop(); renderLabels(); preview()
  }, options)
  function renderAxes() {
    const value = settings.axes!
    axes.checked = value.visible; axisOptions.hidden = !value.visible
    for (const key of ['grid', 'ticks', 'numbers'] as const) axisInputs[key].checked = value[key]
    for (const [key, v] of [['axis-scale', value.scalePercent], ['step-x', value.stepX], ['step-y', value.stepY], ['axis-font', value.fontSizePt],
      ['axis-style', value.style], ['axis-x', value.labelX], ['axis-y', value.labelY], ['origin-x', concise(value.origin.x)], ['origin-y', concise(value.origin.y)]] as const) axisInputs[key].value = typeof v === 'number' ? concise(v) : v
  }
  function invalidate() {
    generation++
    source.value = ''; download.disabled = true; generate.disabled = invalidInputs.size > 0
    status.textContent = invalidInputs.size ? 'Correct the highlighted values.' : ''
  }
  function close(focus = true) {
    if (element.hidden) return
    invalidate()
    element.hidden = true; badge.hidden = true
    toggle.setAttribute('aria-expanded', 'false')
    actions.close()
    if (focus) wizardAnchor(toggle).focus()
  }
  function preview(record = true) {
    const before = lastPreview
    lastPreview = editorSnapshot()
    invalidate(); actions.preview(structuredClone(settings))
    if (record && before && JSON.stringify(before) !== JSON.stringify(lastPreview)) actions.changed?.(before)
  }
  function restore(state: AsymptoteEditorSnapshot) {
    const restored = structuredClone(state)
    settings = restored.settings; beforePreset = restored.beforePreset
    invalidInputs.clear()
    for (const input of [unitSize, font, ...dimensions.inputs, ...Object.values(axisInputs)]) input.setAttribute('aria-invalid', 'false')
    unitSize.value = concise(settings.unitSizeCm); font.value = concise(settings.fontSizePt)
    automatic.checked = settings.automatic; outline.checked = settings.labelOutline !== false; hideShading.checked = !!settings.hideShading
    preset.value = settings.presetId ?? ''
    renderAxes(); actions.axesVisible?.(settings.axes!.visible)
    dimensions.render(); renderCrop(); renderLabels(); preview(false)
  }
  function renderCrop() {
    if (settings.layout) settings.clipBounds = diagramBounds(settings)
    for (const side of sides) {
      crop[side].value = concise(settings.clipBounds![side])
      crop[side].min = '-1000000000000'
      crop[side].max = '1000000000000'
      invalidInputs.delete(crop[side]); crop[side].setAttribute('aria-invalid', 'false')
    }
    renderImageDimensions()
  }
  function valid(input: HTMLInputElement, min: number, max: number): number | undefined {
    const value = Number(input.value)
    const valid = input.value.trim() !== '' && Number.isFinite(value) && value >= min && value <= max
    if (valid) invalidInputs.delete(input)
    else invalidInputs.add(input)
    input.setAttribute('aria-invalid', String(!valid))
    if (!valid) { invalidate(); generate.disabled = true; status.textContent = `Enter a value from ${min} to ${max}.`; return }
    return value
  }
  function renderLabels() {
    labelEvents.abort(); labelEvents = new AbortController()
    for (const input of labelInputs.values()) invalidInputs.delete(input)
    labelInputs.clear(); labels.replaceChildren()
    for (const { id, text } of actions.labels()) {
      if (labelInputs.has(id)) continue
      const row = element.ownerDocument.createElement('label'), name = element.ownerDocument.createElement('span')
      const input = element.ownerDocument.createElement('input')
      name.textContent = text
      input.type = 'number'; input.min = '1'; input.max = '144'; input.step = '0.5'
      input.value = concise(settings.labelSizes[id] ?? settings.fontSizePt)
      input.setAttribute('aria-label', `Font size for ${text} (pt)`)
      input.addEventListener('input', () => {
        const value = valid(input, 1, 144)
        if (value === undefined) return
        settings.labelSizes[id] = value; preview()
      }, { signal: labelEvents.signal })
      labelInputs.set(id, input); row.append(name, input); labels.append(row)
    }
  }
  toggle.addEventListener('click', () => {
    if (!element.hidden) { close(); return }
    if (!initialized && !actions.initial) settings = structuredClone(getSettings().asymptote.style)
    const view = actions.open(settings)
    settings.clipBounds = { ...view.clipBounds }
    invalidInputs.clear()
    if (!initialized && !actions.initial) {
      if (!settings.layout && getSettings().asymptote.sizing === 'fit') settings.unitSizeCm = initialUnitSize(view.scale)
      applyDefaultSizing(settings, getSettings().asymptote)
      if (settings.layout) settings.clipBounds = diagramBounds(settings)
    }
    initialized = true
    unitSize.value = concise(settings.unitSizeCm)
    renderAxes(); actions.axesVisible?.(settings.axes!.visible)
    font.value = concise(settings.fontSizePt); automatic.checked = settings.automatic
    outline.checked = settings.labelOutline !== false; hideShading.checked = !!settings.hideShading
    dimensions.render()
    presets = listPresets(getSettings().customPresets)
    preset.replaceChildren(...[{ id: '', name: 'Project appearance' }, ...presets].map(entry => {
      const option = element.ownerDocument.createElement('option')
      option.value = entry.id; option.textContent = entry.name; return option
    }))
    preset.value = settings.presetId ?? ''
    for (const input of [unitSize, font, ...dimensions.inputs]) input.setAttribute('aria-invalid', 'false')
    renderCrop()
    element.hidden = false; badge.hidden = false; toggle.setAttribute('aria-expanded', 'true')
    preview(false); renderLabels(); unitSize.focus()
  }, options)
  find<HTMLButtonElement>('.asymptote-close').addEventListener('click', () => close(), options)
  for (const side of sides) crop[side].addEventListener('input', () => {
    const bounds = {} as Bounds
    let invalid = false
    for (const key of sides) {
      const value = crop[key].value === concise(settings.clipBounds![key]) ? settings.clipBounds![key] : valid(crop[key], Number(crop[key].min), Number(crop[key].max))
      if (value !== undefined) { invalidInputs.delete(crop[key]); crop[key].setAttribute('aria-invalid', 'false') }
      if (value === undefined) invalid = true
      else bounds[key] = value
    }
    if (invalid) return
    if (bounds.left >= bounds.right || bounds.bottom >= bounds.top) {
      for (const input of Object.values(crop)) { invalidInputs.add(input); input.setAttribute('aria-invalid', 'true') }
      invalidate(); status.textContent = 'Crop sides must enclose a nonempty rectangle.'
      return
    }
    setDiagramBounds(settings, bounds)
    renderImageDimensions(); preview()
  }, options)
  function showAxes(visible: boolean) {
    settings.axes!.visible = visible
    renderAxes()
    for (const input of Object.values(axisInputs)) { invalidInputs.delete(input); input.setAttribute('aria-invalid', 'false') }
    actions.axesVisible?.(visible); preview()
  }
  axes.addEventListener('change', () => showAxes(axes.checked), options)
  for (const key of ['grid', 'ticks', 'numbers'] as const) axisInputs[key].addEventListener('change', () => {
    settings.axes![key] = axisInputs[key].checked; preview()
  }, options)
  for (const [key, property, min, max] of [['axis-scale', 'scalePercent', 0.01, 1000000], ['step-x', 'stepX', 0.000001, 1000000], ['step-y', 'stepY', 0.000001, 1000000], ['axis-font', 'fontSizePt', 1, 144]] as const) {
    axisInputs[key].addEventListener('input', () => {
      const value = valid(axisInputs[key], min, max)
      if (value !== undefined) { settings.axes![property] = value; preview() }
    }, options)
  }
  axisInputs['axis-style'].addEventListener('change', () => {
    const style = axisInputs['axis-style'].value
    if (style === 'plain' || style === 'arrows' || style === 'dashed') { settings.axes!.style = style; preview() }
  }, options)
  for (const [key, property] of [['axis-x', 'labelX'], ['axis-y', 'labelY']] as const) axisInputs[key].addEventListener('input', () => {
    settings.axes![property] = axisInputs[key].value; preview()
  }, options)
  for (const coordinate of ['x', 'y'] as const) axisInputs[`origin-${coordinate}`].addEventListener('input', () => {
    const value = valid(axisInputs[`origin-${coordinate}`], -1e9, 1e9)
    if (value !== undefined) { settings.axes!.origin[coordinate] = value; preview() }
  }, options)
  unitSize.addEventListener('input', () => {
    const value = valid(unitSize, 0.000001, 10000)
    if (value === undefined) return
    settings.unitSizeCm = value
    renderCrop(); preview()
  }, options)
  font.addEventListener('input', () => {
    const value = valid(font, 1, 144)
    if (value === undefined) return
    settings.fontSizePt = value; settings.labelSizes = {}
    renderLabels(); preview()
  }, options)
  automatic.addEventListener('change', () => { settings.automatic = automatic.checked; preview() }, options)
  outline.addEventListener('change', () => { settings.labelOutline = outline.checked; preview() }, options)
  hideShading.addEventListener('change', () => { settings.hideShading = hideShading.checked; preview() }, options)
  preset.addEventListener('change', () => {
    const selected = presets.find(entry => entry.id === preset.value)
    settings.presetId = preset.value
    settings.appearance = selected ? { ...selected.appearance } : undefined
    if (selected) {
      beforePreset ??= { fontSizePt: settings.fontSizePt, labelSizes: { ...settings.labelSizes }, labelOutline: settings.labelOutline }
      settings.fontSizePt = selected.appearance.labelSize * 0.75
      settings.labelSizes = {}; settings.labelOutline = selected.appearance.labelOutline
    } else if (beforePreset) { Object.assign(settings, beforePreset); beforePreset = undefined }
    font.value = concise(settings.fontSizePt); outline.checked = settings.labelOutline !== false
    invalidInputs.delete(font); font.setAttribute('aria-invalid', 'false')
    dimensions.render(); renderLabels(); preview()
  }, options)
  element.addEventListener('keydown', event => {
    event.stopPropagation()
    const key = event.key.toLowerCase()
    if (event.target !== source && (event.ctrlKey || event.metaKey) && !event.altKey && !event.isComposing && (key === 'z' || key === 'y')) {
      event.preventDefault(); actions.history?.(key === 'y' || event.shiftKey ? 1 : -1)
    }
    if (event.key === 'Escape') { event.preventDefault(); close() }
  }, options)
  generate.addEventListener('click', async () => {
    if (invalidInputs.size) return
    const current = ++generation
    generate.disabled = true; download.disabled = true; status.textContent = 'Generating…'
    try {
      const result = await actions.source()
      if (current !== generation || events.signal.aborted) return
      source.value = result; download.disabled = false; status.textContent = ''
    } catch (error) {
      if (current === generation && !events.signal.aborted) status.textContent = error instanceof Error ? error.message : String(error)
    } finally {
      if (current === generation && !events.signal.aborted) generate.disabled = false
    }
  }, options)
  download.addEventListener('click', () => {
    if (!source.value) return
    const url = URL.createObjectURL(new Blob([source.value], { type: 'text/plain;charset=utf-8' }))
    const link = element.ownerDocument.createElement('a')
    link.href = url; link.download = 'diagram.asy'; link.click()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }, options)
  return { snapshot: editorSnapshot, restore, setLayout(layout: AsymptoteLayout, bounds: Bounds) {
      settings.layout = structuredClone(layout); settings.clipBounds = { ...bounds }; renderCrop(); preview(false)
    },
    setUnitSize(unit: number) { settings.unitSizeCm = unit; renderCrop(); unitSize.value = concise(unit); invalidInputs.delete(unitSize); unitSize.setAttribute('aria-invalid', 'false'); preview(false) },
    setAxes(value: AsymptoteAxes) {
      settings.axes = structuredClone(value); renderAxes()
      for (const key of ['origin-x', 'origin-y']) { invalidInputs.delete(axisInputs[key]); axisInputs[key].setAttribute('aria-invalid', 'false') }
      preview(false)
    },
    toggleAxes() { showAxes(!settings.axes!.visible) },
    close: () => close(false), setClipBounds(bounds: Bounds) { settings.clipBounds = { ...bounds }; renderCrop(); preview(false) },
    invalidate() { if (!element.hidden) { invalidate(); renderLabels() } },
    get axesVisible() { return settings.axes!.visible },
    get isOpen() { return !element.hidden },
    dispose() { close(false); events.abort(); labelEvents.abort() },
  }
}
