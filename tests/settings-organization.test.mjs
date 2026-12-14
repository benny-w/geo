/* Settings search navigation, first-visit persistence, menu filtering, and grouped actions. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'
import { attributeApp, browserFixture, canvasFixture, emit, pointApp } from './helpers/app-fixture.mjs'
const { needsStyleChoice, rememberStyleChoice } = await import(moduleUrl('src/settings/onboarding.ts'))
const { defaultSettings, getSettings, updateSettings, validateSettings, settingsStorageKey } = await import(moduleUrl('src/settings/model.ts'))
const { createSettingsSearch } = await import(moduleUrl('src/ui/settings/search.ts'))
const { menuToolbarButtons } = await import(moduleUrl('src/settings/toolbar.ts'))
const { functionSuggestions } = await import(moduleUrl('src/language/suggestions.ts'))
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createToolbar } = await import(moduleUrl('src/ui/toolbar/index.ts'))
const { actionShortcutTargets } = await import(moduleUrl('src/settings/shortcuts.ts'))

function preferences(t) { updateSettings(defaultSettings()); t.after(() => updateSettings(defaultSettings())) }

test('first-visit choice defaults to Sketch and survives preference resets; existing users skip it', t => {
 preferences(t)
 const saved = new Map(), storage = { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) }
 assert.equal(needsStyleChoice(storage, false), true)
 assert.equal(needsStyleChoice(storage, true), false)
 rememberStyleChoice(storage); updateSettings(defaultSettings())
 assert.equal(needsStyleChoice(storage, false), false)
 saved.clear(); saved.set(settingsStorageKey, '{}')
 assert.equal(needsStyleChoice(storage, false), false)
 const blocked = { getItem() { throw Error('blocked') }, setItem() { throw Error('blocked') } }
 assert.equal(needsStyleChoice(blocked, false), true)
 assert.doesNotThrow(() => rememberStyleChoice(blocked))
})

test('settings search finds controls across sections, navigates and focuses, and releases old results', () => {
 const doc = editorFixture().panel.ownerDocument, dialog = doc.createElement('div')
 const input = doc.createElement('input'); input.value = ''; input.className = 'settings-search'
 const results = doc.createElement('div'); results.className = 'settings-search-results'
 dialog.append(input, results)
 function section(id, title, label) {
  const root = doc.createElement('section'); root.dataset.settingsSection = id; root.setAttribute('aria-label', title)
  const heading = doc.createElement('h2'); heading.textContent = title
  const row = doc.createElement('label'); row.textContent = label
  const control = doc.createElement('input'); control.value = ''; row.append(control); root.append(heading, row)
  root.querySelectorAll = () => [row]
  const query = row.querySelector.bind(row)
  row.querySelector = selector => selector === 'input, select' ? control : query(selector)
  return { root, row, control }
 }
 const navigation = section('navigation', 'Navigation', 'Zoom speed')
 const display = section('display', 'Labels & display', 'Allow label dragging')
 dialog.querySelectorAll = () => [navigation.root, display.root]
 const opened = [], ui = createSettingsSearch(dialog, tab => opened.push(tab))
 ui.render(); assert.equal(results.children.length, 2)
 input.value = 'label dragging'; emit(input, 'input')
 assert.equal(results.children.length, 1)
 const stale = results.firstElementChild
 emit(stale, 'click'); assert.deepEqual(opened, ['display']); assert.equal(doc.activeElement, display.control)
 input.value = 'navigation zoom'; emit(input, 'input')
 emit(stale, 'click'); assert.deepEqual(opened, ['display'])
 emit(results.firstElementChild, 'click'); assert.deepEqual(opened, ['display', 'navigation'])
 input.value = 'missing setting'; emit(input, 'input'); assert.equal(results.textContent, 'No matching settings.')
 ui.dispose(); input.value = ''; emit(input, 'input'); assert.equal(results.children.length, 0)
})

test('all hyperbolic functions and their custom aliases stay typable while hidden from menus and completion', t => {
 preferences(t)
 const next = defaultSettings(); next.aliases = { Hyperbolic: 'Sinh' }; updateSettings(next)
 for (const name of ['Sinh','Cosh','Tanh','Sech','Csch','Coth','Arcsinh','Arccosh','Arctanh','Arcsech','Arccsch','Arccoth']) {
  assert.equal(menuToolbarButtons.some(tool => tool.command === name), false)
  assert.equal((functionSuggestions(name.slice(0, -1), name.length - 1)?.names ?? []).includes(name), false)
 }
 assert.equal(functionSuggestions('Hyperb', 6)?.names.includes('Hyperbolic') ?? false, false)
 assert.deepEqual(runProgram('a=Sinh(0)\nb=Hyperbolic(0)\nc=Arcsinh(0)').errors, [])
})

test('action shortcuts dispatch, remain editable, protect typing and dialogs, and dispose cleanly', t => {
 preferences(t); browserFixture(t)
 const f = editorFixture(), doc = f.input.ownerDocument, actions = []
 const toolbar = createToolbar(f.toolbar, () => {}, () => {}, id => actions.push(id))
 for (const target of actionShortcutTargets) {
  const binding = getSettings().shortcuts.find(item => item.tool === target.id)
  assert.ok(binding)
 }
 doc.activeElement = doc.createElement('canvas')
 emit(doc, 'keydown', { key: 'w', shiftKey: true })
 assert.deepEqual(actions, ['configuration'])
 const next = structuredClone(getSettings())
 next.shortcuts = next.shortcuts.filter(item => item.tool !== 'action:configuration')
 next.shortcuts.push({ keys: 'j', tool: 'action:configuration' }); assert.equal(updateSettings(next), true)
 assert.equal(validateSettings(next).shortcuts.at(-1).tool, 'action:configuration')
 emit(doc, 'keydown', { key: 'w', shiftKey: true }); emit(doc, 'keydown', { key: 'j' })
 assert.equal(actions.length, 2)
 for (const field of [f.input, doc.createElement('input'), { closest: () => ({}) }]) {
  doc.activeElement = field; emit(doc, 'keydown', { key: 'j' })
 }
 assert.equal(actions.length, 2)
 toolbar.dispose(); doc.activeElement = undefined; emit(doc, 'keydown', { key: 'j' }); assert.equal(actions.length, 2)
})

test('label, visibility, extent and lock shortcuts apply to selections with undo and preserve source', t => {
 preferences(t)
 let stored
 const app = attributeApp(t, 'A=(0,0)\nB=(2,0)\ng=Line(A,B)', { getItem: () => null, setItem: (_, value) => { stored = JSON.parse(value) } })
 const doc = app.input.ownerDocument
 function key(letter, shiftKey = true) { app.canvas.focus(); emit(doc, 'keydown', { key: letter, shiftKey }) }
 function selected(rows) { rows.forEach((row, index) => emit(app.elements['.editor-line-numbers'].children[row - 1], 'click', { metaKey: index > 0 })) }
 selected([1,2]); key('l'); app.flush()
 assert.equal(new Map(stored.attributes.named).get('point:A').labelVisible, false)
 assert.equal(new Map(stored.attributes.named).get('point:B').labelVisible, false)
 app.undo(); app.flush(); assert.equal(new Map(stored.attributes.named).get('point:A').labelVisible, true)
 selected([1,2]); key('x'); app.flush(); assert.equal(new Map(stored.document.named).get('A').locked, true)
 assert.equal(new Map(stored.document.named).get('B').locked, true)
 // Locked points remain anchored when dragged; one undo restores both.
 const source = app.input.value; app.drag(500, 560); assert.equal(app.input.value, source)
 app.undo(); app.flush()
 selected([3]); key('r'); app.open(3); assert.equal(app.field('extent-outermost').checked, true)
 app.set('extent-arrows', false)
 key('r'); app.open(3); assert.equal(app.field('extent-outermost').checked, false)
 key('r'); app.open(3); assert.equal(app.field('extent-outermost').checked, true)
 assert.equal(app.field('extent-arrows').checked, false)
 key('h'); app.open(3); assert.equal(app.field('visible').checked, false)
 app.undo(); app.open(3); assert.equal(app.field('visible').checked, true)
 assert.equal(app.input.value, source)
})

test('the note shortcut creates an editable note and standard paste remains available', t => {
 preferences(t)
 const app = pointApp(t, 'A=(0,0)'), doc = app.input.ownerDocument
 app.browser.flush(); app.canvas.focus(); emit(doc, 'keydown', { key: 'o', shiftKey: true }); app.browser.flush()
 assert.equal(app.commentLayer.children.length, 1)
 assert.equal(doc.activeElement.tag, 'textarea')
 const event = Object.assign(new Event('keydown', { cancelable: true }), { key: 'v', metaKey: true })
 app.canvas.focus(); doc.dispatchEvent(event); assert.equal(event.defaultPrevented, false)
})

test('the welcome dialog offers a saved default style and opens Projects once after dismissal', async t => {
 preferences(t); const browser = browserFixture(t)
 const { createSettingsUI } = await import(moduleUrl('src/ui/settings/index.ts'))
 const doc = editorFixture().panel.ownerDocument
 const data = new Map(); browser.window.localStorage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) }
 function node() {
  const element = doc.createElement('div'), children = new Map(); element.value = ''
  element.querySelector = selector => {
   if (!children.has(selector)) {
    const child = selector === '.settings-style-preview canvas' ? canvasFixture().canvas : node()
    child.ownerDocument = doc; children.set(selector, child)
   }
   return children.get(selector)
  }
  element.querySelectorAll = () => []
  element.showModal = () => { element.open = true }
  element.close = () => { if (element.open) { element.open = false; emit(element, 'close') } }
  return element
 }
 const root = node(), dialog = root.querySelector('#settings-dialog')
 const ui = createSettingsUI(root, { current: () => undefined, apply: () => false, colorToolkit: () => undefined })
 t.after(() => ui.dispose())
 let projectsOpened = 0
 ui.welcome(() => { projectsOpened++; rememberStyleChoice(browser.window.localStorage) })
 assert.equal(dialog.open, true); assert.equal(dialog.classList.contains('is-welcome'), true)
 const appearance = dialog.querySelector('[data-settings-section="appearance"]')
 const choice = appearance.querySelector('.settings-style-new-default')
 assert.equal(choice.value, 'builtin:Sketch')
 choice.value = 'builtin:Olympiad'; emit(choice, 'change')
 assert.equal(getSettings().defaultPresetId, 'builtin:Olympiad')
 emit(dialog.querySelector('.settings-welcome-continue'), 'click')
 assert.equal(projectsOpened, 1); assert.equal(dialog.open, false)
 assert.equal(dialog.classList.contains('is-welcome'), false)
 assert.equal(needsStyleChoice(browser.window.localStorage, false), false)
 emit(dialog, 'close'); assert.equal(projectsOpened, 1)
 ui.welcome(() => projectsOpened++)
 ui.dispose(); assert.equal(projectsOpened, 1); assert.equal(dialog.classList.contains('is-welcome'), false)
})

test('rename and color shortcuts open the selected object controls and wizards open from their bindings', t => {
 preferences(t)
 const app = pointApp(t, 'A=(0,0)\nB=(2,0)\ng=Line(A,B)'), doc = app.input.ownerDocument
 app.canvas.setAttribute = () => {}; app.canvas.contains = target => target === app.canvas
 function key(key, shiftKey = false) { app.canvas.focus(); emit(doc, 'keydown', { key, shiftKey }) }
 emit(app.elements['.editor-line-numbers'].children[0], 'click')
 key('Enter')
 const form = app.canvasMenu.querySelector('.object-rename'), name = form.querySelector('.object-rename-name')
 assert.equal(form.hidden, false); assert.equal(doc.activeElement, name); assert.equal(name.value, 'A')
 name.value = 'P'; emit(form, 'submit')
 assert.match(app.input.value, /P=\(0,0\)/); assert.match(app.input.value, /Line\(P,B\)/)
 key('k', true)
 assert.equal(app.popup.hidden, false)
 assert.equal(app.popup.querySelector('.attributes-color-picker').hidden, false)
 assert.equal(doc.activeElement, app.popup.querySelector('.attributes-custom-color'))
 key('w', true); assert.equal(app.wizard.hidden, false)
 emit(app.wizardClose, 'click')
 key('e', true); assert.equal(app.asymptote.hidden, false)
})
