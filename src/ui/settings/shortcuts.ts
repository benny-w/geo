/* Searchable function bindings, key recording, conflict feedback, and removal. */
import { defaultShortcuts, normalizeShortcut, shortcutForEvent, shortcutProblem, shortcutTargets, standardShortcuts } from '../../settings/shortcuts'
import { formatShortcut } from '../shortcut-labels'
import { getSettings, type Settings } from '../../settings/model'
import type { ConfirmAction } from '../action-dialog'
import { createHelpButton } from '../tooltip'

export function createShortcutSettings(root: HTMLElement, commit: (next: Settings) => boolean,
  message: (text: string, error?: boolean) => void, confirmAction?: ConfirmAction) {
  const doc = root.ownerDocument
  const events = new AbortController(), options = { signal: events.signal }
  let rowEvents = new AbortController()
  const list = root.querySelector<HTMLElement>('.settings-shortcuts')!
  const search = root.querySelector<HTMLInputElement>('.settings-shortcut-search')!
  const pending = new Set<string>()
  let rows: { element: HTMLElement; text: string }[] = []
  let groups: { name: string; element: HTMLDetailsElement; rows: typeof rows }[] = []
  const expanded = new Set<string>()
  let filtering = false

  function rememberExpanded() {
    expanded.clear()
    for (const group of groups) if (group.element.open) expanded.add(group.name)
  }

  function filter() {
    const query = search.value.trim().toLowerCase()
    if (query && !filtering) rememberExpanded()
    rows.forEach(row => { row.element.hidden = !row.text.toLowerCase().includes(query) })
    for (const group of groups) {
      group.element.hidden = group.rows.every(row => row.element.hidden)
      if (query || filtering) group.element.open = query ? !group.element.hidden : expanded.has(group.name)
    }
    filtering = !!query
  }
  function render(focus?: string) {
    if (!filtering) rememberExpanded()
    rowEvents.abort(); rowEvents = new AbortController()
    const settings = getSettings()
    rows = shortcutTargets.map(target => {
      const row = doc.createElement('div'); row.className = 'settings-shortcut-row'
      const name = doc.createElement('span'); name.textContent = target.label
      name.append(createHelpButton(doc, target.label, target.description))
      const fields = doc.createElement('div'); fields.className = 'settings-shortcut-fields'
      const assigned = settings.shortcuts.flatMap((binding, index) => binding.tool === target.id ? [{ binding, index }] : [])
      const entries: { binding?: Settings['shortcuts'][number]; index?: number }[] = [...assigned]
      if (!entries.length || pending.has(target.id)) entries.push({})
      entries.forEach(({ binding, index }, position) => {
        const field = doc.createElement('div'); field.className = 'settings-shortcut-binding'
        const input = doc.createElement('input'); input.type = 'text'; input.spellcheck = false
        input.value = binding ? formatShortcut(binding.keys) : ''; input.placeholder = 'Set shortcut'
        input.setAttribute('aria-label', `Shortcut for ${target.label}`)
        const focusKey = `${target.id}:${position}`
        input.setAttribute('data-shortcut-focus', focusKey)
        function remove() {
          const next: Settings = structuredClone(getSettings())
          if (index !== undefined) next.shortcuts.splice(index, 1)
          pending.delete(target.id)
          if (index === undefined || commit(next)) render(`${target.id}:0`)
        }
        function save(value: string) {
          if (!value.trim()) { remove(); return }
          const keys = normalizeShortcut(value)
          const next: Settings = structuredClone(getSettings())
          const conflict = keys && next.shortcuts.find((item, i) => i !== index && item.keys === keys)
          if (!keys || conflict) {
            const owner = conflict && shortcutTargets.find(item => item.id === conflict.tool)?.label
            message(conflict ? `${formatShortcut(keys!)} is already assigned to ${owner}.` :
              `${formatShortcut(value)}: ${shortcutProblem(value)}`, true)
            input.value = binding ? formatShortcut(binding.keys) : ''; input.setAttribute('aria-invalid', 'true')
            return
          }
          if (index === undefined) next.shortcuts.push({ keys, tool: target.id })
          else next.shortcuts[index] = { keys, tool: target.id }
          if (commit(next)) { pending.delete(target.id); render(focusKey) }
        }
        input.addEventListener('keydown', event => {
          if (event.key === 'Tab' || event.isComposing || event.ctrlKey && event.metaKey || event.getModifierState?.('AltGraph') ||
            ['Control', 'Meta', 'Shift', 'Alt'].includes(event.key)) return
          if (event.key === 'Escape') { event.preventDefault(); pending.delete(target.id); render(`${target.id}:0`); return }
          if ((event.key === 'Backspace' || event.key === 'Delete') && !event.ctrlKey && !event.metaKey && !event.altKey) {
            event.preventDefault(); remove(); return
          }
          event.preventDefault()
          if (event.repeat) return
          save(shortcutForEvent(event) ?? event.key)
        }, { signal: rowEvents.signal })
        input.addEventListener('change', () => save(input.value), { signal: rowEvents.signal })
        field.append(input)
        if (binding || pending.has(target.id)) {
          const button = doc.createElement('button'); button.type = 'button'; button.textContent = '×'; button.className = 'settings-shortcut-remove ui-icon-button'
          button.setAttribute('aria-label', `Remove ${binding ? formatShortcut(binding.keys) : 'new shortcut'} for ${target.label}`)
          button.addEventListener('click', remove, { signal: rowEvents.signal }); field.append(button)
        }
        fields.append(field)
      })
      if (assigned.length && !pending.has(target.id)) {
        const add = doc.createElement('button'); add.type = 'button'; add.textContent = '+'; add.className = 'settings-shortcut-add ui-icon-button'
        add.setAttribute('aria-label', `Add shortcut for ${target.label}`)
        add.dataset.tooltip = `Add shortcut for ${target.label}`
        add.addEventListener('click', () => { pending.add(target.id); render(`${target.id}:${assigned.length}`) }, { signal: rowEvents.signal })
        fields.append(add)
      }
      row.append(name, fields)
      return { element: row, text: `${target.group} ${target.label} ${target.command ?? ''} ${assigned.map(item => formatShortcut(item.binding.keys)).join(' ')}` }
    })
    const elements: HTMLElement[] = []
    groups = []
    function category(name: string, members: typeof rows) {
      const element = doc.createElement('details'); element.className = 'settings-shortcut-group'
      element.open = expanded.has(name)
      const summary = doc.createElement('summary'); summary.textContent = name
      const content = doc.createElement('div'); content.className = 'settings-shortcut-group-rows'
      content.append(...members.map(row => row.element)); element.append(summary, content)
      groups.push({ name, element, rows: members }); elements.push(element)
    }
    for (const group of [...new Set(shortcutTargets.map(target => target.group))]) {
      category(group, rows.filter((_, index) => shortcutTargets[index].group === group))
    }
    for (const group of [...new Set(standardShortcuts.map(target => target.group))]) {
      const members: typeof rows = []
      for (const target of standardShortcuts.filter(target => target.group === group)) {
        const row = doc.createElement('div'); row.className = 'settings-shortcut-row'
        const label = doc.createElement('span'); label.textContent = target.label
        const keys = doc.createElement('kbd'); keys.textContent = target.keys.split(' / ').map(formatShortcut).join(' / ')
        row.append(label, keys)
        const entry = { element: row, text: `${group} ${target.label} ${keys.textContent}` }; rows.push(entry); members.push(entry)
      }
      category(group, members)
    }
    list.replaceChildren(...elements); filter()
    if (focus) root.querySelector<HTMLElement>(`[data-shortcut-focus="${focus}"]`)?.focus()
  }
  search.addEventListener('input', filter, options)
  const reset = root.querySelector<HTMLButtonElement>('.settings-shortcut-reset')!
  reset.addEventListener('click', async () => {
    if (confirmAction && !await confirmAction({ title: 'Restore shortcuts', message: 'Replace your shortcut bindings with the defaults?', action: 'Restore' }, reset)) return
    if (events.signal.aborted) return
    const next: Settings = structuredClone(getSettings()); next.shortcuts = defaultShortcuts.map(item => ({ ...item }))
    if (commit(next)) { pending.clear(); render() }
  }, options)
  return { render: () => { pending.clear(); render() }, dispose() { events.abort(); rowEvents.abort() } }
}
