/* Default and custom names share one editable alias library and persist removals. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'
import { emit, pointApp } from './helpers/app-fixture.mjs'
const { commandName } = await import(moduleUrl('src/settings/command-names.ts'))
const { createAliasSettings } = await import(moduleUrl('src/ui/settings/aliases.ts'))
const { defaultSettings, getSettings, updateSettings, validateSettings, saveSettings, loadSettings } = await import(moduleUrl('src/settings/model.ts'))
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { functionSuggestions } = await import(moduleUrl('src/language/suggestions.ts'))
const { functionSignatures } = await import(moduleUrl('src/language/signatures.ts'))

function preferences(t) {
 updateSettings(defaultSettings())
 t.after(() => updateSettings(defaultSettings()))
}
function fixture(t) {
 preferences(t)
 const doc = editorFixture().panel.ownerDocument, root = doc.createElement('div')
 const list = doc.createElement('div'); list.className = 'settings-aliases'
 const search = doc.createElement('input'); search.className = 'settings-alias-search'; search.value = ''
 root.append(list, search)
 const messages = []
 let commits = 0
 const ui = createAliasSettings(root, next => { commits++; return updateSettings(next) }, (text, error) => messages.push({ text, error }))
 t.after(() => ui.dispose()); ui.render()
 const field = name => root.querySelector(`[aria-label="Aliases for ${commandName(name)}"]`)
 return { root, list, search, ui, field, messages, commits: () => commits }
}

test('default names are editable in the alias tab, and replacing or removing them disables old calls', t => {
 const f = fixture(t)
 assert.equal(f.field('Distance').value, 'Dist')
 assert.equal(f.field('DirectedAngle').value, 'MeasuredAngle')
 assert.equal(f.field('Dist'), null)
 f.field('Distance').value = 'MetricDistance'
 emit(f.field('Distance'), 'input')
 f.field('DirectedAngle').value = ''; emit(f.field('DirectedAngle'), 'input')
 assert.deepEqual(getSettings().disabledBuiltinAliases, ['Dist', 'MeasuredAngle'])
 assert.deepEqual(getSettings().aliases, { MetricDistance: 'Distance' })
 const program = runProgram('a=MetricDistance((0,0),(3,4))\nb=Dist((0,0),(3,4))\nc=MeasuredAngle((1,0),(0,0),(0,1))\nd=Distance((0,0),(3,4))\ne=DirectedAngle((1,0),(0,0),(0,1))')
 assert.deepEqual(program.errors.map(error => error.row), [2, 3])
 assert.equal(program.variables.get('a').value, 5)
 assert.equal(program.variables.get('d').value, 5)
 assert.deepEqual(functionSignatures('Dist'), [])
 assert.deepEqual(functionSignatures('MeasuredAngle'), [])
 assert.ok(!functionSuggestions('Dis', 3).names.includes('Dist'))
 assert.equal(functionSuggestions('Measu', 5), undefined)
 assert.deepEqual(runProgram('Dist=3\nDist+1').errors, [])
 assert.equal(f.field('Distance').value, 'MetricDistance')
 assert.equal(f.field('DirectedAngle').value, '')
})

test('only question marks provide function help while alias fields remain editable', t => {
 const f = fixture(t)
 for (const row of f.list.children) {
  const help = row.querySelector('.settings-help')
  assert.equal(help.type, 'button')
  assert.ok(help.dataset.tooltip.length > 20, row.firstElementChild.textContent)
  assert.equal(help.attributes['aria-description'], help.dataset.tooltip)
  assert.equal(row.dataset.tooltip, undefined)
 }
 assert.match(f.field('Distance').parentElement.querySelector('.settings-help').dataset.tooltip, /Calculate the shortest distance/)
 assert.match(f.field('Orthocenter').parentElement.querySelector('.settings-help').dataset.tooltip, /intersection.*altitudes/)
 const circle = f.field('Circle').parentElement.querySelector('.settings-help').dataset.tooltip
 assert.match(circle, /center and a point/)
 assert.match(circle, /center and a nonnegative radius/)
 assert.match(circle, /three points/)
 for (const row of f.list.children) {
  assert.doesNotMatch(row.querySelector('.settings-help').dataset.tooltip, /Select objects on the canvas|Click to|Step \d|Select the center/)
 }
 assert.doesNotMatch(f.field('Distance').parentElement.querySelector('.settings-help').dataset.tooltip, /Aliases?:|Dist\b/)
 f.field('Distance').value = 'MetricDistance'; emit(f.field('Distance'), 'input')
 assert.equal(f.field('Distance').value, 'MetricDistance')
 assert.match(f.field('Distance').parentElement.querySelector('.settings-help').dataset.tooltip, /Calculate the shortest distance/)
})

test('LiesOn defaults to IsOn with matching signatures and can be disabled and restored', t => {
 const f = fixture(t)
 assert.equal(f.field('IsOn').value, 'LiesOn')
 assert.equal(f.field('LiesOn'), null)
 assert.deepEqual(functionSignatures('LiesOn'), functionSignatures('IsOn').map(signature => signature.replace('IsOn', 'LiesOn')))
 assert.ok(functionSuggestions('Lies', 4).names.includes('LiesOn'))
 const source = 'p=Polygon((0,0),(4,0),(0,4))\na=LiesOn((1,1),p)\nb=LiesOn((1,1),p[3])\nc=LiesOn((0,0),p)'
 const result = runProgram(source)
 assert.deepEqual(result.errors, [])
 const canonical = runProgram(source.replaceAll('LiesOn', 'IsOn'))
 assert.deepEqual(['a', 'b', 'c'].map(name => result.variables.get(name)),
   ['a', 'b', 'c'].map(name => canonical.variables.get(name)))
 f.field('IsOn').value = ''; emit(f.field('IsOn'), 'input')
 assert.deepEqual(getSettings().disabledBuiltinAliases, ['LiesOn'])
 assert.deepEqual(runProgram(source).errors.map(error => error.row), [2, 3, 4])
 assert.deepEqual(runProgram(source.replaceAll('LiesOn', 'IsOn')).errors, [])
 assert.deepEqual(functionSignatures('LiesOn'), [])
 assert.equal(functionSuggestions('Lies', 4), undefined)
 updateSettings(defaultSettings())
 assert.deepEqual(runProgram(source).errors, [])
})

test('default alias removal survives saving and restoration; reset restores the default names', t => {
 const f = fixture(t)
 f.field('Distance').value = 'MetricDistance'; emit(f.field('Distance'), 'input')
 let data
 const storage = { getItem: () => data, setItem(key, value) { data = value } }
 assert.equal(saveSettings(storage), true)
 updateSettings(defaultSettings())
 assert.deepEqual(runProgram('Dist((0,0),(3,4))').errors, [])
 loadSettings(storage); f.ui.render()
 assert.equal(f.field('Distance').value, 'MetricDistance')
 assert.ok(runProgram('Dist((0,0),(3,4))').errors.length)
 assert.equal(runProgram('MetricDistance((0,0),(3,4))').lineValues.get(1).value, 5)
 updateSettings(defaultSettings()); f.ui.render()
 assert.equal(f.field('Distance').value, 'Dist')
 assert.ok(runProgram('MetricDistance((0,0),(3,4))').errors.length)
})

test('aliases save while typing without replacing the field or normalizing unfinished input', t => {
 const f = fixture(t), input = f.field('Distance')
 for (const text of ['Metric', 'Metric, ', 'Metric, MetricDistance']) {
  input.value = text; emit(input, 'input')
  assert.equal(f.field('Distance'), input)
  assert.equal(input.value, text)
 }
 assert.deepEqual(getSettings().aliases, { Metric: 'Distance', MetricDistance: 'Distance' })
 input.value = 'Metric, invalid!'; emit(input, 'input')
 assert.match(f.messages.at(-1).text, /Invalid alias/)
 assert.equal(input.value, 'Metric, invalid!')
 assert.deepEqual(getSettings().aliases, { Metric: 'Distance', MetricDistance: 'Distance' })
 input.value = 'Metric, Restored'; emit(input, 'input')
 assert.deepEqual(getSettings().aliases, { Metric: 'Distance', Restored: 'Distance' })
 f.ui.render()
 const before = f.commits()
 input.value = 'Stale'; emit(input, 'input')
 assert.equal(f.commits(), before)
})

test('alias editing rejects duplicate and reserved names, permits moving an alias, and releases listeners', t => {
 const f = fixture(t)
 f.field('Circle').value = 'Dist'; emit(f.field('Circle'), 'input')
 assert.match(f.messages.at(-1).text, /Duplicate alias/)
 assert.equal(f.commits(), 0)
 f.field('Distance').value = ''; emit(f.field('Distance'), 'input')
 assert.deepEqual(getSettings().aliases, { Dist: 'Circle' })
 assert.deepEqual(getSettings().disabledBuiltinAliases, ['Dist'])
 assert.equal(runProgram('Dist((0,0),2)').lineValues.get(1).kind, 'curve')
 assert.equal(runProgram('Distance((0,0),(3,4))').lineValues.get(1).value, 5)
 f.field('Circle').value = 'Line'; emit(f.field('Circle'), 'input')
 assert.match(f.messages.at(-1).text, /reserved/)
 assert.equal(f.commits(), 1)
 f.ui.dispose(); emit(f.field('Circle'), 'input'); assert.equal(f.commits(), 1)
})

test('older settings keep default names and malformed default-removal data is rejected', t => {
 preferences(t)
 const old = defaultSettings(); delete old.disabledBuiltinAliases
 assert.deepEqual(validateSettings(old).disabledBuiltinAliases, [])
 for (const disabledBuiltinAliases of [null, 'Dist', ['Unknown'], ['Dist', 'Dist'], [3]]) {
  assert.equal(validateSettings({ ...old, disabledBuiltinAliases }), undefined)
 }
 const next = defaultSettings(); next.aliases = { MetricDistance: 'Dist' }; next.disabledBuiltinAliases = ['Dist']
 assert.equal(updateSettings(next), true)
 assert.equal(runProgram('MetricDistance((0,0),(3,4))').lineValues.get(1).value, 5)
 assert.ok(runProgram('Dist((0,0),(3,4))').errors.length)
})

test('changing only default alias activation reevaluates the open document and can recover', t => {
 preferences(t)
 const app = pointApp(t, 'd=Dist((0,0),(3,4))\ne=Distance((0,0),(3,4))')
 assert.equal(app.errors.textContent, '')
 const next = defaultSettings(); next.disabledBuiltinAliases = ['Dist']; updateSettings(next)
 assert.match(app.errors.textContent, /Dist/)
 updateSettings(defaultSettings())
 assert.equal(app.errors.textContent, '')
})

test('function alias settings show readable names and accept both search spellings', t => {
 const f = fixture(t)
 for (const query of ['Radical Axis', 'RadicalAxis']) {
  f.search.value = query; emit(f.search, 'input')
  assert.equal(f.list.children.filter(row => !row.hidden).length, 1)
  assert.ok(f.field('RadicalAxis'))
 }
 assert.equal(f.field('Arcsinh'), null)
 assert.equal(f.field('RadicalAxis').parentElement.children[1].textContent, 'RadicalAxis')
})


test('alias settings reject recased duplicates and built-in names while preserving editable spelling', t => {
 const f = fixture(t)
 f.field('Distance').value = 'dIsT'; emit(f.field('Distance'), 'input')
 assert.equal(runProgram('DIST((0,0),(3,4))').lineValues.get(1).value, 5)
 f.field('Circle').value = 'DIST'; emit(f.field('Circle'), 'input')
 assert.match(f.messages.at(-1).text, /Duplicate alias/)
 f.field('Circle').value = 'lInE'; emit(f.field('Circle'), 'input')
 assert.match(f.messages.at(-1).text, /reserved/)
 assert.equal(f.field('Distance').value, 'dIsT')
})
