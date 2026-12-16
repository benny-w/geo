/* Sidebar controls and downloadable source; rendering stays in the viewport. */
import { initialUnitSize, type AsymptoteAxes, type AsymptoteSettings } from '../../presentation/asymptote'
import type { Bounds } from '../../geometry/types'
import { wizardAnchor } from '../toolbar/wizards'
import { applyDefaultSizing, createAsymptoteSettings, listAsymptotePresets } from '../../settings/asymptote'
import { getSettings } from '../../settings/model'
import { bindExportDimensions } from './dimensions'
import { setDiagramBounds, diagramBounds, type AsymptoteLayout } from '../../presentation/asymptote-layout'
import { convertSize, type SizeUnit, formatExportSize } from '../../presentation/asymptote-units'
import type { AppearanceSettings } from '../../presentation/appearance-defaults'
import { listPresets, sameAppearance, type AppearancePreset } from '../../settings/presets'
import { setSelectOptions } from '../select-options'
import { numericInputValue } from '../numeric-input'

export interface AsymptoteEditorSnapshot {
  settings: AsymptoteSettings
}

export interface AsymptoteActions {
  initial?: AsymptoteSettings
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
  const closeButton = find<HTMLButtonElement>('.asymptote-close')
  const sides = ['left', 'right', 'bottom', 'top'] as const
  const crop = Object.fromEntries(sides.map(side => [side, find<HTMLInputElement>(`.asymptote-crop-${side}`)])) as Record<keyof Bounds, HTMLInputElement>
  const axes = find<HTMLInputElement>('.asymptote-axes'), axisOptions = find<HTMLElement>('.asymptote-axes-options')
  const axisInputs = Object.fromEntries(['grid', 'ticks', 'numbers', 'axis-scale', 'step-x', 'step-y', 'axis-style', 'axis-x', 'axis-y', 'axis-font', 'origin-x', 'origin-y'].map(key => [key, find<HTMLInputElement>(`.asymptote-${key}`)]))
  const font = find<HTMLInputElement>('.asymptote-font'), automatic = find<HTMLInputElement>('.asymptote-automatic')
  const outline = find<HTMLInputElement>('.asymptote-outline'), hideShading = find<HTMLInputElement>('.asymptote-hide-shading')
  const symbolic = find<HTMLInputElement>('.asymptote-symbolic'), aops = find<HTMLInputElement>('.asymptote-aops')
  const labels = find<HTMLElement>('.asymptote-labels'), status = find<HTMLOutputElement>('.asymptote-status')
  const preset = find<HTMLSelectElement>('.asymptote-preset')
  const stylePreset = find<HTMLSelectElement>('.asymptote-style-preset')
  let presets: AppearancePreset[] = []
  const copy = find<HTMLButtonElement>('.asymptote-copy'), download = find<HTMLButtonElement>('.asymptote-download')
  let labelEvents = new AbortController(), generation = 0, initialized = false
  let downloadUrl: string | undefined
  const firstPreset = () => listAsymptotePresets(getSettings().customAsymptotePresets)[0]
  let settings: AsymptoteSettings = structuredClone(actions.initial ?? createAsymptoteSettings(firstPreset().defaults))
  let lastPreview: AsymptoteEditorSnapshot | undefined
  const editorSnapshot = (): AsymptoteEditorSnapshot => structuredClone({ settings })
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
  function renderAppearancePresets() {
    presets = listPresets(getSettings().customPresets)
    const selected = presets.find(entry => entry.id === settings.presetId && settings.appearance && sameAppearance(entry.appearance, settings.appearance))
    const saved = !!settings.appearance && !selected
    setSelectOptions(preset, [{ id: '', name: 'Project appearance' },
      ...(saved ? [{ id: 'saved:appearance', name: 'Saved appearance' }] : []), ...presets],
      selected?.id ?? (saved ? 'saved:appearance' : ''))
  }
  function renderStylePresets() {
    const entries = listAsymptotePresets(getSettings().customAsymptotePresets)
    if (!entries.some(entry => entry.id === settings.stylePresetId)) settings.stylePresetId = undefined
    setSelectOptions(stylePreset, [{ id: '', name: 'Custom', disabled: true }, ...entries], settings.stylePresetId ?? '')
  }
  stylePreset.addEventListener('change', () => {
    const selected = listAsymptotePresets(getSettings().customAsymptotePresets).find(entry => entry.id === stylePreset.value)
    if (!selected) return
    const { layout, clipBounds, unitSizeCm, appearance, presetId, symbolic, aopsCompatible } = settings
    settings = { ...createAsymptoteSettings(selected.defaults), layout, clipBounds, unitSizeCm, appearance, presetId, symbolic, aopsCompatible, stylePresetId: selected.id }
    applyDefaultSizing(settings, selected.defaults)
    restore({ settings }, true)
  }, options)
  function renderAxes() {
    const value = settings.axes!
    axes.checked = value.visible; axisOptions.hidden = !value.visible
    for (const key of ['grid', 'ticks', 'numbers'] as const) axisInputs[key].checked = value[key]
    for (const [key, v] of [['axis-scale', value.scalePercent], ['step-x', value.stepX], ['step-y', value.stepY], ['axis-font', value.fontSizePt],
      ['axis-style', value.style], ['axis-x', value.labelX], ['axis-y', value.labelY], ['origin-x', concise(value.origin.x)], ['origin-y', concise(value.origin.y)]] as const) axisInputs[key].value = typeof v === 'number' ? concise(v) : v
  }
  function renderOutputOptions() {
    symbolic.checked = !!settings.symbolic
    aops.checked = !!settings.aopsCompatible
    outline.disabled = aops.checked
    outline.checked = !aops.checked && settings.labelOutline !== false
  }
  function invalidate() {
    generation++
    copy.disabled = download.disabled = invalidInputs.size > 0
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
  function preview(record = true, keepPreset = false) {
    if (record && !keepPreset) settings.stylePresetId = undefined
    stylePreset.value = settings.stylePresetId ?? ''
    const before = lastPreview
    lastPreview = editorSnapshot()
    invalidate(); actions.preview(structuredClone(settings))
    if (record && before && JSON.stringify(before) !== JSON.stringify(lastPreview)) actions.changed?.(before)
  }
  function restore(state: AsymptoteEditorSnapshot, record = false) {
    const restored = structuredClone(state)
    settings = restored.settings
    invalidInputs.clear()
    for (const input of [unitSize, font, ...dimensions.inputs, ...Object.values(axisInputs)]) input.setAttribute('aria-invalid', 'false')
    unitSize.value = concise(settings.unitSizeCm); font.value = concise(settings.fontSizePt)
    automatic.checked = settings.automatic; hideShading.checked = !!settings.hideShading
    renderOutputOptions()
    renderAppearancePresets()
    renderAxes(); actions.axesVisible?.(settings.axes!.visible)
    dimensions.render(); renderCrop(); renderLabels(); renderStylePresets(); preview(record, true)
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
    const value = numericInputValue(input, min, max)
    const valid = value !== undefined
    if (valid) invalidInputs.delete(input)
    else invalidInputs.add(input)
    if (!valid) { invalidate(); status.textContent = `Enter a value from ${min} to ${max}.`; return }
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
    const initialPreset = firstPreset()
    if (!initialized && !actions.initial) settings = { ...createAsymptoteSettings(initialPreset.defaults), stylePresetId: initialPreset.id }
    const view = actions.open(settings)
    settings.clipBounds = { ...view.clipBounds }
    invalidInputs.clear()
    if (!initialized && !actions.initial) {
      if (!settings.layout) settings.unitSizeCm = initialUnitSize(view.scale)
      applyDefaultSizing(settings, initialPreset.defaults)
      if (settings.layout) settings.clipBounds = diagramBounds(settings)
    }
    initialized = true
    unitSize.value = concise(settings.unitSizeCm)
    renderAxes(); actions.axesVisible?.(settings.axes!.visible)
    font.value = concise(settings.fontSizePt); automatic.checked = settings.automatic
    hideShading.checked = !!settings.hideShading
    renderOutputOptions()
    dimensions.render()
    renderAppearancePresets()
    renderStylePresets()
    for (const input of [unitSize, font, ...dimensions.inputs]) input.setAttribute('aria-invalid', 'false')
    renderCrop()
    element.hidden = false; badge.hidden = false; toggle.setAttribute('aria-expanded', 'true')
    preview(false); renderLabels(); closeButton.focus()
  }, options)
  closeButton.addEventListener('click', () => close(), options)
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
    renderCrop(); preview(true, true)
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
  symbolic.addEventListener('change', () => { settings.symbolic = symbolic.checked; preview(true, true) }, options)
  aops.addEventListener('change', () => {
    settings.aopsCompatible = aops.checked
    renderOutputOptions(); preview(true, true)
  }, options)
  preset.addEventListener('change', () => {
    if (preset.value === 'saved:appearance') return
    const selected = presets.find(entry => entry.id === preset.value)
    settings.presetId = preset.value
    settings.appearance = selected ? { ...selected.appearance } : undefined
    dimensions.render(); renderLabels(); preview(true, true)
  }, options)
  element.addEventListener('keydown', event => {
    event.stopPropagation()
    const key = event.key.toLowerCase()
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.isComposing && (key === 'z' || key === 'y')) {
      event.preventDefault(); actions.history?.(key === 'y' || event.shiftKey ? 1 : -1)
    }
    if (event.key === 'Escape') { event.preventDefault(); close() }
  }, options)
  async function copySource(source: Promise<string>, isCurrent: () => boolean) {
    const clipboard = globalThis.navigator?.clipboard
    if (clipboard?.write && typeof ClipboardItem !== 'undefined') {
      // Start the clipboard write inside the click even if source must wait for fonts.
      const data = source.then(text => {
        if (!isCurrent()) throw new DOMException('Source changed.', 'AbortError')
        return new Blob([text], { type: 'text/plain' })
      })
      void data.catch(() => {}) // A denied clipboard write may never consume the item.
      await Promise.all([source, clipboard.write([new ClipboardItem({ 'text/plain': data })])])
      return
    }
    const text = await source
    if (!isCurrent()) return
    if (!clipboard?.writeText) throw new Error('Clipboard unavailable.')
    await clipboard.writeText(text)
  }
  async function exportSource(destination: 'clipboard' | 'file') {
    if (element.hidden || invalidInputs.size || copy.disabled) return
    const current = ++generation
    const isCurrent = () => current === generation && !events.signal.aborted
    copy.disabled = download.disabled = true
    status.textContent = 'Preparing source…'
    try {
      const source = actions.source()
      if (destination === 'clipboard') {
        await copySource(source, isCurrent)
        if (isCurrent()) status.textContent = 'Source copied.'
      } else {
        const text = await source
        if (!isCurrent()) return
        if (downloadUrl) URL.revokeObjectURL(downloadUrl)
        downloadUrl = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
        const link = element.ownerDocument.createElement('a')
        link.href = downloadUrl; link.download = 'diagram.asy'; link.click()
        status.textContent = ''
      }
    } catch (error) {
      if (isCurrent()) status.textContent = destination === 'clipboard' ? 'Could not copy source. Use Download .asy.' :
        error instanceof Error ? error.message : String(error)
    } finally {
      if (isCurrent()) copy.disabled = download.disabled = false
    }
  }
  copy.addEventListener('click', () => { void exportSource('clipboard') }, options)
  download.addEventListener('click', () => { void exportSource('file') }, options)
  return { snapshot: editorSnapshot, restore, setLayout(layout: AsymptoteLayout, bounds: Bounds) {
      const frame = settings.layout?.frame
      if (frame && (Math.abs((frame.right - frame.left) - (layout.frame.right - layout.frame.left)) > 1e-10 ||
        Math.abs((frame.top - frame.bottom) - (layout.frame.top - layout.frame.bottom)) > 1e-10)) settings.stylePresetId = undefined
      settings.layout = structuredClone(layout); settings.clipBounds = { ...bounds }; renderCrop(); preview(false)
    },
    setUnitSize(unit: number) { settings.unitSizeCm = unit; renderCrop(); unitSize.value = concise(unit); invalidInputs.delete(unitSize); unitSize.setAttribute('aria-invalid', 'false'); preview(false) },
    setAxes(value: AsymptoteAxes) {
      settings.stylePresetId = undefined; settings.axes = structuredClone(value); renderAxes()
      for (const key of ['origin-x', 'origin-y']) { invalidInputs.delete(axisInputs[key]); axisInputs[key].setAttribute('aria-invalid', 'false') }
      preview(false)
    },
    toggleAxes() { showAxes(!settings.axes!.visible) },
    close: () => close(false), setClipBounds(bounds: Bounds) { settings.clipBounds = { ...bounds }; renderCrop(); preview(false) },
    invalidate() { if (!element.hidden) { invalidate(); renderLabels() } },
    get axesVisible() { return settings.axes!.visible },
    get isOpen() { return !element.hidden },
    dispose() {
      close(false); events.abort(); labelEvents.abort()
      if (downloadUrl) URL.revokeObjectURL(downloadUrl)
    },
  }
}
