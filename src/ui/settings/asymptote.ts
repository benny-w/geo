/* Export preset library with the same list, live preview, and editor layout as Canvas presets. */
import { getSettings, type Settings } from '../../settings/model'
import { createAsymptoteSettings, defaultAsymptoteDefaults, imageSizeCm, listAsymptotePresets, sameAsymptoteDefaults, type AsymptoteDefaults, type ListedAsymptotePreset } from '../../settings/asymptote'
import { convertSize, formatExportSize, type SizeUnit } from '../../presentation/asymptote-units'
import type { AppearanceSettings } from '../../presentation/appearance-defaults'
import { createStylePreview } from './preview'
import { bindExportDimensions } from '../asymptote/dimensions'
import { setSelectOptions } from '../select-options'
import { presetNameError, uniquePresetName } from '../../settings/preset-library'
import type { ConfirmAction } from '../action-dialog'
import { numericInputValue } from '../numeric-input'

export function createAsymptoteDefaultsUI(root: HTMLElement, commit: (next: Settings) => boolean,
  message: (text: string, error?: boolean) => void, signal: AbortSignal,
  previewAppearance: () => AppearanceSettings = () => getSettings().appearance, confirmAction?: ConfirmAction) {
  const find = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!
  const library = find<HTMLSelectElement>('.settings-asymptote-library')
  const name = find<HTMLInputElement>('.settings-asymptote-name')
  const fields = find<HTMLFieldSetElement>('.settings-asymptote-fields')
  const preview = createStylePreview(find<HTMLCanvasElement>('.settings-style-preview canvas'))
  signal.addEventListener('abort', () => preview.dispose(), { once: true })
  const create = find<HTMLButtonElement>('.settings-asymptote-create'), clone = find<HTMLButtonElement>('.settings-asymptote-clone')
  const remove = find<HTMLButtonElement>('.settings-asymptote-delete')
  let selectedId = '', style = createAsymptoteSettings(getSettings().asymptote)

  function presets(): ListedAsymptotePreset[] {
    const settings = getSettings(), listed = listAsymptotePresets(settings.customAsymptotePresets)
    if (!listed.some(preset => sameAsymptoteDefaults(preset.defaults, settings.asymptote))) {
      listed.push({ id: 'saved:defaults', name: 'Saved defaults', defaults: settings.asymptote, builtin: true })
    }
    return listed
  }
  function save(edit: (preset: Settings['customAsymptotePresets'][number]) => void) {
    const next: Settings = structuredClone(getSettings())
    const preset = next.customAsymptotePresets.find(entry => entry.id === selectedId)
    if (!preset) return false
    edit(preset)
    const accepted = commit(next)
    if (accepted) updatePreview(presets().find(preset => preset.id === selectedId)!.defaults)
    return accepted
  }
  function updatePreview(defaults: AsymptoteDefaults) {
    const width = imageSizeCm(defaults.width), height = imageSizeCm(defaults.height)
    preview.update(previewAppearance(), { ...createAsymptoteSettings(defaults), unitSizeCm: Math.min(width / 8, height / 5),
      layout: { center: { x: 0.8, y: 0.1 }, frame: { left: -width / 2, right: width / 2, bottom: -height / 2, top: height / 2 } } })
  }
  const dimensions = bindExportDimensions(root, () => style, () => getSettings().appearance,
    (input, min, max) => {
      const value = numericInputValue(input, min, max)
      if (value !== undefined) return value
      message(`Enter a value from ${min} to ${max}.`, true)
    }, () => { save(preset => { preset.defaults.style = structuredClone(style) }) }, signal)

  function render(checkboxesOnly = false, keepDraft = false) {
    if (checkboxesOnly) return
    const listed = presets()
    if (!listed.some(preset => preset.id === selectedId)) selectedId = listed[0].id
    const selected = listed.find(preset => preset.id === selectedId)!
    setSelectOptions(library, listed, selectedId)
    if (!keepDraft || root.ownerDocument.activeElement !== name) { name.value = selected.name; name.setAttribute('aria-invalid', 'false') }
    remove.disabled = selected.builtin
    name.readOnly = selected.builtin; fields.disabled = selected.builtin
    fields.dataset.tooltip = selected.builtin ? 'Clone this preset to edit a copy.' : ''
    create.disabled = clone.disabled = getSettings().customAsymptotePresets.length >= 100
    for (const input of root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-asymptote-default]')) {
      if (keepDraft && root.ownerDocument.activeElement === input) continue
      const value = input.dataset.asymptoteDefault!.split('.').reduce((value, key) => (value as Record<string, unknown>)[key], selected.defaults as unknown)
      if (input.type === 'checkbox') (input as HTMLInputElement).checked = !!value
      else input.value = String(value)
      input.setAttribute('aria-invalid', 'false')
    }
    style = createAsymptoteSettings(selected.defaults)
    dimensions.render()
    for (const dimension of imageDimensions) {
      const value = selected.defaults[dimension.key]
      if (!keepDraft || root.ownerDocument.activeElement !== dimension.input) dimension.input.value = formatExportSize(value.value)
      dimension.unit.value = value.unit
      dimension.input.setAttribute('aria-invalid', 'false')
    }
    updatePreview(selected.defaults)
  }
  function edit(field: HTMLInputElement, complete: boolean): boolean {
    if (!field.dataset.asymptoteDefault) return false
    if (fields.disabled) return true
    const value = field.type === 'checkbox' ? field.checked : field.type === 'number' ?
      numericInputValue(field, field.min ? Number(field.min) : -Infinity, field.max ? Number(field.max) : Infinity) : field.value
    if (value === undefined) { message('Enter a valid numeric value.', true); if (complete) render(); return true }
    const accepted = save(preset => {
      const keys = field.dataset.asymptoteDefault!.split('.'), key = keys.pop()!
      const target = keys.reduce((value, key) => value[key] as Record<string, unknown>, preset.defaults as unknown as Record<string, unknown>)
      target[key] = value
    })
    field.setAttribute('aria-invalid', String(!accepted))
    if (accepted) style = createAsymptoteSettings(presets().find(preset => preset.id === selectedId)!.defaults)
    if (!accepted && complete) render()
    return true
  }
  library.addEventListener('change', () => { selectedId = library.value; render() }, { signal })
  const imageDimensions = (['width', 'height'] as const).map(key => {
    const input = find<HTMLInputElement>(`.settings-asymptote-${key}`), unit = find<HTMLSelectElement>(`.settings-asymptote-${key}-unit`)
    input.addEventListener('input', () => {
      if (fields.disabled) return
      const value = numericInputValue(input, 1e-6, 1e6)
      const accepted = value !== undefined && save(preset => { preset.defaults[key].value = value })
      input.setAttribute('aria-invalid', String(!accepted))
      if (!accepted) message('Enter a valid positive image size.', true)
    }, { signal })
    input.addEventListener('change', () => {
      if (input.getAttribute('aria-invalid') === 'true') { render(); input.setAttribute('aria-invalid', 'false') }
    }, { signal })
    unit.addEventListener('change', () => {
      if (fields.disabled) return
      const selected = presets().find(preset => preset.id === selectedId)!
      const converted = convertSize(selected.defaults[key], unit.value as SizeUnit, 1)
      if (save(preset => { preset.defaults[key] = converted as typeof preset.defaults[typeof key] })) render(false, true)
    }, { signal })
    return { key, input, unit }
  })
  function copy(baseName: string) {
    if (create.disabled) return
    const next = structuredClone(getSettings()), listed = presets()
    const selected = listed.find(preset => preset.id === selectedId)!
    const label = uniquePresetName(baseName, listed)
    const id = `custom:${crypto.randomUUID()}`, defaults = structuredClone(selected.defaults)
    next.customAsymptotePresets.push({ id, name: label, defaults })
    if (commit(next)) { selectedId = id; render(); name.focus(); name.select() }
  }
  create.addEventListener('click', () => copy('New preset'), { signal })
  clone.addEventListener('click', () => copy(`${presets().find(entry => entry.id === selectedId)!.name.slice(0, 73)} (copy)`), { signal })
  remove.addEventListener('click', async () => {
    if (remove.disabled) return
    const id = selectedId, selected = presets().find(preset => preset.id === id)
    if (!selected || selected.builtin) return
    if (confirmAction && !await confirmAction({ title: 'Delete preset', message: `Delete “${selected.name}”?`, action: 'Delete' }, remove)) return
    if (signal.aborted || selectedId !== id) return
    const next: Settings = structuredClone(getSettings())
    if (!next.customAsymptotePresets.some(preset => preset.id === selectedId)) return
    if (next.defaultAsymptotePresetId === selectedId) {
      next.asymptote = defaultAsymptoteDefaults()
      next.defaultAsymptotePresetId = 'builtin:Default'
    }
    next.customAsymptotePresets = next.customAsymptotePresets.filter(preset => preset.id !== selectedId)
    if (commit(next)) { selectedId = ''; render() }
  }, { signal })
  function rename(complete: boolean) {
    const label = name.value.trim()
    const error = presetNameError(label, presets(), selectedId)
    name.setAttribute('aria-invalid', String(!!error))
    if (error) {
      message(error, true)
      if (complete) render()
      return
    }
    if (save(preset => { preset.name = label })) render(false, !complete)
  }
  name.addEventListener('input', () => rename(false), { signal })
  name.addEventListener('change', () => rename(true), { signal })
  name.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); name.blur() }
    if (event.key === 'Escape') { event.preventDefault(); render(); name.blur() }
  }, { signal })
  return { render, edit }
}
