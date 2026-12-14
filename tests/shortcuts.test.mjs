/* Function-wide shortcut editing, portable modifiers, text focus, and dispatch. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture, assertEditorSource } from './helpers/editor-fixture.mjs'
import { browserFixture, emit, pointApp } from './helpers/app-fixture.mjs'
const { defaultSettings, getSettings, updateSettings, validateSettings, saveSettings, loadSettings } = await import(moduleUrl('src/settings/model.ts'))
const { defaultShortcuts, previousDefaultShortcuts, legacyDefaultShortcuts, normalizeShortcut, shortcutForEvent, shortcutProblem, shortcutTargets } = await import(moduleUrl('src/settings/shortcuts.ts'))
const { canonicalFunctionNames } = await import(moduleUrl('src/language/builtins.ts'))
const { createShortcutSettings } = await import(moduleUrl('src/ui/settings/shortcuts.ts'))
const { createToolbar } = await import(moduleUrl('src/ui/toolbar/index.ts'))
const { ariaShortcut, formatShortcut, usesCommandModifier } = await import(moduleUrl('src/ui/shortcut-labels.ts'))
function preferences(t) { updateSettings(defaultSettings()); t.after(() => updateSettings(defaultSettings())); return defaultSettings() }
const key = (letter, extra = {}) => ({ key: letter, code: `Key${letter.toUpperCase()}`, ctrlKey: true, altKey: true, ...extra })

 test('GUI commands are bindable and defaults use unique, valid portable command combinations', () => {
 const commands = new Set(shortcutTargets.map(target => target.command))
 for (const name of canonicalFunctionNames) {
  if (/^(?:arc)?(?:sin|cos|tan|sec|csc|cot)h$/i.test(name) || ['ApolloniusList', 'TangentList', 'InternalTangentList', 'ExternalTangentList'].includes(name)) assert.equal(commands.has(name), false)
  else assert.ok(commands.has(name), name)
 }
 assert.equal(shortcutTargets.some(target => target.command === 'Dist'), false)
 assert.equal(new Set(defaultShortcuts.map(binding => binding.keys)).size, defaultShortcuts.length)
 for (const binding of defaultShortcuts) {
  assert.ok(shortcutTargets.some(target => target.id === binding.tool))
  assert.equal(normalizeShortcut(binding.keys), binding.keys)
 }
 assert.equal(normalizeShortcut('Command+Shift+Alt+O'), 'Mod+Alt+Shift+o')
 assert.equal(normalizeShortcut('Ctrl/⌘+Alt+o'), 'Mod+Alt+o')
 assert.equal(normalizeShortcut('⌘+Option+p'), 'Mod+Alt+p')
 assert.equal(normalizeShortcut('Cmd+⌥+Shift+c'), 'Mod+Alt+Shift+c')
 for (const value of ['Ctrl+c','Cmd+z','Ctrl+v','Ctrl+Shift+z','Ctrl+t','Ctrl+k','Ctrl+l','Meta+Alt+i','Cmd+Alt+Shift+q','F5','Ctrl+Meta+Alt+p']) {
  assert.equal(normalizeShortcut(value), undefined, value)
 }
 for (const [value, expected] of [['Cmd+Shift+d','Mod+Shift+d'], ['Cmd+d','Mod+d'], ['Ctrl+r','Mod+r'],
  ['Shift+d','Shift+d'], ['Alt+d','Alt+d'], ['d','d'], ['1','1'], ['F2','f2']]) {
  assert.equal(normalizeShortcut(value), expected, value)
  assert.equal(shortcutProblem(value), undefined, value)
 }
 assert.equal(shortcutForEvent(key('p')), 'Mod+Alt+p')
 assert.equal(shortcutForEvent(key('π', { code: 'KeyP', ctrlKey: false, metaKey: true })), 'Mod+Alt+p')
 for (const extra of [{ isComposing: true }, { repeat: true }, { metaKey: true }, { getModifierState: value => value === 'AltGraph' }]) {
  assert.equal(shortcutForEvent(key('p', extra)), undefined)
 }
})

test('untouched old defaults migrate, customized bindings persist, and function bindings round-trip', t => {
 const next = preferences(t); next.shortcuts = legacyDefaultShortcuts.map(item => ({ ...item }))
 assert.deepEqual(validateSettings(next).shortcuts, defaultShortcuts)
 next.shortcuts = [{ keys: 'p', tool: 'point' }, { keys: 'Ctrl+Alt+o', tool: 'command:Orthocenter' }]
 assert.equal(updateSettings(next), true)
 assert.deepEqual(getSettings().shortcuts, [{ keys: 'p', tool: 'point' }, { keys: 'Mod+Alt+o', tool: 'command:Orthocenter' }])
 let data
 const storage = { getItem: () => data, setItem(key, value) { data = value } }
 saveSettings(storage); updateSettings(defaultSettings()); loadSettings(storage)
 assert.deepEqual(getSettings().shortcuts, [{ keys: 'p', tool: 'point' }, { keys: 'Mod+Alt+o', tool: 'command:Orthocenter' }])
 assert.equal(validateSettings({ ...next, shortcuts: [{ keys:'Ctrl+c',tool:'point' }] }), undefined)
 assert.equal(validateSettings({ ...next, shortcuts: [{ keys:'Ctrl+Alt+o',tool:'command:Unknown' }] }), undefined)
})

test('saved defaults gain the renaming wizard shortcut and users can remove it', t => {
 const next = preferences(t)
 next.shortcuts = defaultShortcuts.filter(binding => binding.tool !== 'action:renaming')
 loadSettings({ getItem: () => JSON.stringify({ version: 6, settings: next }) })
 assert.deepEqual(getSettings().shortcuts, defaultShortcuts)
 updateSettings(next)
 let saved
 saveSettings({ setItem: (_, value) => { saved = value } })
 updateSettings(defaultSettings())
 loadSettings({ getItem: () => saved })
 assert.deepEqual(getSettings().shortcuts, next.shortcuts)
})

test('saved defaults gain Restrict while custom bindings and deliberate removals survive reload', t => {
 const next = preferences(t)
 next.shortcuts = previousDefaultShortcuts.filter(binding => binding.tool !== 'command:Restrict')
 const restore = settings => loadSettings({ getItem: () => JSON.stringify({ version: 3, settings }) })
 restore(next)
 assert.deepEqual(getSettings().shortcuts, defaultShortcuts)
 next.shortcuts.push({ keys: 'Mod+Alt+r', tool: 'command:Rotate' })
 restore(next)
 assert.deepEqual(getSettings().shortcuts, next.shortcuts)
 next.shortcuts = defaultShortcuts.filter(binding => binding.tool !== 'command:Restrict')
 assert.equal(updateSettings(next), true)
 let saved
 saveSettings({ setItem: (_, value) => { saved = value } })
 updateSettings(defaultSettings())
 loadSettings({ getItem: () => saved })
 assert.deepEqual(getSettings().shortcuts, next.shortcuts)
})

test('the default Restrict shortcut works outside text and modified custom bindings work in the editor', t => {
 browserFixture(t); preferences(t)
 const f = editorFixture('A=(1,2)'), commands = []
 const toolbar = createToolbar(f.toolbar, () => {}, command => commands.push(command))
 t.after(() => toolbar.dispose())
 const doc = f.input.ownerDocument
 doc.activeElement = doc.createElement('canvas')
 emit(doc, 'keydown', { key: 'r', altKey: true })
 assert.deepEqual(commands, ['Restrict'])
 doc.activeElement = f.input
 emit(doc, 'keydown', { key: 'r', altKey: true })
 assert.equal(commands.length, 1)
 const next = structuredClone(getSettings()); next.shortcuts.push({ keys: 'Mod+Alt+r', tool: 'command:Restrict' }); updateSettings(next)
 for (const modifier of ['ctrlKey', 'metaKey']) emit(doc, 'keydown', { key: 'r', altKey: true, [modifier]: true })
 assert.deepEqual(commands, ['Restrict', 'Restrict', 'Restrict'])
 assert.equal(f.input.value, 'A=(1,2)')
})

function settingsFixture(t) {
 preferences(t)
 const doc = editorFixture().panel.ownerDocument, root = doc.createElement('div')
 const list = doc.createElement('div'); list.className = 'settings-shortcuts'
 const search = doc.createElement('input'); search.className = 'settings-shortcut-search'; search.value = ''
 const reset = doc.createElement('button'); reset.className = 'settings-shortcut-reset'
 root.append(list, search, reset)
 const messages = []
 let commits = 0
 const ui = createShortcutSettings(root, next => { commits++; return updateSettings(next) }, text => messages.push(text))
 t.after(() => ui.dispose()); ui.render()
 const field = (target, index = 0) => root.querySelector(`[data-shortcut-focus="${target}:${index}"]`)
 const control = label => root.querySelector(`[aria-label="${label}"]`)
 return { root, list, search, reset, messages, ui, field, control, commits: () => commits }
}

test('the searchable function list records multiple bindings, rejects conflicts, removes, resets, and cleans up', t => {
 const f = settingsFixture(t)
 assert.equal(f.list.descendants().filter(row => row.className === 'settings-shortcut-row' && row.querySelector('.settings-help')).length, shortcutTargets.length)
 for (const row of f.list.descendants().filter(row => row.className === 'settings-shortcut-row')) {
  const help = row.querySelector('.settings-help')
  if (!help) continue
  assert.ok(help.dataset.tooltip.length > 20)
  assert.equal(help.type, 'button')
  assert.equal(row.dataset.tooltip, undefined)
  emit(help, 'click')
 }
 assert.equal(f.commits(), 0)
 f.search.value = 'Orthocenter'; emit(f.search, 'input')
 assert.equal(f.list.descendants().filter(row => row.className === 'settings-shortcut-row' && !row.hidden).length, 1)
 emit(f.field('command:Orthocenter'), 'keydown', key('o'))
 assert.ok(getSettings().shortcuts.some(binding => binding.tool === 'command:Orthocenter' && binding.keys === 'Mod+Alt+o'))
 emit(f.field('command:Orthocenter'), 'keydown', { key: 'p' })
 assert.match(f.messages.at(-1), /already assigned to Point/)
 assert.equal(f.field('command:Orthocenter').value, formatShortcut('Mod+Alt+o'))
 emit(f.control('Add shortcut for Orthocenter'), 'click')
 emit(f.field('command:Orthocenter', 1), 'keydown', key('o', { shiftKey: true }))
 assert.equal(getSettings().shortcuts.filter(binding => binding.tool === 'command:Orthocenter').length, 2)
 emit(f.control(`Remove ${formatShortcut('Mod+Alt+o')} for Orthocenter`), 'click')
 assert.deepEqual(getSettings().shortcuts.filter(binding => binding.tool === 'command:Orthocenter'), [{ keys: 'Mod+Alt+Shift+o', tool: 'command:Orthocenter' }])
 emit(f.field('command:Orthocenter'), 'keydown', { key: 'Backspace' })
 assert.equal(getSettings().shortcuts.some(binding => binding.tool === 'command:Orthocenter'), false)
 emit(f.field('command:Orthocenter'), 'keydown', { key: 'Enter' })
 assert.match(f.messages.at(-1), /already assigned to Rename object/)
 emit(f.field('command:Orthocenter'), 'keydown', { key: 'u' })
 assert.ok(getSettings().shortcuts.some(binding => binding.tool === 'command:Orthocenter' && binding.keys === 'u'))
 emit(f.reset, 'click'); assert.deepEqual(getSettings().shortcuts, defaultShortcuts)
 const count = f.commits(); f.ui.dispose()
 emit(f.reset, 'click'); assert.equal(f.commits(), count)
})

test('platform detection prefers browser hints and falls back to legacy platform or user agent', () => {
 for (const info of [{ platform:'MacIntel' }, { platform:'MacPPC' }, { userAgentData:{platform:'macOS'},platform:'Win32' },
  { platform:'iPad' }, { platform:'iPhone' }, { userAgent:'Mozilla/5.0 (Macintosh)' }]) assert.equal(usesCommandModifier(info),true)
 for (const info of [{ platform:'Win32' }, { platform:'Linux x86_64' }, { userAgentData:{platform:'Windows'},platform:'MacIntel' },
  { userAgentData:{platform:''},platform:'Win32' }, {}]) assert.equal(usesCommandModifier(info),false)
})

test('recording accepts plain and formerly blocked keys and explains each rejected binding', t => {
 const f = settingsFixture(t)
 for (const [event, keys] of [
  [{ key:'D', code:'KeyD', metaKey:true, shiftKey:true }, 'Mod+Shift+d'],
  [{ key:'d', metaKey:true }, 'Mod+d'],
  [{ key:'j' }, 'j'], [{ key:'D', shiftKey:true }, 'Shift+d'],
  [{ key:'d', altKey:true }, 'Alt+d'], [{ key:'1' }, '1'], [{ key:'F3' }, 'f3'],
 ]) {
  emit(f.field('command:Orthocenter'), 'keydown', event)
  assert.deepEqual(getSettings().shortcuts.filter(binding => binding.tool === 'command:Orthocenter'),
   [{ keys, tool:'command:Orthocenter' }])
 }
 for (const [event, reason] of [
  [{ key:'c', metaKey:true }, /Copy/], [{ key:'z', ctrlKey:true }, /Undo/],
  [{ key:'k', metaKey:true }, /Search tools/],
  [{ key:'t', metaKey:true }, /browser tabs/], [{ key:'F5' }, /reloading/],
  [{ key:'i', metaKey:true, altKey:true }, /developer tools/],
  [{ key:'q', metaKey:true, altKey:true, shiftKey:true }, /logging out/],
  [{ key:'ArrowDown' }, /letter, digit, Enter, or F1/],
 ]) {
  const commits = f.commits()
  emit(f.field('command:Orthocenter'), 'keydown', event)
  assert.match(f.messages.at(-1), reason)
  assert.equal(f.commits(), commits)
  assert.equal(f.field('command:Orthocenter').value, 'f3')
  assert.equal(f.field('command:Orthocenter').attributes['aria-invalid'], 'true')
 }
 emit(f.field('command:Orthocenter'), 'keydown', { key:'j' })
 assert.equal(f.field('command:Orthocenter').attributes['aria-invalid'], undefined)
 const settings = getSettings()
 let data
 const storage = { getItem: () => data, setItem(key, value) { data = value } }
 saveSettings(storage); updateSettings(defaultSettings()); loadSettings(storage)
 assert.deepEqual(getSettings().shortcuts, settings.shortcuts)
})

test('plain, Shift, and Alt bindings activate only outside editable fields and dialogs', t => {
 browserFixture(t); const next = preferences(t), f = editorFixture(), chosen = []
 next.shortcuts = [{keys:'d',tool:'distance'}, {keys:'Shift+d',tool:'point'}, {keys:'Alt+d',tool:'line'}]
 assert.equal(updateSettings(next), true)
 const toolbar = createToolbar(f.toolbar, mode => chosen.push(mode)); t.after(() => toolbar.dispose())
 const doc = f.input.ownerDocument
 const events = [{key:'d'}, {key:'D',shiftKey:true}, {key:'d',altKey:true}]
 for (const field of [doc.createElement('textarea'), doc.createElement('input'), doc.createElement('select'),
  {isContentEditable:true}, {closest: () => ({})}]) {
  doc.activeElement = field
  for (const properties of events) {
   const event = Object.assign(new Event('keydown', {cancelable:true}), properties)
   doc.dispatchEvent(event)
   assert.equal(event.defaultPrevented, false)
  }
 }
 assert.deepEqual(chosen, [])
 doc.activeElement = doc.createElement('canvas')
 for (const properties of events) {
  const event = Object.assign(new Event('keydown', {cancelable:true}), properties)
  doc.dispatchEvent(event)
  assert.equal(event.defaultPrevented, true)
 }
 assert.deepEqual(chosen, ['distance','point','line'])
})

test('Command Shift D dispatches a tool and cancels the browser default even from the editor', t => {
 browserFixture(t); const next = preferences(t), f = editorFixture(), chosen = []
 next.shortcuts = [{keys:'Cmd+Shift+d',tool:'distance'}]; assert.equal(updateSettings(next), true)
 const toolbar = createToolbar(f.toolbar, mode => chosen.push(mode)); t.after(() => toolbar.dispose())
 const doc = f.input.ownerDocument; f.input.tag = 'textarea'; doc.activeElement = f.input
 for (const modifier of ['metaKey','ctrlKey']) {
  const event = Object.assign(new Event('keydown', {cancelable:true}), {key:'D',code:'KeyD',shiftKey:true,[modifier]:true})
  doc.dispatchEvent(event)
  assert.equal(event.defaultPrevented, true)
 }
 assert.deepEqual(chosen, ['distance','distance'])
})

for (const [platform, modifier, aria] of [['MacIntel','⌘','Meta'],['Win32','Ctrl','Control'],['Linux x86_64','Ctrl','Control']]) {
 test(`all bound tool tips and settings fields use the native modifier on ${platform}`, t => {
  const alt = platform === 'MacIntel' ? 'Option' : 'Alt'
  const previous = Object.getOwnPropertyDescriptor(globalThis,'navigator')
  Object.defineProperty(globalThis,'navigator',{ configurable:true,value:{platform} })
  t.after(() => previous ? Object.defineProperty(globalThis,'navigator',previous) : delete globalThis.navigator)
  browserFixture(t); const next=preferences(t), f=editorFixture()
  const toolbar=createToolbar(f.toolbar,()=>{});t.after(()=>toolbar.dispose())
  for (const binding of defaultShortcuts.filter(binding => !binding.tool.startsWith('action:'))) {
   const item=binding.tool === 'pointer' ? f.tools.pointer : f.toolbar.querySelector(`[data-choice="${binding.tool}"]`)
   assert.ok(item.dataset.tooltip.includes(binding.keys.replace('Mod+',`${modifier}+`).replace('Alt+',`${alt}+`)),binding.tool)
   assert.equal(item.attributes['aria-keyshortcuts'],binding.keys.replace('Mod+',`${aria}+`))
   assert.ok(!item.dataset.tooltip.includes('Ctrl/⌘'))
  }
  next.shortcuts.push({keys:'Mod+Alt+o',tool:'command:Orthocenter'})
  updateSettings(next)
  assert.match(f.toolbar.querySelector('[data-choice="command:Orthocenter"]').dataset.tooltip,
   new RegExp(`${modifier}\\+${alt}\\+o`))
  const form=settingsFixture(t)
  assert.equal(form.field('point').value,'p')
  assert.equal(form.field('command:Orthocenter').placeholder,'Set shortcut')
  assert.ok(form.control('Remove p for Point'))
  assert.equal(formatShortcut('Shift+x'),'Shift+x')
  assert.equal(ariaShortcut('Mod+Alt+p'),`${aria}+Alt+p`)
  assert.equal(getSettings().shortcuts.find(binding => binding.tool === 'line').keys, 'l')
 })
}

test('modified bindings work in text fields, legacy bare keys do not, and native/modal/composition events stay untouched', t => {
 browserFixture(t); const next = preferences(t), f = editorFixture('a=3'), chosen = []
 next.shortcuts.push({ keys: 'x', tool: 'line' }, {keys:'Mod+Alt+p',tool:'point'}); updateSettings(next)
 const toolbar = createToolbar(f.toolbar, (mode, keyboard) => chosen.push([mode, keyboard])); t.after(() => toolbar.dispose())
 const doc = f.input.ownerDocument; f.input.tag = 'textarea'; doc.activeElement = f.input
 emit(doc, 'keydown', key('p'))
 emit(doc, 'keydown', key('p', { ctrlKey:false,metaKey:true }))
 assert.deepEqual(chosen, [['point',true],['point',true]])
 emit(doc, 'keydown', { key: 'x' }); assert.equal(chosen.length, 2)
 for (const letter of ['a','c','v','x','z','y']) {
  const event = Object.assign(new Event('keydown',{cancelable:true}), {key:letter,ctrlKey:true})
  doc.dispatchEvent(event); assert.equal(event.defaultPrevented,false)
 }
 emit(doc, 'keydown', key('p', { isComposing:true })); emit(doc, 'keydown', key('p', {repeat:true}))
 f.input.closest = () => ({}); emit(doc, 'keydown', key('p')); assert.equal(chosen.length,2)
 f.input.closest = () => null
 const handled = Object.assign(new Event('keydown',{cancelable:true}),key('p'));handled.preventDefault();doc.dispatchEvent(handled)
 assert.equal(chosen.length,2)
 assert.equal(f.input.value,'a=3')
 toolbar.dispose();emit(doc,'keydown',key('p'));assert.equal(chosen.length,2)
})

test('hidden function shortcuts start canvas picking from the textbox and preserve undo and source', t => {
 const next = preferences(t)
 next.toolbar = []; next.shortcuts.push({keys:'Mod+Alt+o',tool:'command:Orthocenter'}, {keys:'Mod+Alt+p',tool:'point'}); updateSettings(next)
 const source = 'A=(0,0)\nB=(4,0)\nC=(1,3)'
 const app = pointApp(t,source), doc = app.input.ownerDocument
 app.input.tag = 'textarea'; doc.activeElement = app.input
 app.input.selectionStart = 2; app.input.selectionEnd = 4; app.input.selectionDirection = 'backward'
 app.input.setSelectionRange = (start, end, direction) => {
  app.input.selectionStart = start; app.input.selectionEnd = end; app.input.selectionDirection = direction
 }
 app.input.focus = () => { doc.activeElement = app.input; app.input.selectionStart = app.input.selectionEnd = 0 }
 emit(doc, 'keydown', key('o'))
 assert.equal(app.commandDialog.hidden,false)
 assert.equal(app.commandFields.heading.textContent,'Orthocenter')
 assertEditorSource(app.input,source)
 emit(app.commandFields.cancel, 'click')
 assert.deepEqual([app.input.selectionStart,app.input.selectionEnd,app.input.selectionDirection],[2,4,'backward'])
 emit(doc, 'keydown', key('o'))
 for (const [x,y] of [[500,320],[740,320],[560,140]]) {
  app.pointer('pointerdown',x,y);app.pointer('pointerup',x,y)
 }
 assert.match(app.input.value,/Orthocenter\(A, B, C\)/)
 app.undo();assertEditorSource(app.input,source)
 doc.activeElement=app.input;emit(doc,'keydown',key('p'))
 assert.equal(doc.activeElement,app.canvas)
 assert.equal(app.classes.has('construction-mode'),true)
 assertEditorSource(app.input,source)
})

test('shortcut settings use the same readable names as the construction menu', t => {
 const f = settingsFixture(t)
 f.search.value = 'Radical axis'; emit(f.search, 'input')
 assert.equal(f.list.descendants().filter(row => row.className === 'settings-shortcut-row' && !row.hidden).length, 1)
 assert.equal(f.field('command:RadicalAxis').attributes['aria-label'], 'Shortcut for Radical axis')
 assert.equal(f.field('center').attributes['aria-label'], 'Shortcut for Midpoint or center')
 assert.equal(f.field('command:Arcsinh'), null)
})

test('shortcut categories start collapsed, preserve disclosure state while editing, and expand search matches temporarily', t => {
 const f = settingsFixture(t)
 assert.ok(f.list.children.length > 5)
 assert.ok(f.list.children.every(group => group.tag === 'details' && !group.open))
 const tools = () => f.list.children.find(group => group.firstElementChild.textContent === 'Tools')
 const wizards = () => f.list.children.find(group => group.firstElementChild.textContent === 'Wizards')
 tools().open = true
 emit(f.field('command:Orthocenter'), 'keydown', { key: 'j' })
 assert.equal(tools().open, true)
 assert.equal(wizards().open, false)
 f.search.value = 'configuration'; emit(f.search, 'input')
 assert.equal(tools().hidden, true)
 assert.equal(wizards().hidden, false); assert.equal(wizards().open, true)
 f.search.value = ''; emit(f.search, 'input')
 assert.equal(tools().hidden, false); assert.equal(tools().open, true)
 assert.equal(wizards().open, false)
 // Recording a shortcut in a search result must keep that category expanded.
 f.search.value = 'configuration'; emit(f.search, 'input')
 emit(f.field('action:configuration'), 'keydown', { key: 'u' })
 assert.equal(wizards().open, true)
 f.search.value = ''; emit(f.search, 'input')
 assert.equal(tools().open, true); assert.equal(wizards().open, false)
})

test('settings-wide search opens a collapsed shortcut category before focusing its binding', async t => {
 const { createSettingsSearch } = await import(moduleUrl('src/ui/settings/search.ts'))
 const f = settingsFixture(t), doc = f.root.ownerDocument
 const input = doc.createElement('input'); input.value = 'Orthocenter'; input.className = 'settings-search'
 const results = doc.createElement('div'); results.className = 'settings-search-results'
 f.root.append(input, results)
 const group = f.list.children.find(group => group.firstElementChild.textContent === 'Tools')
 const binding = f.field('command:Orthocenter'), row = binding.parentElement.parentElement.parentElement
 const section = doc.createElement('section'); section.dataset.settingsSection = 'shortcuts'; section.setAttribute('aria-label', 'Shortcuts')
 section.querySelectorAll = () => [row]
 row.closest = () => group
 const query = row.querySelector.bind(row)
 row.querySelector = selector => selector === 'input, select' ? binding : query(selector)
 f.root.querySelectorAll = () => [section]
 const visited = [], ui = createSettingsSearch(f.root, tab => visited.push(tab)); t.after(() => ui.dispose())
 ui.render(); assert.equal(group.open, false)
 emit(results.firstElementChild, 'click')
 assert.deepEqual(visited, ['shortcuts']); assert.equal(group.open, true); assert.equal(doc.activeElement, binding)
})


test('Enter renames beside the selected point and color and attributes share its anchor', t => {
 preferences(t)
 const app = pointApp(t, 'A=(2,1)')
 const doc = app.canvas.ownerDocument
 app.browser.flush()
 emit(app.elements['.editor-line-numbers'].children[0], 'click')
 app.canvas.focus()
 emit(doc, 'keydown', { key: 'o' })
 assert.equal(app.canvasMenu.hidden, true)
 emit(doc, 'keydown', { key: 'Enter' })
 assert.equal(app.canvasMenu.hidden, false)
 assert.equal(app.canvasMenu.style.left, '628px')
 assert.equal(app.canvasMenu.style.top, '260px')
 const form = app.canvasMenu.querySelector('.object-rename')
 assert.equal(form.hidden, false)
 assert.equal(doc.activeElement, form.querySelector('.object-rename-name'))
 emit(doc, 'keydown', { key: 'Escape' })
 for (const key of ['K', 'P']) {
  app.canvas.focus()
  emit(doc, 'keydown', { key, shiftKey: true })
  assert.equal(app.popup.hidden, false)
  assert.equal(app.popup.style.left, '628px')
  assert.equal(app.popup.style.top, '260px')
  emit(doc, 'keydown', { key: 'Escape' })
 }
})

test('saved O rename defaults migrate to Enter while customized sets persist', t => {
 preferences(t)
 const next = defaultSettings()
 next.shortcuts = defaultShortcuts.map(binding => binding.tool === 'action:rename' ? { ...binding, keys: 'o' } : { ...binding })
 assert.deepEqual(validateSettings(next).shortcuts, defaultShortcuts)
 next.shortcuts = [{ keys: 'o', tool: 'action:rename' }]
 assert.deepEqual(validateSettings(next).shortcuts, next.shortcuts)
 assert.equal(shortcutForEvent({ key: 'Enter', code: 'Enter' }), 'Enter')
})
