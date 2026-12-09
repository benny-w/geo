/* Settings form presentation; preferences and validation live in settings/model. */
import { createAsymptoteDefaultsUI } from './asymptote'
import { createAppearanceSettings, type ProjectAppearanceActions } from './appearance'
import { createToolbarSettings } from './toolbar'
import { createAliasSettings } from './aliases'
import { defaultSettings, getSettings, updateSettings, validateSettings, saveSettings, subscribeSettings } from '../../settings/model'
import { createSettingsSearch } from './search'
import { createShortcutSettings } from './shortcuts'
import { functionTooltip } from '../../settings/toolbar'
import { shortcutAltModifier, shortcutModifier } from '../shortcut-labels'
import { createActionDialog } from '../action-dialog'
import { numericInputValue } from '../numeric-input'

export function createSettingsUI(root: HTMLElement, projects: ProjectAppearanceActions) {
  const dialog = root.querySelector<HTMLDialogElement>('#settings-dialog')!
  const toggle = root.querySelector<HTMLButtonElement>('.settings-open')!
  const doc = root.ownerDocument
  const events = new AbortController()
  const options = { signal: events.signal }
  const status = dialog.querySelector<HTMLOutputElement>('.settings-status')!
  let download: string | undefined
  let welcomeDone: (() => void) | undefined
  const search = createSettingsSearch(dialog, activateTab)
  const actionDialog = createActionDialog(root)

  function clearWelcome() {
    welcomeDone = undefined
    dialog.classList.remove('is-welcome')
    dialog.querySelector<HTMLElement>('.settings-welcome')!.hidden = true
    dialog.querySelector<HTMLElement>('.settings-welcome-continue')!.hidden = true
  }
  function message(text: string, error = false) {
    status.textContent = text
    status.classList.toggle('is-error', error)
  }
  function persist() {
    let saved = false
    try { saved = saveSettings(window.localStorage) } catch { /* Storage can be blocked. */ }
    message(saved ? 'Saved in this browser · All projects' : 'Applied for this session. Browser storage unavailable.', !saved)
  }
  function commit(next: ReturnType<typeof defaultSettings>) {
    if (!updateSettings(next)) { message('Invalid setting. Check values and shortcut conflicts.', true); return false }
    persist()
    return true
  }
  const appearance = createAppearanceSettings(dialog.querySelector('[data-settings-section="appearance"]')!, projects, commit, message, actionDialog.confirm)
  const asymptote = createAsymptoteDefaultsUI(dialog.querySelector('[data-settings-section="asymptote"]')!, commit, message, events.signal, () => getSettings().appearance, actionDialog.confirm)
  const toolbar = createToolbarSettings(dialog.querySelector('[data-settings-section="toolbar"]')!, commit, actionDialog.confirm)
  const aliases = createAliasSettings(dialog.querySelector('[data-settings-section="aliases"]')!, commit, message)

  const shortcuts = createShortcutSettings(dialog.querySelector('[data-settings-section="shortcuts"]')!, commit, message, actionDialog.confirm)

  function renderFields(checkboxesOnly = false) {
    const settings = getSettings()
    asymptote.render(checkboxesOnly)
    for (const field of dialog.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-setting]')) {
      if (checkboxesOnly && field.type !== 'checkbox') continue
      const [section, key] = field.dataset.setting!.split('.')
      const value = (settings[section as 'appearance'] as unknown as Record<string, unknown>)[key]
      if (field.type === 'checkbox') (field as HTMLInputElement).checked = value as boolean
      else field.value = String(value)
    }
  }
  const unsubscribe = subscribeSettings(() => renderFields(true))

  function render() {
    for (const label of dialog.querySelectorAll<HTMLElement>('[data-shortcut-modifier]')) label.textContent = shortcutModifier()
    for (const label of dialog.querySelectorAll<HTMLElement>('[data-shortcut-alt]')) label.textContent = shortcutAltModifier()
    for (const name of dialog.querySelectorAll<HTMLElement>('[data-function-help]')) {
      name.dataset.tooltip = functionTooltip(name.dataset.functionHelp!)
      name.setAttribute('aria-description', name.dataset.tooltip)
    }
    renderFields()
    appearance.render()
    toolbar.render()
    shortcuts.render(); aliases.render()
  }

  function edit(event: Event, complete: boolean) {
    const field = event.target as HTMLInputElement
    if (asymptote.edit(field, complete)) return
    if (!field.dataset.setting) return
    const [section, key] = field.dataset.setting.split('.')
    const next = structuredClone(getSettings())
    const target = next[section as 'appearance'] as unknown as Record<string, unknown>
    const numeric = field.type === 'number' ? numericInputValue(field) : undefined
    target[key] = field.type === 'checkbox' ? field.checked : field.type === 'number' ? numeric : field.value
    if (field.type === 'number' && numeric === undefined) {
      message('Enter a numeric value.', true)
      if (complete) {
        field.value = String((getSettings()[section as 'appearance'] as unknown as Record<string, unknown>)[key])
        field.setAttribute('aria-invalid', 'false')
      }
      return
    }
    const accepted = commit(next)
    field.setAttribute('aria-invalid', String(!accepted))
    if (!accepted && complete) {
      field.value = String((getSettings()[section as 'appearance'] as unknown as Record<string, unknown>)[key])
      field.setAttribute('aria-invalid', 'false')
    }
  }
  dialog.addEventListener('input', event => edit(event, false), options)
  dialog.addEventListener('change', event => edit(event, true), options)
  toggle.addEventListener('click', () => { render(); dialog.showModal() }, options)
  dialog.querySelector('.settings-close')!.addEventListener('click', () => dialog.close(), options)
  dialog.addEventListener('keydown', event => { event.stopPropagation() }, options)
  dialog.addEventListener('close', () => {
    actionDialog.close(false)
    appearance.closeColors()
    if (welcomeDone) {
      const done = welcomeDone
      clearWelcome()
      done()
    } else toggle.focus()
  }, options)
  dialog.querySelector('.settings-welcome-continue')!.addEventListener('click', () => dialog.close(), options)
  function activateTab(name: string) {
    appearance.closeColors()
    for (const item of dialog.querySelectorAll<HTMLElement>('[data-settings-tab]')) item.setAttribute('aria-pressed', String(item.dataset.settingsTab === name))
    for (const section of dialog.querySelectorAll<HTMLElement>('[data-settings-section]')) section.hidden = section.dataset.settingsSection !== name
    dialog.querySelector('.settings-content')!.scrollTop = 0
    if (name === 'appearance') appearance.render()
    if (name === 'asymptote') asymptote.render()
    if (name === 'search') { search.render(); search.focus() }
  }
  for (const tab of dialog.querySelectorAll<HTMLButtonElement>('[data-settings-tab]')) {
    tab.addEventListener('click', () => activateTab(tab.dataset.settingsTab!), options)
  }
  const reset = dialog.querySelector<HTMLButtonElement>('.settings-reset')!
  reset.addEventListener('click', async () => {
    if (!await actionDialog.confirm({ title: 'Reset settings', message: 'Reset all settings and delete custom presets?', action: 'Reset all' }, reset) || events.signal.aborted) return
    commit(defaultSettings()); render()
  }, options)
  const file = dialog.querySelector<HTMLInputElement>('.settings-file')!
  dialog.querySelector('.settings-import')!.addEventListener('click', () => file.click(), options)
  file.addEventListener('change', async () => {
    const selected = file.files?.[0]; file.value = ''
    if (!selected) return
    try {
      if (selected.size > 1_000_000) throw new Error('Settings file is too large.')
      const data = JSON.parse(await selected.text())
      const next = data.version === 1 ? validateSettings(data.settings) : undefined
      if (!next) throw new Error('Invalid settings file.')
      if (!events.signal.aborted) { commit(next); render() }
    } catch (error) { if (!events.signal.aborted) message(error instanceof Error ? error.message : 'Import failed.', true) }
  }, options)
  dialog.querySelector('.settings-export')!.addEventListener('click', () => {
    if (download) URL.revokeObjectURL(download)
    download = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, settings: getSettings() }, null, 2)], { type: 'application/json' }))
    const link = doc.createElement('a'); link.href = download; link.download = 'settings.json'; link.click()
  }, options)
  return {
    welcome(done: () => void) {
      welcomeDone = done
      render(); activateTab('appearance')
      dialog.classList.add('is-welcome')
      dialog.querySelector<HTMLElement>('.settings-welcome')!.hidden = false
      dialog.querySelector<HTMLElement>('.settings-welcome-continue')!.hidden = false
      dialog.showModal()
    },
    dispose() { clearWelcome(); actionDialog.dispose(); search.dispose(); unsubscribe(); appearance.dispose(); toolbar.dispose(); aliases.dispose(); shortcuts.dispose(); events.abort(); dialog.close(); if (download) URL.revokeObjectURL(download) } }
}
