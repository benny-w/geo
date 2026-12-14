/* Preset library editing, independent project defaults, and the live style preview. */
import { appearancePresets, type AppearanceSettings } from '../../presentation/appearance-defaults'
import { getSettings, type Settings } from '../../settings/model'
import { listPresets, sameAppearance, type ListedPreset } from '../../settings/presets'
import { createStylePreview } from './preview'
import { createRecentColors, type RecentColors } from '../../presentation/recent-colors'
import { createColorControls } from '../attributes/colors'
import { setSelectOptions } from '../select-options'
import { presetNameError, uniquePresetName } from '../../settings/preset-library'
import type { ConfirmAction } from '../action-dialog'
import { numericInputValue } from '../numeric-input'

export interface ProjectAppearanceActions {
  current(): { name: string; appearance: AppearanceSettings; presetId?: string } | undefined
  apply(appearance: AppearanceSettings, presetId: string, allObjects?: boolean): boolean
  colorToolkit(): RecentColors | undefined
}

export function createAppearanceSettings(root: HTMLElement, projects: ProjectAppearanceActions,
  commit: (settings: Settings) => boolean, message: (text: string, error?: boolean) => void, confirmAction?: ConfirmAction) {
  const doc = root.ownerDocument
  const events = new AbortController(), options = { signal: events.signal }
  const find = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!
  const library = find<HTMLSelectElement>('.settings-style-list')
  const fresh = find<HTMLSelectElement>('.settings-style-new-default')
  const current = find<HTMLSelectElement>('.settings-style-project-default')
  const projectName = find<HTMLElement>('.settings-style-project-name')
  const name = find<HTMLInputElement>('.settings-style-name')
  const fields = find<HTMLFieldSetElement>('.settings-style-fields')
  const create = find<HTMLButtonElement>('.settings-style-create')
  const clone = find<HTMLButtonElement>('.settings-style-clone')
  const remove = find<HTMLButtonElement>('.settings-style-delete')
  const applyAll = find<HTMLButtonElement>('.settings-style-apply-all')
  const preview = createStylePreview(find<HTMLCanvasElement>('.settings-style-preview canvas'))
  const colorRoots = Array.from(fields.querySelectorAll<HTMLElement>('[data-appearance-color]'))
  const fallbackToolkit = createRecentColors()
  let toolkit: RecentColors | undefined
  let colorControls: { key: 'pointColor' | 'curveColor' | 'conicColor'; control: ReturnType<typeof createColorControls> }[] = []
  let selectedId = ''

  function draft(): Settings { return structuredClone(getSettings()) }
  function presets(): ListedPreset[] {
    const settings = getSettings(), listed = listPresets(settings.customPresets)
    if (!listed.some(preset => sameAppearance(preset.appearance, settings.appearance))) {
      listed.push({ id: 'default:custom', name: 'Custom defaults', appearance: settings.appearance, builtin: true })
    }
    return listed
  }
  function newDefaultId(listed: ListedPreset[]): string {
    return getSettings().defaultPresetId ?? listed.find(preset => sameAppearance(preset.appearance, getSettings().appearance))!.id
  }
  function renderDefaults(listed: ListedPreset[]) {
    setSelectOptions(fresh, listed, newDefaultId(listed))
    const project = projects.current()
    projectName.textContent = project?.name ?? 'No project open'
    projectName.dataset.tooltip = project?.name ?? ''
    applyAll.textContent = `Apply to all objects in ${project?.name ?? 'current project'}`
    current.disabled = !project
    if (!project) { setSelectOptions(current, [{ id: '', name: 'No project open' }], ''); return }
    const stored = project.presetId ? listed.find(preset => preset.id === project.presetId && sameAppearance(preset.appearance, project.appearance)) :
      listed.find(preset => sameAppearance(preset.appearance, project.appearance))
    setSelectOptions(current, stored ? listed : [{ id: 'project:saved', name: 'Saved project style' }, ...listed], stored?.id ?? 'project:saved')
  }
  function render(keepDraft = false) {
    const listed = presets()
    if (!listed.some(preset => preset.id === selectedId)) selectedId = newDefaultId(listed)
    const selected = listed.find(preset => preset.id === selectedId)!
    setSelectOptions(library, listed, selected.id)
    renderDefaults(listed)
    applyAll.disabled = !projects.current()
    if (!keepDraft || doc.activeElement !== name) { name.value = selected.name; name.setAttribute('aria-invalid', 'false') }
    remove.disabled = selected.builtin
    name.readOnly = selected.builtin
    fields.disabled = selected.builtin
    fields.dataset.tooltip = selected.builtin ? 'Choose Clone preset to customize a copy.' : ''
    create.disabled = clone.disabled = getSettings().customPresets.length >= 100
    for (const input of fields.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-appearance]')) {
      if (keepDraft && doc.activeElement === input) continue
      const key = input.dataset.appearance! as keyof AppearanceSettings
      if (input.type === 'checkbox') {
        (input as HTMLInputElement).checked = key === 'lineExtent' ? selected.appearance.lineExtent === 'outermost' : selected.appearance[key] as boolean
      } else input.value = String(selected.appearance[key])
      input.setAttribute('aria-invalid', 'false')
    }
    const nextToolkit = projects.colorToolkit() ?? fallbackToolkit
    if (toolkit !== nextToolkit) {
      for (const { control } of colorControls) control.dispose()
      toolkit = nextToolkit
      colorControls = colorRoots.map(root => {
        const key = root.dataset.appearanceColor as 'pointColor' | 'curveColor' | 'conicColor'
        return { key, control: createColorControls(root, nextToolkit, color => editColor(key, color)) }
      })
    }
    for (const { key, control } of colorControls) control.sync(selected.appearance[key], selected.builtin)
    preview.update(selected.appearance)
  }
  function editColor(key: 'pointColor' | 'curveColor' | 'conicColor', color: string) {
    if (fields.disabled) return
    const next = draft(), preset = next.customPresets.find(preset => preset.id === selectedId)
    if (!preset) return
    preset.appearance[key] = color
    if (next.defaultPresetId === preset.id) next.appearance = { ...preset.appearance }
    if (commit(next)) render(true)
  }
  library.addEventListener('change', () => { selectedId = library.value; render() }, options)
  applyAll.addEventListener('click', () => {
    if (applyAll.disabled) return
    const preset = presets().find(preset => preset.id === selectedId)!
    projects.apply(preset.appearance, preset.id, true)
    render()
    message(`Applied ${preset.name} to all objects in ${projects.current()?.name ?? 'current project'} · Undo available`)
  }, options)
  fresh.addEventListener('change', () => {
    const preset = presets().find(preset => preset.id === fresh.value)
    if (!preset) return
    const next = draft()
    next.appearance = { ...preset.appearance }
    next.defaultPresetId = preset.id === 'default:custom' ? undefined : preset.id
    if (commit(next)) { selectedId = preset.id; render() }
  }, options)
  current.addEventListener('change', () => {
    const preset = presets().find(preset => preset.id === current.value)
    if (!preset) return
    projects.apply(preset.appearance, preset.id)
    selectedId = preset.id
    render()
    message(`Applied defaults to ${projects.current()?.name ?? 'current project'} · Undo available`)
  }, options)
  function copySelected(baseName: string) {
    if (create.disabled) return
    const next = draft()
    const label = uniquePresetName(baseName, presets())
    const source = presets().find(preset => preset.id === selectedId)!
    const id = `custom:${crypto.randomUUID()}`
    next.customPresets.push({ id, name: label, appearance: { ...source.appearance } })
    if (root.closest?.('.is-welcome')) { next.defaultPresetId = id; next.appearance = { ...source.appearance } }
    if (commit(next)) { selectedId = id; render(); name.focus(); name.select() }
  }
  create.addEventListener('click', () => copySelected('New preset'), options)
  clone.addEventListener('click', () => {
    const source = presets().find(preset => preset.id === selectedId)!
    copySelected(`${source.name.slice(0, 73)} (copy)`)
  }, options)
  remove.addEventListener('click', async () => {
    if (remove.disabled) return
    const id = selectedId, selected = presets().find(preset => preset.id === id)
    if (!selected || selected.builtin) return
    if (confirmAction && !await confirmAction({ title: 'Delete preset', message: `Delete “${selected.name}”?`, action: 'Delete' }, remove)) return
    if (events.signal.aborted || selectedId !== id) return
    const next = draft()
    if (!next.customPresets.some(preset => preset.id === selectedId)) return
    if (newDefaultId(presets()) === selectedId) {
      next.appearance = { ...appearancePresets.Sketch }
      next.defaultPresetId = 'builtin:Sketch'
    }
    next.customPresets = next.customPresets.filter(preset => preset.id !== selectedId)
    if (commit(next)) { selectedId = ''; render() }
  }, options)
  name.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); name.blur() }
    if (event.key === 'Escape') { event.preventDefault(); render(); name.blur() }
  }, options)
  function rename(complete: boolean) {
    const next = draft(), preset = next.customPresets.find(preset => preset.id === selectedId)
    if (!preset) return
    const label = name.value.trim()
    const error = presetNameError(label, presets(), selectedId)
    name.setAttribute('aria-invalid', String(!!error))
    if (error) {
      message(error, true)
      if (complete) render()
      return
    }
    preset.name = label
    if (commit(next)) render(!complete)
  }
  name.addEventListener('input', () => rename(false), options)
  name.addEventListener('change', () => rename(true), options)
  function edit(event: Event, complete: boolean) {
    const input = event.target as HTMLInputElement
    if (!input.dataset.appearance || fields.disabled) return
    const next = draft(), preset = next.customPresets.find(preset => preset.id === selectedId)
    if (!preset) return
    const key = input.dataset.appearance as keyof AppearanceSettings
    const value = key === 'lineExtent' ? (input.checked ? 'outermost' : 'screen') :
      input.type === 'checkbox' ? input.checked : input.type === 'number' ?
      numericInputValue(input, input.min ? Number(input.min) : -Infinity, input.max ? Number(input.max) : Infinity) : input.value
    if (value === undefined) { if (complete) render(); return }
    if (preset.appearance[key] === value) return
    Object.assign(preset.appearance, { [key]: value })
    if (next.defaultPresetId === preset.id) next.appearance = { ...preset.appearance }
    const accepted = commit(next)
    input.setAttribute('aria-invalid', String(!accepted))
    if (accepted) render(!complete)
    else if (complete) render()
  }
  fields.addEventListener('input', event => edit(event, false), options)
  fields.addEventListener('change', event => edit(event, true), options)
  return { render, closeColors() { for (const { control } of colorControls) control.close() },
    dispose() { events.abort(); preview.dispose(); for (const { control } of colorControls) control.dispose() } }
}
