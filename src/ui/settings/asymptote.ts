/* Edit browser-wide export defaults using the wizard's dimension controls. */
import { getSettings, type Settings } from '../../settings/model'
import { defaultAsymptoteDefaults } from '../../settings/asymptote'
import { listPresets } from '../../settings/presets'
import { bindExportDimensions } from '../asymptote/dimensions'

export function createAsymptoteDefaultsUI(root: HTMLElement, commit: (next: Settings) => boolean,
  message: (text: string, error?: boolean) => void, signal: AbortSignal) {
  let style = structuredClone(getSettings().asymptote.style)
  const preset = root.querySelector<HTMLSelectElement>('.settings-asymptote-preset')
  const dimensions = bindExportDimensions(root, () => style, () => getSettings().appearance,
    (input, min, max) => {
      const value = Number(input.value)
      const valid = !!input.value.trim() && Number.isFinite(value) && value >= min && value <= max
      input.setAttribute('aria-invalid', String(!valid))
      if (valid) return value
      message(`Enter a value from ${min} to ${max}.`, true)
    }, () => {
      const next = structuredClone(getSettings())
      next.asymptote.style = style
      commit(next)
    }, signal)

  function render(checkboxesOnly = false) {
    const defaults = getSettings().asymptote
    for (const input of root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-asymptote-default]')) {
      if (checkboxesOnly && input.type !== 'checkbox') continue
      const value = input.dataset.asymptoteDefault!.split('.').reduce((value, key) => (value as Record<string, unknown>)[key], defaults as unknown)
      if (input.type === 'checkbox') (input as HTMLInputElement).checked = !!value
      else input.value = String(value)
      if (input.dataset.asymptoteDefault === 'sizeCm') input.disabled = defaults.sizing === 'fit'
    }
    if (checkboxesOnly) return
    style = structuredClone(defaults.style)
    dimensions.render()
    if (preset) {
      preset.replaceChildren(...[{ id: '', name: 'Project appearance' }, ...listPresets(getSettings().customPresets)].map(entry => {
        const option = root.ownerDocument.createElement('option'); option.value = entry.id; option.textContent = entry.name; return option
      }))
      preset.value = style.presetId ?? ''
    }
  }
  function edit(field: HTMLInputElement, complete: boolean): boolean {
    if (!field.dataset.asymptoteDefault) return false
    const next = structuredClone(getSettings())
    const keys = field.dataset.asymptoteDefault.split('.'), key = keys.pop()!
    const target = keys.reduce((value, key) => value[key] as Record<string, unknown>, next.asymptote as unknown as Record<string, unknown>)
    target[key] = field.type === 'checkbox' ? field.checked : field.type === 'number' ? Number(field.value) : field.value
    if (field.type === 'number' && !field.value.trim()) { message('Enter a numeric value.', true); if (complete) render(); return true }
    if (!commit(next)) { if (complete) render(); return true }
    style = structuredClone(getSettings().asymptote.style)
    if (field.dataset.asymptoteDefault === 'sizing') render()
    return true
  }
  preset?.addEventListener('change', () => {
    const selected = listPresets(getSettings().customPresets).find(entry => entry.id === preset.value)
    const next = structuredClone(getSettings())
    next.asymptote.style.presetId = selected?.id
    next.asymptote.style.appearance = selected ? { ...selected.appearance } : undefined
    if (commit(next)) render()
  }, { signal })
  root.querySelector('.settings-asymptote-reset')?.addEventListener('click', () => {
    commit({ ...structuredClone(getSettings()), asymptote: defaultAsymptoteDefaults() }); render()
  }, { signal })
  return { render, edit }
}
