/* Presents panel ordering, repeatable tool placement, and the command catalog. */
import { getSettings, type Settings } from '../../settings/model'
import type { ConfirmAction } from '../action-dialog'
import { defaultToolbar, toolbarButton, menuToolbarButtons, type ToolbarButton, type ToolbarSection } from '../../settings/toolbar'
import { createHelpButton } from '../tooltip'

export function createToolbarSettings(root: HTMLElement, commit: (next: Settings) => boolean, confirmAction?: ConfirmAction) {
  const doc = root.ownerDocument
  const events = new AbortController(), options = { signal: events.signal }
  let rowEvents = new AbortController(), availableEvents = new AbortController()
  const list = root.querySelector<HTMLSelectElement>('.settings-toolbar-list')!
  const name = root.querySelector<HTMLInputElement>('.settings-toolbar-name')!
  const buttons = root.querySelector<HTMLElement>('.settings-toolbar-buttons')!
  const available = root.querySelector<HTMLElement>('.settings-toolbar-available')!
  const search = root.querySelector<HTMLInputElement>('.settings-toolbar-search')!
  const addSection = root.querySelector<HTMLButtonElement>('.settings-toolbar-section-add')!
  const removeSection = root.querySelector<HTMLButtonElement>('.settings-toolbar-section-remove')!
  const sectionUp = root.querySelector<HTMLButtonElement>('.settings-toolbar-section-up')!
  const sectionDown = root.querySelector<HTMLButtonElement>('.settings-toolbar-section-down')!
  let selected = 0

  function change(edit: (sections: ToolbarSection[]) => void, focus?: string) {
    const next: Settings = structuredClone(getSettings())
    edit(next.toolbar)
    if (commit(next)) render(focus)
  }
  function action(text: string, label: string, run: () => void, signal: AbortSignal, disabled = false) {
    const button = doc.createElement('button'); button.type = 'button'; button.textContent = text
    button.setAttribute('aria-label', label); button.disabled = disabled
    button.addEventListener('click', run, { signal })
    return button
  }
  function toolLabel(tool: ToolbarButton, row: HTMLElement) {
    const image = doc.createElement('img'); image.src = tool.icon; image.alt = ''; image.draggable = false
    const label = doc.createElement('span'); label.textContent = tool.label
    row.append(image, label)
  }
  function toolRow(tool: ToolbarButton) {
    const row = doc.createElement('div'); row.className = 'settings-toolbar-button'
    toolLabel(tool, row)
    row.append(createHelpButton(doc, tool.label, tool.description))
    return row
  }

  function renderAvailable() {
    availableEvents.abort(); availableEvents = new AbortController()
    const sections = getSettings().toolbar
    const included = new Set(sections[selected]?.buttons ?? [])
    const query = search.value.trim().toLowerCase()
    const tools = menuToolbarButtons.filter(tool => !included.has(tool.id) && `${tool.label} ${tool.command ?? ''}`.toLowerCase().includes(query))
    available.replaceChildren(...tools.map(tool => {
      const row = doc.createElement('div'); row.className = 'settings-toolbar-button'
      const add = doc.createElement('button'); add.type = 'button'; add.className = 'settings-toolbar-add'
      toolLabel(tool, add)
      add.setAttribute('aria-label', `Add ${tool.label}`)
      add.addEventListener('click', () => change(sections => {
        if (!sections.length) { sections.push({ name: 'Section 1', buttons: [] }); selected = 0 }
        sections[selected].buttons.push(tool.id)
      }, `placed:${tool.id}`), { signal: availableEvents.signal })
      row.append(add, createHelpButton(doc, tool.label, tool.description))
      return row
    }))
    if (!tools.length) available.textContent = query ? 'No matching tools.' : 'All tools are included.'
  }

  function render(focus?: string) {
    rowEvents.abort(); rowEvents = new AbortController()
    const sections = getSettings().toolbar
    selected = Math.max(0, Math.min(selected, sections.length - 1))
    list.replaceChildren(...sections.map((section, index) => {
      const option = doc.createElement('option'); option.value = String(index)
      option.textContent = `${index + 1}. ${section.name} (${section.buttons.length})`
      return option
    }))
    list.value = String(selected)
    const section = sections[selected]
    name.disabled = !section; name.value = section?.name ?? ''
    removeSection.disabled = !section
    sectionUp.disabled = !section || selected === 0
    sectionDown.disabled = !section || selected === sections.length - 1
    addSection.disabled = sections.length >= menuToolbarButtons.length
    buttons.replaceChildren(...(section?.buttons ?? []).flatMap((id, index) => {
      if (!menuToolbarButtons.some(tool => tool.id === id)) return []
      const tool = toolbarButton(id)!, row = toolRow(tool)
      row.tabIndex = -1; row.setAttribute('data-toolbar-focus', `placed:${id}`)
      const controls = doc.createElement('div'); controls.className = 'settings-toolbar-actions'
      const up = action('↑', `Move ${tool.label} up`, () => change(sections => {
        const items = sections[selected].buttons
        ;[items[index - 1], items[index]] = [items[index], items[index - 1]]
      }, `placed:${id}`), rowEvents.signal, index === 0)
      const down = action('↓', `Move ${tool.label} down`, () => change(sections => {
        const items = sections[selected].buttons
        ;[items[index], items[index + 1]] = [items[index + 1], items[index]]
      }, `down:${id}`), rowEvents.signal, index === section.buttons.length - 1)
      down.setAttribute('data-toolbar-focus', `down:${id}`)
      const destination = doc.createElement('select'); destination.setAttribute('aria-label', `Section for ${tool.label}`)
      sections.forEach((section, i) => {
        const option = doc.createElement('option'); option.value = String(i); option.textContent = `${i + 1}. ${section.name}`
        destination.append(option)
      })
      destination.value = String(selected)
      destination.hidden = true
      const move = action('Move', `Move ${tool.label} to another section`, () => {
        destination.hidden = !destination.hidden
        move.setAttribute('aria-expanded', String(!destination.hidden))
        if (!destination.hidden) {
          destination.focus()
          try { destination.showPicker?.() } catch { /* The focused select remains keyboard accessible. */ }
        }
      }, rowEvents.signal, sections.length < 2)
      move.setAttribute('aria-expanded', 'false')
      destination.addEventListener('change', () => change(sections => {
        sections[selected].buttons.splice(index, 1)
        const target = sections[Number(destination.value)].buttons
        if (!target.includes(id)) target.push(id)
      }, 'sections'), { signal: rowEvents.signal })
      controls.append(up, down, move, destination, action('Remove', `Remove ${tool.label}`, () => change(sections => {
        sections[selected].buttons.splice(index, 1)
      }, 'search'), rowEvents.signal))
      row.append(controls)
      return [row]
    }))
    if (!section?.buttons.length) buttons.textContent = section ? 'No buttons in this section.' : 'No sections.'
    renderAvailable()
    if (focus === 'sections') list.focus()
    else if (focus === 'search') search.focus()
    else if (focus) root.querySelector<HTMLElement>(`[data-toolbar-focus="${focus}"]`)?.focus()
  }

  list.addEventListener('change', () => { selected = Number(list.value); render('sections') }, options)
  function rename(complete: boolean) {
    const label = name.value.trim(), next: Settings = structuredClone(getSettings())
    const section = next.toolbar[selected]
    if (!section) return
    if (label && label !== section.name) {
      section.name = label
      if (commit(next)) list.children[selected].textContent = `${selected + 1}. ${label} (${section.buttons.length})`
    }
    if (complete) name.value = getSettings().toolbar[selected]?.name ?? ''
  }
  name.addEventListener('input', () => rename(false), options)
  name.addEventListener('change', () => rename(true), options)
  search.addEventListener('input', renderAvailable, options)
  addSection.addEventListener('click', () => {
    change(sections => { selected = sections.length; sections.push({ name: `Section ${selected + 1}`, buttons: [] }) })
    name.focus()
  }, options)
  removeSection.addEventListener('click', () => change(sections => { sections.splice(selected, 1) }, 'sections'), options)
  function moveSection(delta: number) {
    change(sections => {
      const next = selected + delta
      ;[sections[selected], sections[next]] = [sections[next], sections[selected]]
      selected = next
    }, 'sections')
  }
  sectionUp.addEventListener('click', () => moveSection(-1), options)
  sectionDown.addEventListener('click', () => moveSection(1), options)
  const reset = root.querySelector<HTMLButtonElement>('.settings-toolbar-reset')!
  reset.addEventListener('click', async () => {
    if (confirmAction && !await confirmAction({ title: 'Restore toolbar', message: 'Replace your toolbar with the default layout?', action: 'Restore' }, reset)) return
    if (events.signal.aborted) return
    const next: Settings = structuredClone(getSettings()); next.toolbar = defaultToolbar(); selected = 0
    if (commit(next)) render('sections')
  }, options)
  return { render: () => render(), dispose() { events.abort(); rowEvents.abort(); availableEvents.abort() } }
}
