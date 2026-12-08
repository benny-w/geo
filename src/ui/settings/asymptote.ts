/* Independent export preset library; Canvas appearances are copied into each preset. */
import { getSettings, type Settings } from '../../settings/model'
import { listAsymptotePresets, sameAsymptoteDefaults, type ListedAsymptotePreset } from '../../settings/asymptote'
import { listPresets, sameAppearance } from '../../settings/presets'
import { bindExportDimensions } from '../asymptote/dimensions'

export function createAsymptoteDefaultsUI(root: HTMLElement, commit: (next: Settings) => boolean,
  message: (text: string, error?: boolean) => void, signal: AbortSignal) {
  const find = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!
  const library = find<HTMLSelectElement>('.settings-asymptote-library')
  const fresh = find<HTMLSelectElement>('.settings-asymptote-default')
  const name = find<HTMLInputElement>('.settings-asymptote-name')
  const fields = find<HTMLFieldSetElement>('.settings-asymptote-fields')
  const appearance = find<HTMLSelectElement>('.settings-asymptote-preset')
  const create = find<HTMLButtonElement>('.settings-asymptote-create'), clone = find<HTMLButtonElement>('.settings-asymptote-clone')
  let selectedId = '', style = structuredClone(getSettings().asymptote.style)

  function presets(): ListedAsymptotePreset[] {
    const settings = getSettings(), listed = listAsymptotePresets(settings.customAsymptotePresets)
    if (!listed.some(preset => sameAsymptoteDefaults(preset.defaults, settings.asymptote))) {
      listed.push({ id: 'saved:defaults', name: 'Saved defaults', defaults: settings.asymptote, builtin: true })
    }
    return listed
  }
  function defaultId(listed: ListedAsymptotePreset[]) {
    return getSettings().defaultAsymptotePresetId ?? listed.find(preset => sameAsymptoteDefaults(preset.defaults, getSettings().asymptote))!.id
  }
  function selectOptions(select: HTMLSelectElement, entries: { id: string; name: string }[], selected: string) {
    select.replaceChildren(...entries.map(entry => {
      const option = root.ownerDocument.createElement('option'); option.value = entry.id; option.textContent = entry.name; return option
    }))
    select.value = selected
  }
  function save(edit: (preset: Settings['customAsymptotePresets'][number]) => void) {
    const next: Settings = structuredClone(getSettings())
    const preset = next.customAsymptotePresets.find(entry => entry.id === selectedId)
    if (!preset) return false
    edit(preset)
    if (next.defaultAsymptotePresetId === preset.id) next.asymptote = structuredClone(preset.defaults)
    return commit(next)
  }
  const dimensions = bindExportDimensions(root, () => style, () => getSettings().appearance,
    (input, min, max) => {
      const value = Number(input.value)
      const valid = !!input.value.trim() && Number.isFinite(value) && value >= min && value <= max
      input.setAttribute('aria-invalid', String(!valid))
      if (valid) return value
      message(`Enter a value from ${min} to ${max}.`, true)
    }, () => { save(preset => { preset.defaults.style = structuredClone(style) }) }, signal)

  function render(checkboxesOnly = false) {
    if (checkboxesOnly) return
    const listed = presets()
    if (!listed.some(preset => preset.id === selectedId)) selectedId = defaultId(listed)
    const selected = listed.find(preset => preset.id === selectedId)!
    selectOptions(library, listed, selectedId); selectOptions(fresh, listed, defaultId(listed))
    name.value = selected.name
    name.readOnly = selected.builtin; fields.disabled = selected.builtin
    fields.title = selected.builtin ? 'Clone this preset to edit a copy.' : ''
    create.disabled = clone.disabled = getSettings().customAsymptotePresets.length >= 100
    for (const input of root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-asymptote-default]')) {
      const value = input.dataset.asymptoteDefault!.split('.').reduce((value, key) => (value as Record<string, unknown>)[key], selected.defaults as unknown)
      if (input.type === 'checkbox') (input as HTMLInputElement).checked = !!value
      else input.value = String(value)
      if (input.dataset.asymptoteDefault === 'sizeCm') input.disabled = selected.defaults.sizing === 'fit'
    }
    style = structuredClone(selected.defaults.style)
    dimensions.render()
    const canvas = listPresets(getSettings().customPresets)
    const match = canvas.find(entry => style.appearance && sameAppearance(entry.appearance, style.appearance))
    selectOptions(appearance, [...(!match ? [{ id: '', name: 'Saved appearance' }] : []), ...canvas], match?.id ?? '')
  }
  function edit(field: HTMLInputElement, complete: boolean): boolean {
    if (!field.dataset.asymptoteDefault) return false
    if (fields.disabled) return true
    if (field.type === 'number' && !field.value.trim()) { message('Enter a numeric value.', true); if (complete) render(); return true }
    const accepted = save(preset => {
      const keys = field.dataset.asymptoteDefault!.split('.'), key = keys.pop()!
      const target = keys.reduce((value, key) => value[key] as Record<string, unknown>, preset.defaults as unknown as Record<string, unknown>)
      target[key] = field.type === 'checkbox' ? field.checked : field.type === 'number' ? Number(field.value) : field.value
    })
    if (accepted) style = structuredClone(presets().find(preset => preset.id === selectedId)!.defaults.style)
    if (field.dataset.asymptoteDefault === 'sizing' || !accepted && complete) render()
    return true
  }
  library.addEventListener('change', () => { selectedId = library.value; render() }, { signal })
  fresh.addEventListener('change', () => {
    const selected = presets().find(entry => entry.id === fresh.value)
    if (!selected) return
    const next: Settings = structuredClone(getSettings())
    next.asymptote = structuredClone(selected.defaults)
    next.defaultAsymptotePresetId = selected.id === 'saved:defaults' ? undefined : selected.id
    if (commit(next)) render()
  }, { signal })
  appearance.addEventListener('change', () => {
    const selected = listPresets(getSettings().customPresets).find(entry => entry.id === appearance.value)
    if (!selected || fields.disabled) return
    if (save(preset => {
      preset.defaults.style.presetId = selected.id
      preset.defaults.style.appearance = { ...selected.appearance }
    })) render()
  }, { signal })
  function copy(baseName: string) {
    if (create.disabled) return
    const next = structuredClone(getSettings()), listed = presets()
    const selected = listed.find(preset => preset.id === selectedId)!
    let label = baseName
    for (let index = 2; listed.some(preset => preset.name.toLowerCase() === label.toLowerCase()); index++) {
      const suffix = ` ${index}`; label = `${baseName.slice(0, 80 - suffix.length)}${suffix}`
    }
    const id = `custom:${crypto.randomUUID()}`, defaults = structuredClone(selected.defaults)
    defaults.style.appearance ??= { ...getSettings().appearance }
    next.customAsymptotePresets.push({ id, name: label, defaults })
    if (commit(next)) { selectedId = id; render(); name.focus(); name.select() }
  }
  create.addEventListener('click', () => copy('New preset'), { signal })
  clone.addEventListener('click', () => copy(`${presets().find(entry => entry.id === selectedId)!.name.slice(0, 73)} (copy)`), { signal })
  function rename(complete: boolean) {
    const label = name.value.trim()
    if (!label || presets().some(preset => preset.id !== selectedId && preset.name.toLowerCase() === label.toLowerCase())) {
      message(label ? 'A preset with that name already exists.' : 'Enter a preset name.', true)
      if (complete) render()
      return
    }
    if (save(preset => { preset.name = label }) && complete) render()
  }
  name.addEventListener('input', () => rename(false), { signal })
  name.addEventListener('change', () => rename(true), { signal })
  name.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); name.blur() }
    if (event.key === 'Escape') { event.preventDefault(); render(); name.blur() }
  }, { signal })
  return { render, edit }
}
