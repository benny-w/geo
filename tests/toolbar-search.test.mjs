/* Tool search selects canvas modes and command forms through the shared toolbar. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture, toolSearchFixture } from './helpers/editor-fixture.mjs'
import { browserFixture, emit } from './helpers/app-fixture.mjs'
const { createToolbar } = await import(moduleUrl('src/ui/toolbar/index.ts'))
const { defaultSettings, updateSettings } = await import(moduleUrl('src/settings/model.ts'))
const searchKey = (extra = {}) => ({ key: 'k', code: 'KeyK', ctrlKey: true, ...extra })

test('the search field precedes its results dropdown and a divider separates image insertion', () => {
 const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
 assert.ok(html.indexOf('class="tool-search-input"') < html.indexOf('id="tool-search-popup"'))
 assert.doesNotMatch(html, /tool-search-toggle/)
 assert.match(html, /class="toolbar-divider"[^>]*role="separator"[\s\S]*?class="image-insert"/)
})
function pressSearch(doc, extra) {
 const event = Object.assign(new Event('keydown', { cancelable: true }), searchKey(extra))
 doc.dispatchEvent(event)
 return event
}

function setup(t, sections) {
 let toolbar
 t.after(() => toolbar?.dispose())
 const browser = browserFixture(t), fixture = editorFixture(), doc = fixture.panel.ownerDocument
 const settings = defaultSettings()
 if (sections) settings.toolbar = sections
 updateSettings(settings); t.after(() => updateSettings(defaultSettings()))
 const { root, toggle, popup, input, results, empty } = toolSearchFixture(fixture.toolbar)
 const image = doc.createElement('button'); image.className = 'image-insert'
 fixture.toolbar.append(image)
 const modes = [], commands = []
 toolbar = createToolbar(fixture.toolbar, (mode, keyboard, persistent) => modes.push({ mode, keyboard, persistent }),
  (command, anchor, persistent) => commands.push({ command, anchor, persistent }))
 const query = value => { input.value = value; emit(input, 'input') }
 return { ...fixture, ...browser, doc, settings, root, toggle, popup, input, results, empty, image, modes, commands, toolbar, query,
  get items() { return results.children.map(row => row.firstElementChild) } }
}

test('focus and typing open inline search results, and Escape preserves the editable query', t => {
 const f = setup(t)
 assert.equal(f.root.contains(f.input), true)
 assert.equal(f.popup.contains(f.input), false)
 emit(f.input, 'focus')
 assert.equal(f.popup.hidden, false)
 f.query('orthocenter')
 emit(f.doc, 'keydown', { key: 'Escape' })
 assert.equal(f.popup.hidden, true)
 assert.equal(f.input.value, 'orthocenter')
 f.query('Incenter')
 assert.equal(f.popup.hidden, false)
 assert.ok(f.items.some(item => item.textContent === 'Incenter'))
 emit(f.input, 'keydown', { key: 'Enter', isComposing: true })
 assert.deepEqual(f.commands, [])
})

test('compact search opens the existing field in the popup and returns to the visible search button', t => {
 const f = setup(t)
 const compact = f.root.querySelector('.tool-search-compact')
 compact.offsetWidth = 36
 emit(compact, 'click')
 assert.equal(f.popup.contains(f.input), true)
 assert.equal(f.doc.activeElement, f.input)
 f.query('orthocenter')
 emit(f.doc, 'keydown', { key: 'Escape' })
 assert.equal(f.popup.contains(f.input), false)
 assert.equal(f.doc.activeElement, compact)
 assert.equal(f.input.value, 'orthocenter')
 pressSearch(f.doc)
 emit(f.input, 'keydown', { key: 'Enter' })
 assert.equal(f.commands.at(-1).anchor, compact)
 assert.equal(f.popup.hidden, true)
})

test('pointer dropdown opening keeps tooltips off tools until hovered, while keyboard opening focuses a tool', t => {
 const f = setup(t)
 const toggle = f.toggles[1], menu = f.menus[1], item = menu.children[0]
 assert.equal(item.focused, undefined)
 emit(toggle, 'click', { detail: 1 })
 assert.equal(menu.hidden, false)
 assert.equal(item.focused, undefined, 'pointer opening must not focus a tooltip-bearing menu item')
 emit(toggle, 'click', { detail: 1 })
 assert.equal(menu.hidden, true)
 emit(toggle, 'click', { detail: 0 })
 assert.equal(item.focused, true, 'keyboard activation retains menu focus')
 item.focused = false
 emit(toggle, 'keydown', { key: 'ArrowDown' })
 assert.equal(item.focused, true)
})

test('search filters names and commands case-insensitively and selects the existing canvas tool', t => {
 const f = setup(t)
 assert.equal(f.popup.hidden, true)
 emit(f.toggle, 'click')
 assert.equal(f.popup.hidden, false)
 assert.equal(f.toggle.attributes['aria-expanded'], 'true')
 assert.equal(f.input.focused, true)
 f.query('  PERPENDICULAR BISECTOR  ')
 assert.deepEqual(f.items.map(item => item.textContent), ['Perpendicular bisector'])
 emit(f.items[0], 'click')
 assert.deepEqual(f.modes, [{ mode: 'perpendicularBisector', keyboard: false, persistent: false }])
 assert.equal(f.popup.hidden, true)
 assert.equal(f.tools.perpendicular.attributes['aria-label'], 'Perpendicular bisector')
 assert.equal(f.tools.perpendicular.attributes['aria-pressed'], 'true')
 emit(f.toggle, 'click'); f.query('PerpendicularLine')
 assert.deepEqual(f.items.map(item => item.textContent), ['Perpendicular line'])
 f.query('no matching construction')
 assert.equal(f.items.length, 0)
 assert.equal(f.empty.hidden, false)
 emit(f.input, 'keydown', { key: 'Enter' })
 assert.equal(f.popup.hidden, false)
 assert.equal(f.modes.length, 1)
})

test('search accesses tools and command forms even with every construction panel hidden', t => {
 const f = setup(t, [])
 emit(f.toggle, 'click'); f.query('orthocenter')
 emit(f.items[0], 'click')
 assert.deepEqual(f.commands, [{ command: 'Orthocenter', anchor: f.toggle, persistent: false }])
 assert.equal(f.popup.hidden, true)
 emit(f.toggle, 'click'); f.query('segment with given length')
 emit(f.input, 'keydown', { key: 'Enter' })
 assert.deepEqual(f.modes, [{ mode: 'segmentLength', keyboard: true, persistent: false }])
 assert.equal(f.popup.hidden, true)
})

test('tool search excludes the fixed Select mode', t => {
 const f = setup(t)
 f.query('Select')
 assert.equal(f.items.some(item => item.dataset.tool === 'pointer'), false)
 assert.equal(f.tools.pointer.attributes['aria-label'], 'Select')
})

test('intersection search lists one Intersect tool and a distinct list command', t => {
 const f = setup(t)
 emit(f.toggle, 'click'); f.query('Intersect')
 assert.deepEqual(f.items.map(item => item.textContent), ['Intersect', 'Intersect list', 'Is intersecting', 'Residual intersect list'])
 emit(f.items[0], 'click')
 assert.deepEqual(f.modes, [{ mode: 'intersect', keyboard: false, persistent: false }])
})

test('tangent search offers selector tools and omits tangent list commands', t => {
 const f = setup(t)
 for (const query of ['TangentList', 'InternalTangentList', 'ExternalTangentList']) {
  f.query(query)
  assert.equal(f.items.length, 0, query)
 }
 f.query('Tangent')
 const ids = f.items.map(item => item.dataset.tool)
 for (const id of ['tangent', 'command:InternalTangent', 'command:ExternalTangent']) assert.ok(ids.includes(id), id)
 assert.equal(ids.some(id => id.endsWith('TangentList')), false)
})

for (const inBar of [false, true]) test(`shortcuts repeat only construction bar tools with bar membership ${inBar}`, t => {
 const f = setup(t, [{ name: 'Tools', buttons: inBar ? ['point', 'command:Graph'] : ['pointer'] }])
 f.settings.shortcuts = [{ keys: 'Mod+Alt+p', tool: 'point' }, { keys: 'Mod+Alt+g', tool: 'command:Graph' }]
 updateSettings(f.settings)
 for (const key of ['p', 'g']) emit(f.doc, 'keydown', { key, ctrlKey: true, altKey: true })
 assert.deepEqual(f.modes, [{ mode: 'point', keyboard: true, persistent: inBar }])
 assert.equal(f.commands[0].command, 'Graph')
 assert.equal(f.commands[0].persistent, inBar)
})

for (const [platform, modifier, aria] of [['MacIntel', '⌘', 'Meta'], ['Win32', 'Ctrl', 'Control']]) {
 test(`search help shows current default and custom shortcuts on ${platform}`, t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { platform } })
  t.after(() => previous ? Object.defineProperty(globalThis, 'navigator', previous) : delete globalThis.navigator)
  const f = setup(t, [])
  const alt = platform === 'MacIntel' ? 'Option' : 'Alt'
  f.query('Restrict')
  const help = () => f.results.firstElementChild.querySelector('.settings-help')
  assert.ok(help().dataset.tooltip.startsWith(`Restrict (${alt}+r)\n`))
  assert.equal(f.items[0].attributes['aria-keyshortcuts'], 'Alt+r')
  f.settings.shortcuts = [{ keys: 'Mod+Shift+r', tool: 'command:Restrict' }, { keys: 'f2', tool: 'command:Restrict' }]
  updateSettings(f.settings)
  assert.equal(f.popup.hidden, false)
  assert.equal(f.input.value, 'Restrict')
  assert.ok(help().dataset.tooltip.startsWith(`Restrict (${modifier}+Shift+r, f2)\n`))
  assert.equal(help().attributes['aria-description'], help().dataset.tooltip)
  assert.equal(f.items[0].attributes['aria-keyshortcuts'], `${aria}+Shift+r f2`)
  f.settings.shortcuts = []
  updateSettings(f.settings)
  assert.ok(help().dataset.tooltip.startsWith('Restrict\n'))
  assert.equal(f.items[0].attributes['aria-keyshortcuts'], '')
  f.toolbar.dispose()
  const row = f.results.firstElementChild
  f.settings.shortcuts = [{ keys: 'f3', tool: 'command:Restrict' }]
  updateSettings(f.settings)
  assert.equal(f.results.firstElementChild, row)
 })

 test(`search shortcut opens and focuses search from the editor and canvas on ${platform}`, t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { platform } })
  t.after(() => previous ? Object.defineProperty(globalThis, 'navigator', previous) : delete globalThis.navigator)
  const f = setup(t, [])
  const keys = platform === 'MacIntel' ? { ctrlKey: false, metaKey: true } : {}
  assert.equal(f.toggle.dataset.tooltip, `Search tools (${modifier}+K)`)
  assert.equal(f.input.placeholder, `Search tools (${modifier}+K)`)
  assert.equal(f.toggle.attributes['aria-keyshortcuts'], `${aria}+K`)
  const editor = f.panel.querySelector('textarea'), canvas = f.doc.createElement('canvas')
  editor.value = 'A=(1,2)'; editor.tag = 'textarea'
  f.input.focus = () => { f.doc.activeElement = f.input }
  f.input.closest = () => f.popup
  for (const origin of [editor, canvas]) {
   f.doc.activeElement = origin
   assert.equal(pressSearch(f.doc, keys).defaultPrevented, true)
   assert.equal(f.popup.hidden, false)
   assert.equal(f.doc.activeElement, f.input)
   assert.equal(f.toggle.attributes['aria-expanded'], 'true')
   f.query('orthocenter')
   assert.equal(pressSearch(f.doc, keys).defaultPrevented, true)
   assert.equal(f.popup.hidden, false, 'shortcut keeps search open')
   assert.equal(f.input.value, 'orthocenter', 'refocusing preserves the query')
   emit(f.doc, 'keydown', { key: 'Escape' })
   assert.equal(f.popup.hidden, true)
  }
  assert.equal(editor.value, 'A=(1,2)')
  assert.deepEqual(f.modes, [])
  assert.deepEqual(f.commands, [])
 })
}

test('search shortcut closes construction menus and leaves unrelated or protected keys untouched', t => {
 const f = setup(t)
 for (const extra of [{ ctrlKey: false }, { key: 'f', code: 'KeyF' }, { altKey: true }, { shiftKey: true },
  { metaKey: true }, { repeat: true }, { isComposing: true }, { getModifierState: key => key === 'AltGraph' }]) {
  assert.equal(pressSearch(f.doc, extra).defaultPrevented, false)
  assert.equal(f.popup.hidden, true)
 }
 const handled = Object.assign(new Event('keydown', { cancelable: true }), searchKey())
 handled.preventDefault(); f.doc.dispatchEvent(handled)
 assert.equal(f.popup.hidden, true)
 const modalInput = f.doc.createElement('input')
 modalInput.closest = () => ({})
 f.doc.activeElement = modalInput
 assert.equal(pressSearch(f.doc).defaultPrevented, false)
 assert.equal(f.popup.hidden, true)
 f.doc.activeElement = null
 f.panel.toolbar.closest = () => ({})
 assert.equal(pressSearch(f.doc).defaultPrevented, false)
 assert.equal(f.popup.hidden, true)
 f.panel.toolbar.closest = () => null
 emit(f.toggles[1], 'click')
 assert.equal(f.menus[1].hidden, false)
 assert.equal(pressSearch(f.doc, { code: '' }).defaultPrevented, true)
 assert.equal(f.popup.hidden, false)
 assert.equal(f.menus[1].hidden, true)
})

test('every search result has separate help that leaves the tool and search unchanged', t => {
 const f = setup(t)
 emit(f.toggle, 'click')
 for (const row of f.results.children) {
  const choice = row.firstElementChild, help = row.querySelector('.settings-help')
  assert.equal(choice.querySelector('button'), null)
  assert.equal(choice.dataset.tooltip, undefined)
  assert.equal(row.dataset.tooltip, undefined)
  assert.equal(help.type, 'button')
  assert.ok(help.dataset.tooltip.length > 20)
  assert.equal(help.attributes['aria-label'], `Help for ${choice.textContent}`)
  assert.equal(help.attributes['aria-description'], help.dataset.tooltip)
  emit(help, 'click')
 }
 assert.deepEqual(f.modes, [])
 assert.deepEqual(f.commands, [])
 assert.equal(f.popup.hidden, false)
 f.query('Orthocenter')
 const help = f.results.firstElementChild.querySelector('.settings-help')
 assert.match(help.dataset.tooltip, /intersection.*altitudes/)
 emit(f.input, 'keydown', { key: 'Enter' })
 assert.equal(f.commands[0].command, 'Orthocenter')
})

test('search supports keyboard navigation, Escape, outside focus/click, scroll, and resize', t => {
 const f = setup(t)
 f.toggle.rect = { left: 500, top: 4, bottom: 42 }
 f.popup.offsetWidth = 280; f.popup.offsetHeight = 330
 emit(f.toggle, 'click'); f.query('circle')
 assert.equal(f.popup.style.top, '46px')
 assert.equal(f.popup.style.left, '500px')
 emit(f.input, 'keydown', { key: 'ArrowDown' })
 assert.equal(f.items[0].focused, true)
 emit(f.items[0], 'keydown', { key: 'ArrowDown' })
 assert.equal(f.items[1].focused, true)
 emit(f.items[1], 'keydown', { key: 'End' })
 assert.equal(f.items.at(-1).focused, true)
 emit(f.input, 'keydown', { key: 'ArrowUp' })
 assert.equal(f.items.at(-1).focused, true)
 emit(f.doc, 'keydown', { key: 'Escape' })
 assert.equal(f.popup.hidden, true)
 assert.equal(f.toggle.focused, true)
 assert.equal(f.toggle.attributes['aria-expanded'], 'false')
 for (const [target, event] of [[f.doc, 'pointerdown'], [f.doc, 'focusin'], [f.panel.toolbar, 'scroll'], [f.window, 'resize']]) {
  emit(f.toggle, 'click')
  assert.equal(f.input.value, 'circle')
  assert.equal(f.empty.hidden, true)
  emit(target, event)
  assert.equal(f.popup.hidden, true, event)
 }
 emit(f.toggle, 'click'); emit(f.toggle, 'click')
 assert.equal(f.popup.hidden, false, 'clicking the inline field keeps its results open')
})

test('search and construction menus close one another and survive customized layouts in order', t => {
 const f = setup(t)
 emit(f.toggles[1], 'click')
 assert.equal(f.menus[1].hidden, false)
 emit(f.toggle, 'click')
 assert.equal(f.menus[1].hidden, true)
 emit(f.toggles[1], 'click')
 assert.equal(f.popup.hidden, true)
 emit(f.toggle, 'click')
 f.settings.toolbar = [{ name: 'Drawing', buttons: ['point', 'line'] }]
 updateSettings(f.settings)
 assert.equal(f.popup.hidden, true)
 assert.deepEqual(f.panel.toolbar.children.slice(-2), [f.root, f.image])
 emit(f.toggle, 'click'); f.query('line')
 const line = f.items.find(item => item.dataset.tool === 'line')
 emit(line, 'click')
 assert.equal(f.modes.at(-1).mode, 'line')
 assert.equal(f.panel.toolbar.querySelector('.tool-primary').attributes['aria-label'], 'Line')
})

test('search respects inversion mode and removes popup and result listeners on disposal', t => {
 const f = setup(t)
 let inversion = true
 f.panel.toolbar.closest = () => inversion ? {} : null
 emit(f.toggle, 'click')
 assert.equal(f.popup.hidden, true)
 inversion = false
 emit(f.toggle, 'click'); f.query('orthocenter')
 const result = f.items[0]
 inversion = true; emit(result, 'click')
 assert.deepEqual(f.commands, [])
 inversion = false
 f.toolbar.dispose()
 assert.equal(f.popup.hidden, true)
 assert.equal(pressSearch(f.doc).defaultPrevented, false)
 emit(f.toggle, 'click'); emit(result, 'click')
 assert.equal(f.popup.hidden, true)
 assert.deepEqual(f.commands, [])
})

test('readable command names and source spellings find the same tool', t => {
 const f = setup(t)
 emit(f.toggle, 'click')
 for (const query of ['Radical axis', 'RadicalAxis']) {
  f.query(query)
  assert.deepEqual(f.items.map(item => item.textContent), ['Radical axis'])
 }
 f.query('Inverse Hyperbolic Sine')
 assert.deepEqual(f.items.map(item => item.textContent), [])
 f.query('Arcsinh')
 assert.deepEqual(f.items.map(item => item.textContent), [])
})
