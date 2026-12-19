/* Binds configurable split buttons, remembered choices, and keyboard menus. */
import { getSettings, subscribeSettings } from '../../settings/model'
import { isOtherTextInput, isShortcutDialog, isTextInput, shortcutForEvent } from '../../settings/shortcuts'
import { ariaShortcut, formatShortcut } from '../shortcut-labels'
import { defaultToolbar, menuToolbarButtons, selectMode, toolbarButton, type ToolbarButton } from '../../settings/toolbar'
import type { ToolMode } from '../../construction-tools'
import { placeAnchoredPopup } from '../popup'
import { navigateMenu } from '../menu-navigation'
import { createWizardMenu } from './wizards'
import { createToolSearch } from './search'
export type { ToolMode } from '../../construction-tools'

interface Panel {
  panel: HTMLElement
  tools: ToolbarButton[]
  current: ToolbarButton
  primary: HTMLButtonElement
  toggle: HTMLButtonElement
  menu: HTMLElement
  items: HTMLButtonElement[]
}

export function createToolbar(element: HTMLElement, onChange: (mode: ToolMode, keyboard?: boolean, persistent?: boolean) => void,
  onCommand: (command: string, anchor: HTMLElement, persistent: boolean) => void = () => {},
  onAction: (id: string) => void = () => {}) {
  const events = new AbortController(), options = { signal: events.signal }
  let panelEvents = new AbortController()
  let selected = 'pointer'
  let openPanel = -1
  let panels: Panel[] = []
  const doc = element.ownerDocument
  const selectButton = element.querySelector<HTMLButtonElement>('.select-mode')!

  function close() {
    search?.close()
    wizards?.close()
    openPanel = -1
    panels.forEach(({ menu, toggle }) => { menu.hidden = true; toggle.setAttribute('aria-expanded', 'false') })
  }

  function refresh() {
    const settings = getSettings()
    function describe(button: HTMLButtonElement, tool: ToolbarButton) {
      const bindings = settings.shortcuts.filter(binding => binding.tool === tool.id)
      const keys = bindings.map(binding => formatShortcut(binding.keys)).join(', ')
      const text = `${tool.label}${keys ? ` (${keys})` : ''}\n${tool.description}`
      button.title = ''
      button.dataset.tooltip = settings.canvas.tooltips ? text : ''
      button.setAttribute('aria-description', text)
      button.setAttribute('aria-keyshortcuts', bindings.map(binding => ariaShortcut(binding.keys)).join(' '))
    }
    selectButton.setAttribute('aria-pressed', String(selected === selectMode.id))
    describe(selectButton, selectMode)
    for (const entry of panels) {
      entry.primary.dataset.mode = entry.current.id
      entry.primary.setAttribute('aria-label', entry.current.label)
      entry.primary.querySelector('img')!.src = entry.current.icon
      entry.primary.setAttribute('aria-pressed', String(entry.current.id === selected))
      describe(entry.primary, entry.current)
      entry.items.forEach((item, i) => {
        item.setAttribute('role', 'menuitemradio')
        item.setAttribute('aria-checked', String(entry.tools[i].id === selected))
        const label = item.querySelector('span')
        if (label) label.textContent = entry.tools[i].label
        describe(item, entry.tools[i])
      })
    }
  }

  function choose(index: number, tool: ToolbarButton, keyboard = false, origin?: HTMLElement, persistent = true) {
    if (element.closest?.('.inversion-active')) return
    const entry = panels[index]
    entry.current = tool
    selected = tool.id
    refresh()
    close()
    if (tool.mode) onChange(tool.mode, keyboard, persistent)
    else if (tool.command) onCommand(tool.command, origin ?? entry.primary, persistent)
  }

  function activate(tool: ToolbarButton, keyboard: boolean, origin: HTMLElement, persistent = true) {
    if (element.closest?.('.inversion-active')) return
    const index = panels.findIndex(entry => entry.tools.some(item => item.id === tool.id))
    if (index >= 0) choose(index, tool, keyboard, origin, persistent)
    else {
      selected = tool.id
      refresh(); close()
      if (tool.mode) onChange(tool.mode, keyboard, false)
      else if (tool.command) onCommand(tool.command, origin, false)
    }
  }

  function open(index: number, focus = 0, keyboard = true) {
    if (element.closest?.('.inversion-active')) return
    close()
    const entry = panels[index]
    openPanel = index
    entry.menu.hidden = false
    entry.toggle.setAttribute('aria-expanded', 'true')
    placeAnchoredPopup(entry.menu, entry.panel)
    if (keyboard) entry.items[focus].focus()
  }

  function makePanel(index: number, tools: ToolbarButton[]): HTMLElement {
    const panel = doc.createElement('div'); panel.className = 'tool-panel'
    panel.setAttribute('data-panel', String(index))
    const primary = doc.createElement('button'); primary.type = 'button'; primary.className = 'tool-primary'
    const image = doc.createElement('img'); image.alt = ''; image.draggable = false
    primary.append(image)
    const toggle = doc.createElement('button'); toggle.type = 'button'; toggle.className = 'tool-toggle'
    const arrow = doc.createElement('span'); arrow.className = 'toolbar-menu-arrow'; arrow.textContent = '▾'
    arrow.setAttribute('aria-hidden', 'true')
    toggle.append(arrow)
    const menu = doc.createElement('div'); menu.className = 'tool-menu ui-popup ui-menu'; menu.id = `tool-menu-${index}`; menu.setAttribute('role', 'menu')
    for (const tool of tools) {
      const item = doc.createElement('button'); item.type = 'button'; item.setAttribute('data-choice', tool.id)
      item.setAttribute('role', 'menuitemradio')
      const icon = doc.createElement('img'); icon.src = tool.icon; icon.alt = ''; icon.draggable = false
      const label = doc.createElement('span'); label.textContent = tool.label
      item.append(icon, label); menu.append(item)
    }
    panel.append(primary, toggle, menu)
    return panel
  }

  function render(initial = false) {
    const remembered = new Map(panels.map(entry => [entry.current.id, entry.current]))
    close(); panelEvents.abort(); panelEvents = new AbortController()
    // Reuse the static default markup on startup; customized layouts are data-driven.
    const sections = getSettings().toolbar.map(section => ({ ...section, buttons: section.buttons.filter(id => menuToolbarButtons.some(tool => tool.id === id)) })).filter(section => section.buttons.length)
    const reuse = initial && JSON.stringify(getSettings().toolbar) === JSON.stringify(defaultToolbar())
    if (!reuse) {
      let old: HTMLElement | null
      while ((old = element.querySelector('.tool-panel'))) old.remove()
    }
    const anchor = Array.from(element.children).find(child => child !== selectButton) ?? null
    panels = sections.map((section, index) => {
      const tools = section.buttons.map(id => toolbarButton(id)!)
      const panel = reuse ? element.querySelector<HTMLElement>(`[data-panel="${index}"]`)! : makePanel(index, tools)
      if (!reuse) element.insertBefore(panel, anchor)
      return { panel, tools, current: tools.find(tool => tool.id === selected) ?? tools.find(tool => remembered.has(tool.id)) ?? tools[0],
        primary: panel.querySelector<HTMLButtonElement>('.tool-primary')!,
        toggle: panel.querySelector<HTMLButtonElement>('.tool-toggle')!,
        menu: panel.querySelector<HTMLElement>('.tool-menu')!,
        items: tools.map(tool => panel.querySelector<HTMLButtonElement>(`[data-choice="${tool.id}"]`)!) }
    })
    panels.forEach((entry, index) => {
      const section = sections[index]
      entry.toggle.hidden = entry.tools.length < 2
      entry.toggle.setAttribute('aria-label', `${section.name} menu`)
      entry.toggle.setAttribute('aria-haspopup', 'menu')
      entry.toggle.setAttribute('aria-controls', entry.menu.id || `tool-menu-${index}`)
      entry.menu.setAttribute('aria-label', section.name)
      const opts = { signal: panelEvents.signal }
      entry.primary.addEventListener('click', () => choose(index, entry.current), opts)
      entry.primary.addEventListener('keydown', event => {
        if (event.key === 'ArrowDown' && entry.tools.length > 1) { event.preventDefault(); open(index) }
      }, opts)
      entry.toggle.addEventListener('click', event => openPanel === index ? close() : open(index, 0, event.detail === 0), opts)
      entry.toggle.addEventListener('keydown', event => {
        if (event.key === 'ArrowDown') { event.preventDefault(); open(index) }
      }, opts)
      entry.items.forEach((item, i) => {
        item.addEventListener('click', () => {
          if (entry.tools[i].mode) entry.primary.focus()
          choose(index, entry.tools[i])
        }, opts)
        item.addEventListener('keydown', event => {
          navigateMenu(event, entry.items, item)
        }, opts)
      })
    })
    if (!panels.some(entry => entry.tools.some(tool => tool.id === selected)) && selected !== 'pointer') {
      selected = 'pointer'; onChange('pointer')
    }
    refresh(); close()
  }

  const wizards = createWizardMenu(element, close)
  const search = createToolSearch(element, (tool, keyboard, origin) => activate(tool, keyboard, origin, false), close)
  selectButton.addEventListener('click', () => activate(selectMode, false, selectButton), options)
  element.addEventListener('keydown', event => {
    // Keep native button activation ahead of the global Enter shortcut for Rename.
    if (event.key === 'Enter' && (event.target as HTMLElement).closest?.('button')) event.stopPropagation()
  }, options)
  doc.addEventListener('pointerdown', event => { if (!element.contains(event.target as Node)) close() }, options)
  doc.addEventListener('focusin', event => {
    if (openPanel < 0 || panels[openPanel].panel.contains(event.target as Node)) return
    close()
  }, options)
  doc.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || openPanel < 0) return
    event.preventDefault()
    const entry = panels[openPanel]
    close(); entry.primary.focus()
  }, options)
  doc.addEventListener('keydown', event => {
    if (element.closest?.('.inversion-active') || event.defaultPrevented ||
      isShortcutDialog(event.target) || isShortcutDialog(doc.activeElement) ||
      isOtherTextInput(event.target) || isOtherTextInput(doc.activeElement)) return
    const keys = shortcutForEvent(event)
    if ((isTextInput(event.target) || isTextInput(doc.activeElement)) && !keys?.startsWith('Mod+')) return
    const binding = getSettings().shortcuts.find(binding => binding.keys === keys)
    if (!binding) return
    if (binding.tool.startsWith('action:')) { event.preventDefault(); close(); onAction(binding.tool.slice(7)); return }
    const tool = binding.tool === selectMode.id ? selectMode : toolbarButton(binding.tool)
    if (!tool) return
    event.preventDefault()
    const origin = doc.activeElement as HTMLElement | null ?? element
    activate(tool, true, origin)
  }, options)
  const unsubscribe = subscribeSettings((next, previous) => {
    if (JSON.stringify(next.toolbar) !== JSON.stringify(previous.toolbar)) render()
    else refresh()
  })
  render(true)
  window.addEventListener('resize', close, options)
  element.addEventListener('scroll', close, options)
  return { select(id: string) { selected = id; refresh() }, dispose() { unsubscribe(); events.abort(); panelEvents.abort(); search?.dispose(); wizards?.dispose(); close() } }
}
