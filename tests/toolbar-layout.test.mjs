/* Custom layouts, all-command access, persistence, live rebuilding, and command history. */
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture, assertEditorSource } from './helpers/editor-fixture.mjs'
import { browserFixture, emit, pointApp } from './helpers/app-fixture.mjs'
const { defaultSettings, getSettings, updateSettings, validateSettings, saveSettings, loadSettings } = await import(moduleUrl('src/settings/model.ts'))
const { defaultToolbar, toolbarButtons, toolbarButton, selectMode } = await import(moduleUrl('src/settings/toolbar.ts'))
const { functionNames } = await import(moduleUrl('src/language/builtins.ts'))
const { builtinFunctionAliases, canonicalBuiltinFunction } = await import(moduleUrl('src/language/function-aliases.ts'))
const { createToolbar } = await import(moduleUrl('src/ui/toolbar/index.ts'))
const { createToolbarSettings } = await import(moduleUrl('src/ui/settings/toolbar.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { commandName } = await import(moduleUrl('src/settings/command-names.ts'))

function preferences(t) {
 updateSettings(defaultSettings())
 t.after(() => updateSettings(defaultSettings()))
 return defaultSettings()
}

const primary = (toolbar, index) => toolbar.querySelector(`[data-panel="${index}"]`).querySelector('.tool-primary')

test('startup markup matches the default sections and their command buttons', () => {
 const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
 const panels = [...html.matchAll(/<div class="tool-panel" data-panel="(\d+)">([\s\S]*?)(?=<div class="(?:tool-panel|tool-search)")/g)]
 const sections = defaultToolbar()
 assert.equal(panels.length, sections.length)
 panels.forEach(([text, index, content], i) => {
  assert.equal(Number(index), i)
  assert.match(content, new RegExp(`aria-controls="tool-menu-${i}"`))
  assert.match(content, new RegExp(`id="tool-menu-${i}"`))
  assert.deepEqual([...content.matchAll(/data-choice="([^"]+)"/g)].map(match => match[1]), sections[i].buttons)
  const primaryLabel = content.match(/class="tool-primary"[^>]*aria-label="([^"]+)"/)[1]
  assert.equal(primaryLabel, toolbarButton(sections[i].buttons[0]).label)
  for (const [, id, label] of content.matchAll(/data-choice="([^"]+)"[^>]*>[\s\S]*?<span>([^<]+)<\/span>/g)) {
   assert.equal(label, toolbarButton(id).label, `${id} has the same label before and after the toolbar rebuilds`)
  }
  for (const [, id, icon] of content.matchAll(/data-choice="([^"]+)"[^>]*><img src="([^"]+)"/g)) {
   assert.equal(`.${icon}`, toolbarButton(id).icon, `${id} uses the same icon before and after rebuilding`)
  }
 })
 assert.deepEqual(sections.slice(3, 5).map(section => section.name), ['Transformations', 'Polygons'])
 assert.ok(sections[4].buttons.includes('command:RegularPolygon'))
 assert.deepEqual(sections.at(-2).buttons, ['command:Circumcenter', 'command:Incenter', 'command:Excenter', 'command:Orthocenter', 'command:TriangleCenter'])
 assert.deepEqual(sections.at(-1), { name: 'Restrictions', buttons: ['command:Restrict'] })
})

test('Select is a fixed mode outside the toolbar catalog and remains first through layout changes', t => {
 browserFixture(t); const next = preferences(t), fixture = editorFixture(), chosen = []
 const toolbar = createToolbar(fixture.toolbar, mode => chosen.push(mode)); t.after(() => toolbar.dispose())
 const select = fixture.tools.pointer
 assert.equal(toolbarButtons.some(tool => tool.id === 'pointer'), false)
 assert.equal(fixture.toolbar.querySelector('[data-choice="pointer"]'), null)
 assert.equal(fixture.toolbar.firstElementChild, select)
 emit(fixture.tools.line, 'click')
 assert.equal(select.attributes['aria-pressed'], 'false')
 emit(select, 'click')
 assert.equal(chosen.at(-1), 'pointer')
 assert.equal(select.attributes['aria-pressed'], 'true')
 next.toolbar = [{ name: 'Drawing', buttons: ['segment', 'point'] }]; updateSettings(next)
 assert.equal(fixture.toolbar.firstElementChild, select)
 next.toolbar = []; next.shortcuts = [{ keys: 'j', tool: 'pointer' }]; updateSettings(next)
 assert.equal(fixture.toolbar.firstElementChild, select)
 assert.equal(select.attributes['aria-keyshortcuts'], 'j')
 assert.match(select.dataset.tooltip, /^Select \(j\)/)
 fixture.input.ownerDocument.activeElement = undefined
 emit(fixture.input.ownerDocument, 'keydown', { key: 'j' })
 assert.equal(chosen.at(-1), 'pointer')
 next.canvas.tooltips = false; updateSettings(next)
 assert.equal(select.dataset.tooltip, '')
 assert.match(select.attributes['aria-description'], /^Select \(j\)/)
 const before = chosen.length
 fixture.toolbar.closest = () => ({})
 emit(select, 'click'); assert.equal(chosen.length, before, 'inversion mode blocks selection changes')
 fixture.toolbar.closest = () => null
 toolbar.dispose(); emit(select, 'click')
 emit(fixture.input.ownerDocument, 'keydown', { key: 'j' })
 assert.equal(chosen.length, before)
})

test('old selection entries migrate out of layouts without losing custom tools or preferences', t => {
 preferences(t)
 for (const version of [1, 2, 3, 4, 5, 6]) {
  const previous = defaultSettings()
  previous.toolbar = [{ name: 'Move', buttons: ['pointer'] },
   { name: 'Custom', buttons: ['line', 'pointer', 'point'] }, { name: 'Empty', buttons: [] }]
  previous.shortcuts = [{ keys: 'j', tool: 'pointer' }]
  previous.canvas.zoomSpeed = 2
  loadSettings({ getItem: () => JSON.stringify({ version, settings: previous }) })
  assert.deepEqual(getSettings().toolbar, [{ name: 'Custom', buttons: ['line', 'point'] }, { name: 'Empty', buttons: [] }])
  assert.deepEqual(getSettings().shortcuts, previous.shortcuts)
  assert.equal(getSettings().canvas.zoomSpeed, 2)
 }
 const oldDefault = defaultSettings(); oldDefault.toolbar.unshift({ name: 'Move', buttons: ['pointer'] })
 assert.deepEqual(validateSettings(oldDefault).toolbar, defaultToolbar())
 let data
 saveSettings({ setItem: (_, value) => { data = value } })
 assert.equal(JSON.parse(data).settings.toolbar.some(section => section.buttons.includes('pointer')), false)
})

test('function-backed tools share readable names with function settings, except explicit Circle variants', () => {
 for (const tool of toolbarButtons) {
  if (tool.command && tool.command !== 'Circle') assert.equal(tool.label, commandName(tool.command), tool.id)
 }
 assert.equal(toolbarButton('pointer'), undefined)
 assert.equal(selectMode.label, 'Select')
 assert.equal(selectMode.command, undefined)
 assert.notEqual(commandName('Tan'), toolbarButton('tangent').label)
 assert.equal(commandName('KiepertHyperbolaCenter'), 'Kiepert hyperbola center')
 assert.equal(commandName('FirstNapoleonPoint'), 'First Napoleon point')
})

test('Select settings and note actions use their names consistently', () => {
 const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
 const move = selectMode.label
 assert.ok(html.includes(`Return to ${move} after construction`))
 assert.ok(html.includes(`Switch to ${move} when focusing the editor`))
 assert.match(html, /<h3>Available tools<\/h3>/)
 assert.match(html, /data-settings-tab="toolbar"[^>]*>Toolbar<\/button>/)
 assert.match(html, /class="comment-insert"[^>]*aria-label="Insert note"/)
 assert.doesNotMatch(html, /Return to Move|Switch to Move|Insert comment|Available commands/)
})

test('default polygon and triangle center buttons dispatch their construction commands', t => {
 browserFixture(t); preferences(t)
 const fixture = editorFixture(), commands = []
 const toolbar = createToolbar(fixture.toolbar, () => {}, command => commands.push(command))
 t.after(() => toolbar.dispose())
 for (const command of ['RegularPolygon', 'RegularPolygonByCenter', 'Circumcenter', 'Incenter', 'Excenter', 'Orthocenter', 'TriangleCenter']) {
  emit(fixture.toolbar.querySelector(`[data-choice="command:${command}"]`), 'click')
 }
 assert.deepEqual(commands, ['RegularPolygon', 'RegularPolygonByCenter', 'Circumcenter', 'Incenter', 'Excenter', 'Orthocenter', 'TriangleCenter'])
 assert.equal(primary(fixture.toolbar, 8).attributes['aria-label'], 'Triangle center')
})

test('catalog exposes every built-in command and assigns related icons to every command', () => {
 const commands = new Set(toolbarButtons.map(button => button.command))
 for (const name of functionNames) {
  const canonical = canonicalBuiltinFunction(name)
  if (['ApolloniusList', 'TangentList', 'InternalTangentList', 'ExternalTangentList'].includes(canonical)) {
   assert.equal(commands.has(canonical), false)
  } else assert.ok(commands.has(canonical), name)
 }
 assert.equal(toolbarButton('command:Orthocenter').icon, './icons/orthocenter.svg')
 assert.equal(toolbarButton('line').icon, './icons/line.svg')
 assert.equal(toolbarButton('segment').icon, './icons/segment.svg')
 assert.equal(toolbarButton('command:Arc').icon, './icons/circle-three.gif')
 assert.equal(new Set(toolbarButtons.map(button => button.id)).size, toolbarButtons.length)
 for (const tool of toolbarButtons) {
  assert.doesNotMatch(tool.icon, /placeholder/, tool.id)
  assert.match(tool.icon, /\.(svg|gif)$/, tool.id)
  assert.ok(existsSync(new URL(`../public/${tool.icon}`, import.meta.url)), tool.id)
  const deployed = new URL(tool.icon, 'https://benny-w.github.io/geo/')
  assert.ok(deployed.pathname.startsWith('/geo/icons/'), tool.id)
  assert.equal(typeof tool.description, 'string', tool.id)
  assert.ok(tool.description.length > 20, tool.id)
  assert.doesNotMatch(tool.description, /^Enter arguments for/, tool.id)
  assert.doesNotMatch(tool.description, /\bundefined\b/, tool.id)
  assert.doesNotMatch(tool.description, /\b(?:small|value|labeled) boxes?\b/i, tool.id)
  assert.ok(tool.description.split('\n').length >= 2, `${tool.id} explains its result and input method`)
 }
})

test('tool tips describe entered values and polygon side picking directly', () => {
 assert.match(toolbarButton('command:Rotate').description, /enter the angle/i)
 assert.match(toolbarButton('command:Slider').description, /Enter minimum and maximum/)
 assert.match(toolbarButton('command:Graph').description, /Enter the equation/)
 assert.match(toolbarButton('circleRadius').description, /Select the center, then enter the radius/)
 for (const command of ['RegularPolygon', 'RegularPolygonByCenter']) {
  const tip = toolbarButton(`command:${command}`).description
  assert.match(tip, /enter the number of sides, then click the side/)
 }
})

test('built-in aliases share one catalog entry and description, while different commands stay separate', t => {
 preferences(t)
 for (const [alias, canonical] of Object.entries(builtinFunctionAliases)) {
  const tools = toolbarButtons.filter(tool => tool.command === canonical)
  assert.equal(tools.length, 1)
  assert.equal(toolbarButtons.some(tool => tool.command === alias), false)
  assert.equal(toolbarButton(`command:${alias}`), tools[0])
  assert.doesNotMatch(tools[0].label, /alias/i)
  assert.doesNotMatch(tools[0].description, /alias/i)
 }
 assert.ok(toolbarButton('command:Midpoint'))
 assert.ok(toolbarButton('center'))
 assert.ok(toolbarButton('command:FermatPoint'))
 assert.ok(toolbarButton('command:FirstIsogonicCenter'))
 const next = defaultSettings(); next.aliases = { MeasureDistance: 'Dist' }; updateSettings(next)
 assert.equal(toolbarButton('distance').label, 'Distance')
 assert.match(toolbarButton('distance').description, /Calculate the shortest distance.*\nSelect a point/)
})

test('saved duplicate alias buttons migrate to the canonical button without losing other settings', t => {
 const next = preferences(t)
 next.toolbar = [{ name: 'Aliases', buttons: ['command:Dist', 'command:MeasuredAngle'] },
  { name: 'Originals', buttons: ['distance', 'command:DirectedAngle', 'point'] }]
 next.canvas.zoomSpeed = 2
 assert.equal(updateSettings(next), true)
 assert.deepEqual(getSettings().toolbar, [{ name: 'Aliases', buttons: ['distance', 'command:DirectedAngle'] },
  { name: 'Originals', buttons: ['distance', 'command:DirectedAngle', 'point'] }])
 assert.equal(getSettings().canvas.zoomSpeed, 2)
 let data
 const storage = { getItem: () => data, setItem(key, value) { data = value } }
 saveSettings(storage); updateSettings(defaultSettings()); loadSettings(storage)
 assert.deepEqual(getSettings().toolbar[0].buttons, ['distance', 'command:DirectedAngle'])
})

test('saved Intersect command buttons merge into the canvas intersection tool', t => {
 const next = preferences(t)
 next.toolbar = [{ name: 'Points', buttons: ['command:Intersect', 'intersect', 'point'] }]
 assert.equal(updateSettings(next), true)
 assert.deepEqual(getSettings().toolbar, [{ name: 'Points', buttons: ['intersect', 'point'] }])
 assert.equal(toolbarButton('command:Intersect'), toolbarButton('intersect'))
})

test('custom layouts round-trip, older settings migrate, and damaged layouts are rejected', t => {
 const next = preferences(t)
 next.toolbar = [{ name: 'Centers', buttons: ['command:Orthocenter', 'center'] }, { name: 'Empty', buttons: [] }]
 assert.equal(updateSettings(next), true)
 let data
 const storage = { getItem: () => data, setItem(key, value) { data = value } }
 saveSettings(storage); updateSettings(defaultSettings()); loadSettings(storage)
 assert.deepEqual(getSettings().toolbar, next.toolbar)
 const legacy = defaultSettings(); delete legacy.toolbar
 assert.deepEqual(validateSettings(legacy).toolbar, defaultToolbar())
 for (const toolbar of [null, {}, [{ name: '', buttons: [] }], [{ name: 'x'.repeat(81), buttons: [] }],
  [{ name: 'Unknown', buttons: ['command:Missing'] }], [{ name: 'Duplicates', buttons: ['point', 'point'] }]]) {
  assert.equal(validateSettings({ ...next, toolbar }), undefined)
 }
 assert.deepEqual(validateSettings({ ...next, toolbar: [] }).toolbar, [])
 const defaults = defaultToolbar(); defaults[0].buttons.push('point')
 assert.deepEqual(defaultToolbar()[0].buttons, ['point', 'intersect', 'center'])
})

test('live layout changes preserve fixed actions, close old menus, stop old listeners, and reset a removed active tool', t => {
 browserFixture(t); const next = preferences(t), fixture = editorFixture(), chosen = [], commands = []
 const fixed = fixture.panel.ownerDocument.createElement('button'); fixed.className = 'image-insert'; fixture.toolbar.append(fixed)
 const toolbar = createToolbar(fixture.toolbar, mode => chosen.push(mode), command => commands.push(command))
 t.after(() => toolbar.dispose())
 emit(fixture.tools.segment, 'click')
 emit(fixture.toggles[1], 'click')
 next.toolbar = [{ name: 'Centers', buttons: ['command:Orthocenter', 'command:Incenter'] },
  { name: 'Unused', buttons: [] }, { name: 'Draw', buttons: ['point', 'line'] }]
 assert.equal(updateSettings(next), true)
 assert.deepEqual(chosen, ['segment', 'pointer'])
 assert.equal(fixture.menus[1].hidden, true)
 assert.equal(fixture.toolbar.children.length, 4)
 assert.equal(fixture.toolbar.children[3], fixed)
 assert.equal(primary(fixture.toolbar, 0).querySelector('img').src, './icons/orthocenter.svg')
 assert.equal(fixture.toolbar.querySelector('[data-panel="0"]').querySelector('.tool-toggle').attributes['aria-label'], 'Centers menu')
 emit(fixture.tools.segment, 'click'); assert.deepEqual(chosen, ['segment', 'pointer'])
 emit(primary(fixture.toolbar, 0), 'click'); assert.deepEqual(commands, ['Orthocenter'])
 emit(fixture.toolbar.querySelector('[data-choice="command:Incenter"]'), 'click')
 assert.deepEqual(commands, ['Orthocenter', 'Incenter'])
 assert.equal(primary(fixture.toolbar, 0).attributes['aria-label'], 'Incenter')
 emit(fixture.toolbar.querySelector('[data-choice="line"]'), 'click')
 assert.equal(chosen.at(-1), 'line')
 const detached = primary(fixture.toolbar, 1)
 next.toolbar.reverse(); updateSettings(next)
 assert.equal(primary(fixture.toolbar, 0).dataset.mode, 'line')
 assert.equal(primary(fixture.toolbar, 0).attributes['aria-pressed'], 'true')
 emit(detached, 'click'); assert.equal(chosen.length, 3)
 toolbar.dispose()
 emit(primary(fixture.toolbar, 0), 'click'); assert.equal(chosen.length, 3)
})

test('hidden construction panels retain Select and shortcuts and can restore defaults', t => {
 browserFixture(t); const next = preferences(t), fixture = editorFixture(), chosen = []
 next.toolbar = []; updateSettings(next)
 const toolbar = createToolbar(fixture.toolbar, mode => chosen.push(mode)); t.after(() => toolbar.dispose())
 assert.equal(fixture.toolbar.children.length, 1)
 fixture.panel.ownerDocument.activeElement = undefined
 emit(fixture.panel.ownerDocument, 'keydown', { key: 'p' })
 assert.deepEqual(chosen, ['point'])
 next.toolbar = defaultToolbar(); updateSettings(next)
 assert.equal(fixture.toolbar.children.length, 11)
 assert.equal(primary(fixture.toolbar, 0).dataset.mode, 'point')
})

test('rebuilt construction buttons respect the inversion wizard until it closes', t => {
 browserFixture(t); const next = preferences(t), fixture = editorFixture(), chosen = []
 const toolbar = createToolbar(fixture.toolbar, mode => chosen.push(mode)); t.after(() => toolbar.dispose())
 let inversion = true
 fixture.toolbar.closest = () => inversion ? {} : null
 next.toolbar = [{ name: 'Drawing', buttons: ['point', 'line'] }]; updateSettings(next)
 emit(primary(fixture.toolbar, 0), 'click')
 emit(fixture.toolbar.querySelector('.tool-toggle'), 'click')
 assert.deepEqual(chosen, [])
 assert.equal(fixture.toolbar.querySelector('.tool-menu').hidden, true)
 inversion = false
 emit(primary(fixture.toolbar, 0), 'click')
 assert.deepEqual(chosen, ['point'])
})

function settingsFixture() {
 const doc = editorFixture().panel.ownerDocument, root = doc.createElement('div')
 const keys = ['list', 'name', 'buttons', 'available', 'search', 'section-add', 'section-remove', 'section-up', 'section-down', 'reset']
 const elements = Object.fromEntries(keys.map(key => {
  const element = doc.createElement(key === 'list' ? 'select' : key === 'name' || key === 'search' ? 'input' : 'div')
  element.className = `settings-toolbar-${key}`; element.value = ''; root.append(element)
  return [key, element]
 }))
 return { root, ...elements }
}
const control = (root, label) => root.querySelector(`[aria-label="${label}"]`)

test('available and placed tools expose help only on separate question marks', t => {
 preferences(t)
 const fixture = settingsFixture()
 const ui = createToolbarSettings(fixture.root, updateSettings); t.after(() => ui.dispose())
 ui.render()
 assert.equal(control(fixture.root, 'Add Select'), null)
 assert.equal(control(fixture.root, 'Remove Select'), null)
 assert.doesNotMatch(fixture.list.textContent, /Move|Select/)
 fixture.search.value = 'ninepointcenter'; emit(fixture.search, 'input')
 const tool = fixture.available.firstElementChild
 const add = tool.querySelector('.settings-toolbar-add'), help = tool.querySelector('.settings-help')
 assert.equal(tool.tag, 'div')
 assert.equal(add.querySelector('button'), null)
 assert.equal(add.textContent, 'Nine-point center')
 assert.match(help.dataset.tooltip, /nine-point circle/)
 assert.equal(help.attributes['aria-description'], help.dataset.tooltip)
 assert.equal(tool.dataset.tooltip, undefined)
 assert.equal(add.dataset.tooltip, undefined)
 emit(help, 'click')
 assert.ok(!getSettings().toolbar[0].buttons.includes('command:NinePointCenter'))
 emit(add, 'click')
 assert.ok(getSettings().toolbar[0].buttons.includes('command:NinePointCenter'))
 const placed = fixture.buttons.children.find(row => row.textContent.includes('Nine-point center'))
 assert.equal(placed.dataset.tooltip, undefined)
 assert.equal(placed.querySelector('.settings-help').dataset.tooltip, help.dataset.tooltip)
 fixture.list.value = '0'; emit(fixture.list, 'change')
 assert.match(fixture.buttons.firstElementChild.querySelector('.settings-help').dataset.tooltip, /Click to create a point/)
 emit(add, 'click') // The removed button must not add a second copy.
 assert.equal(getSettings().toolbar.flatMap(section => section.buttons).filter(id => id === 'command:NinePointCenter').length, 1)
})

test('construction settings show canonical names without alias labels or descriptions', t => {
 const next = preferences(t)
 next.toolbar = []; next.aliases = { MeasureDistance: 'Dist' }; updateSettings(next)
 const fixture = settingsFixture()
 const ui = createToolbarSettings(fixture.root, updateSettings); t.after(() => ui.dispose())
 ui.render()
 fixture.search.value = 'MeasuredAngle'; emit(fixture.search, 'input')
 assert.equal(fixture.available.children.length, 0)
 fixture.search.value = 'DirectedAngle'; emit(fixture.search, 'input')
 assert.equal(fixture.available.firstElementChild.querySelector('.settings-toolbar-add').textContent, 'Directed angle')
 assert.doesNotMatch(fixture.available.firstElementChild.querySelector('.settings-help').dataset.tooltip, /alias/i)
 emit(fixture.available.firstElementChild.querySelector('.settings-toolbar-add'), 'click')
 assert.deepEqual(getSettings().toolbar[0].buttons, ['command:DirectedAngle'])
 fixture.search.value = 'MeasureDistance'; emit(fixture.search, 'input')
 assert.equal(fixture.available.children.length, 0)
 fixture.search.value = 'Distance'; emit(fixture.search, 'input')
 assert.equal(fixture.available.firstElementChild.querySelector('.settings-toolbar-add').textContent, 'Distance')
 assert.doesNotMatch(fixture.available.firstElementChild.querySelector('.settings-help').dataset.tooltip, /MeasureDistance|alias/i)
 emit(fixture.available.firstElementChild.querySelector('.settings-toolbar-add'), 'click')
 assert.deepEqual(getSettings().toolbar[0].buttons, ['command:DirectedAngle', 'distance'])
})

test('section names save during typing without losing spaces or replacing controls', t => {
 preferences(t)
 const fixture = settingsFixture()
 const ui = createToolbarSettings(fixture.root, updateSettings); t.after(() => ui.dispose())
 ui.render()
 const button = fixture.buttons.firstElementChild
 for (const label of ['Related', 'Related ', 'Related lines']) {
  fixture.name.value = label; emit(fixture.name, 'input')
  assert.equal(getSettings().toolbar[0].name, label.trim())
  assert.equal(fixture.name.value, label)
  assert.equal(fixture.buttons.firstElementChild, button)
  assert.match(fixture.list.firstElementChild.textContent, new RegExp(label.trim()))
 }
 fixture.name.value = ''; emit(fixture.name, 'input')
 assert.equal(getSettings().toolbar[0].name, 'Related lines')
 fixture.name.value = 'New'; emit(fixture.name, 'input')
 assert.equal(getSettings().toolbar[0].name, 'New')
 ui.dispose(); fixture.name.value = 'Disposed'; emit(fixture.name, 'input')
 assert.equal(getSettings().toolbar[0].name, 'New')
})

test('layout editor adds, renames, orders, moves, hides, searches, removes sections, and resets independently', t => {
 preferences(t)
 const fixture = settingsFixture()
 let saved = 0
 const ui = createToolbarSettings(fixture.root, next => { saved++; return updateSettings(next) }); t.after(() => ui.dispose())
 ui.render()
 emit(fixture['section-add'], 'click')
 assert.equal(getSettings().toolbar.length, 11)
 fixture.name.value = 'Triangle'; emit(fixture.name, 'change')
 fixture.search.value = 'ninepointcenter'; emit(fixture.search, 'input')
 assert.equal(fixture.available.children.length, 1)
 emit(control(fixture.root, 'Add Nine-point center'), 'click')
 assert.deepEqual(getSettings().toolbar[10], { name: 'Triangle', buttons: ['command:NinePointCenter'] })
 fixture.search.value = 'symmedianpoint'; emit(fixture.search, 'input')
 emit(control(fixture.root, 'Add Symmedian point'), 'click')
 emit(control(fixture.root, 'Move Symmedian point up'), 'click')
 assert.deepEqual(getSettings().toolbar[10].buttons, ['command:SymmedianPoint', 'command:NinePointCenter'])
 emit(fixture['section-up'], 'click')
 assert.equal(getSettings().toolbar[9].name, 'Triangle')
 const destination = control(fixture.root, 'Section for Nine-point center')
 destination.value = '1'; emit(destination, 'change')
 assert.ok(getSettings().toolbar[1].buttons.includes('command:NinePointCenter'))
 emit(control(fixture.root, 'Remove Symmedian point'), 'click')
 assert.deepEqual(getSettings().toolbar[9].buttons, [])
 assert.ok(control(fixture.root, 'Add Symmedian point'))
 emit(fixture['section-remove'], 'click')
 assert.equal(getSettings().toolbar.length, 10)
 fixture.name.value = ' '; emit(fixture.name, 'change')
 assert.equal(fixture.name.value, getSettings().toolbar[9].name)
 const shortcuts = getSettings().shortcuts
 emit(fixture.reset, 'click')
 assert.deepEqual(getSettings().toolbar, defaultToolbar())
 assert.deepEqual(getSettings().shortcuts, shortcuts)
 fixture.list.value = '0'; emit(fixture.list, 'change')
 emit(control(fixture.root, 'Remove Intersect'), 'click')
 fixture.search.value = 'Intersect'; emit(fixture.search, 'input')
 assert.ok(control(fixture.root, 'Add Intersect'))
 while (getSettings().toolbar.length) emit(fixture['section-remove'], 'click')
 assert.equal(fixture.name.disabled, true)
 fixture.search.value = 'ninepointcenter'; emit(fixture.search, 'input')
 emit(control(fixture.root, 'Add Nine-point center'), 'click')
 assert.deepEqual(getSettings().toolbar, [{ name: 'Section 1', buttons: ['command:NinePointCenter'] }])
 const before = saved; ui.dispose(); emit(fixture['section-add'], 'click'); assert.equal(saved, before)
})

test('command submissions evaluate nested arguments and lists, keep restrictions standalone, and roll back failures', () => {
 const document = createDocument('A=(0,0)\nB=(4,0)\nC=(1,3)\nP=Point()\nbroken()')
 document.beginPointMove(4).move({ x: 1.234567891, y: 4.567891234 })
 const original = document.snapshot()
 for (const args of ['A, missing, C', 'A, B', 'A, B, C) + 4 + (', 'A, B, C)//', 'A,\nB,C']) {
  assert.throws(() => document.appendCommand('Orthocenter', args), args)
  assert.deepEqual(document.snapshot(), original)
 }
 const row = document.appendCommand('Orthocenter', 'A, B, C')
 assert.deepEqual(document.result.lineValues.get(row).point, { x: 1, y: 1 })
 document.appendCommand('Graph', '"x^2+y^2=4"')
 const last = document.appendCommand('IntersectList', 'Line(A,B), Circle(A,2)')
 assert.equal(document.result.lineValues.get(last).kind, 'point')
 const restriction = document.appendCommand('Restrict', 'P, P.x==2')
 assert.equal(document.source.split('\n')[restriction - 1], 'Restrict(P, P.x==2)')
 assert.ok(Math.abs(document.result.variables.get('P').point.x - 2) < 1e-7)
 assert.deepEqual(document.result.errors.map(error => error.row), [5])
 const before = document.snapshot()
 assert.throws(() => document.appendCommand('Graph', '"x^3=y"'))
 assert.deepEqual(document.snapshot(), before)
})

test('catalog command buttons use canvas picks with undo, redo, errors, and disposal', t => {
 const next = preferences(t)
 next.toolbar = [{ name: 'Centers', buttons: ['command:Orthocenter'] }]; updateSettings(next)
 const initial = 'A=(0,0)\nB=(4,0)\nC=(1,3)'
 const app = pointApp(t, initial)
 emit(primary(app.toolbar, 0), 'click')
 assert.equal(app.commandDialog.hidden, false)
 assert.match(app.commandFields.status.textContent, /Select a vertex or triangle/)
 assert.equal(app.commandFields.fields.querySelector('input'), null)
 emit(app.commandForm, 'submit')
 assert.equal(app.commandDialog.hidden, false)
 assert.ok(app.commandFields.error.textContent.length)
 assertEditorSource(app.input, initial)
 for (const [x, y] of [[500,320], [740,320], [560,140]]) {
  app.pointer('pointerdown', x, y); app.pointer('pointerup', x, y)
 }
 assert.equal(app.commandDialog.hidden, false)
 assert.equal(primary(app.toolbar, 0).attributes['aria-pressed'], 'true')
 assert.match(app.commandFields.status.textContent, /Select a vertex or triangle/)
 const created = app.input.value
 assert.match(created, /Orthocenter\(A, B, C\)/)
 app.undo(); assertEditorSource(app.input, initial)
 app.undo(true); assert.equal(app.input.value, created)
 emit(primary(app.toolbar, 0), 'click'); emit(app.commandFields.cancel, 'click')
 assert.equal(app.commandDialog.hidden, true)
 assert.equal(app.input.value, created)
 app.dispose(); emit(app.commandForm, 'submit'); assert.equal(app.input.value, created)
})

test('restoring the previous default toolbar adds Excenter without changing custom layouts', t => {
 preferences(t)
 const previous = defaultSettings()
 previous.toolbar.find(section => section.name === 'Triangle centers').buttons = previous.toolbar.find(section => section.name === 'Triangle centers').buttons.filter(id => id !== 'command:Excenter')
 const restore = settings => loadSettings({ getItem: () => JSON.stringify({ version: 1, settings }) })
 restore(previous)
 assert.deepEqual(getSettings().toolbar, defaultToolbar())
 previous.toolbar[0].name = 'Custom move'
 restore(previous)
 assert.deepEqual(getSettings().toolbar, previous.toolbar)
})

test('removing Excenter from the current defaults stays removed after saving and reloading', t => {
 preferences(t)
 const next = defaultSettings()
 next.toolbar.find(section => section.name === 'Triangle centers').buttons = next.toolbar.find(section => section.name === 'Triangle centers').buttons.filter(id => id !== 'command:Excenter')
 updateSettings(next)
 let saved
 saveSettings({ setItem: (_, value) => { saved = value } })
 updateSettings(defaultSettings())
 loadSettings({ getItem: () => saved })
 assert.deepEqual(getSettings().toolbar, next.toolbar)
})

test('version 2 default layouts gain the restriction panel, while custom layouts stay intact', t => {
 preferences(t)
 const previous = defaultSettings(); previous.toolbar.pop()
 const restore = settings => loadSettings({ getItem: () => JSON.stringify({ version: 2, settings }) })
 restore(previous)
 assert.deepEqual(getSettings().toolbar, defaultToolbar())
 previous.toolbar[0].name = 'My tools'
 restore(previous)
 assert.deepEqual(getSettings().toolbar, previous.toolbar)
})

test('removing the restriction panel stays removed in newly saved settings', t => {
 preferences(t)
 const next = defaultSettings(); next.toolbar.pop()
 updateSettings(next)
 let saved
 saveSettings({ setItem: (_, value) => { saved = value } })
 assert.equal(JSON.parse(saved).version, 6)
 updateSettings(defaultSettings())
 loadSettings({ getItem: () => saved })
 assert.deepEqual(getSettings().toolbar, next.toolbar)
})


test('previous defaults gain the external bisector directly below the internal bisector, preserving custom layouts', t => {
 preferences(t)
 for (const version of [1,2,3,4]) {
  const previous = defaultSettings()
  previous.toolbar.forEach(section => { section.buttons = section.buttons.filter(id => id !== 'externalAngleBisector') })
  const restore = () => loadSettings({ getItem: () => JSON.stringify({ version, settings: previous }) })
  restore()
  const buttons = getSettings().toolbar.find(section => section.name === 'Related lines').buttons
  assert.equal(buttons[buttons.indexOf('angleBisector') + 1], 'externalAngleBisector')
  previous.toolbar[0].name = 'Custom tools'; restore()
  assert.deepEqual(getSettings().toolbar, previous.toolbar)
 }
 const custom = defaultSettings(); custom.toolbar.pop()
 custom.toolbar.forEach(section => { section.buttons = section.buttons.filter(id => id !== 'externalAngleBisector') })
 loadSettings({ getItem: () => JSON.stringify({ version: 4, settings: custom }) })
 assert.deepEqual(getSettings().toolbar, custom.toolbar)
 updateSettings(custom)
 let saved
 saveSettings({ setItem: (_, value) => { saved = value } })
 updateSettings(defaultSettings()); loadSettings({ getItem: () => saved })
 assert.deepEqual(getSettings().toolbar, custom.toolbar)
})

test('tools can appear once per panel, Move reveals its destination, and moving into an existing copy merges it', t => {
 const next = preferences(t)
 next.toolbar = [{ name: 'One', buttons: ['point'] }, { name: 'Two', buttons: ['line'] }]
 updateSettings(next)
 const f = settingsFixture(), ui = createToolbarSettings(f.root, updateSettings)
 t.after(() => ui.dispose()); ui.render()
 f.list.value = '1'; emit(f.list, 'change')
 emit(control(f.root, 'Add Point'), 'click')
 assert.deepEqual(getSettings().toolbar.map(section => section.buttons), [['point'], ['line', 'point']])
 const destination = control(f.root, 'Section for Point')
 assert.equal(destination.hidden, true)
 emit(control(f.root, 'Move Point to another section'), 'click')
 assert.equal(destination.hidden, false); assert.equal(destination.focused, true)
 destination.value = '0'; emit(destination, 'change')
 assert.deepEqual(getSettings().toolbar.map(section => section.buttons), [['point'], ['line']])
 const duplicates = [{ name: 'One', buttons: ['point'] }, { name: 'Two', buttons: ['point'] }]
 assert.deepEqual(validateSettings({ ...defaultSettings(), toolbar: duplicates }).toolbar, duplicates)
})

test('saved hyperbolic toolbar entries are hidden and duplicate tools in different panels remain usable', t => {
 browserFixture(t); const next = preferences(t), f = editorFixture(), chosen = []
 next.toolbar = [{ name: 'One', buttons: ['point', 'command:Sinh'] }, { name: 'Two', buttons: ['point'] }]
 updateSettings(next)
 const toolbar = createToolbar(f.toolbar, mode => chosen.push(mode)); t.after(() => toolbar.dispose())
 assert.equal(f.toolbar.querySelector('[data-choice="command:Sinh"]'), null)
 emit(primary(f.toolbar, 0), 'click'); emit(primary(f.toolbar, 1), 'click')
 assert.deepEqual(chosen, ['point', 'point'])
 assert.equal(getSettings().toolbar[0].buttons.includes('command:Sinh'), true)
})
