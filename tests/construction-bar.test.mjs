/* Every default tool shares the next-step bar; construction clicks never consume pans. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { pointApp, emit } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
const { constructionTools } = await import(moduleUrl('src/construction-tools.ts'))
const { defaultSettings, getSettings, updateSettings } = await import(moduleUrl('src/settings/model.ts'))

const click = (app, x, y = 320) => { app.pointer('pointerdown', x, y); app.pointer('pointerup', x, y) }

for (const mode of Object.keys(constructionTools).filter(mode => mode !== 'pointer')) {
 test(`Escape exits ${mode} at Step 1 from its toolbar button`, t => {
  const app = pointApp(t, 'A=(0,0)')
  emit(app.tools[mode], 'click'); app.tools[mode].focus()
  emit(app.input.ownerDocument, 'keydown', { key: 'Escape' })
  assert.equal(app.commandDialog.hidden, true)
  assert.equal(app.tools.pointer.attributes['aria-pressed'], 'true')
  assert.equal(app.classes.has('construction-mode'), false)
  assert.equal(app.input.ownerDocument.activeElement, app.canvas)
  assertEditorSource(app.input, 'A=(0,0)')
 })
}

test('Escape cancels unfinished inputs first, then exits a default tool from Step 1', t => {
 const app = pointApp(t, '')
 emit(app.tools.line, 'click'); click(app, 500)
 emit(app.input.ownerDocument, 'keydown', { key: 'Escape' })
 assertEditorSource(app.input, '')
 assert.equal(app.commandDialog.hidden, false)
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 emit(app.input.ownerDocument, 'keydown', { key: 'Escape' })
 assert.equal(app.commandDialog.hidden, true)
 assert.equal(app.tools.pointer.attributes['aria-pressed'], 'true')
})

test('Escape exits Step 1 after a completed construction without undoing its output', t => {
 const app = pointApp(t, '')
 emit(app.tools.point, 'click'); click(app, 500)
 const completed = app.input.value
 emit(app.input.ownerDocument, 'keydown', { key: 'Escape' })
 assert.equal(app.commandDialog.hidden, true)
 assert.equal(app.constructionFeedback.textContent, '')
 assert.equal(app.tools.pointer.attributes['aria-pressed'], 'true')
 assert.equal(app.input.value, completed)
 app.undo(); assertEditorSource(app.input, '')
})

test('Escape at Step 1 immediately clears a point placement preview', t => {
 const app = pointApp(t, '')
 emit(app.tools.point, 'click'); app.pointer('pointermove', 500)
 app.calls.length = 0; app.browser.flush()
 assert.ok(app.calls.some(([name,,,radius]) => name === 'arc' && radius === 3))
 app.canvas.focus()
 emit(app.input.ownerDocument, 'keydown', { key: 'Escape' })
 app.calls.length = 0; app.browser.flush()
 assert.ok(app.calls.some(([name]) => name === 'clearRect'), 'exiting schedules a canvas redraw')
 assert.equal(app.calls.some(([name,,,radius]) => name === 'arc' && radius === 3), false)
})

for (const mode of Object.keys(constructionTools).filter(mode => mode !== 'pointer')) {
 test(`${mode} shows a next step and permits panning without constructing or moving objects`, t => {
  const app = pointApp(t, 'A=(0,0)')
  emit(app.tools[mode], 'click')
  assert.equal(app.commandDialog.hidden, false)
  assert.ok(app.commandFields.status.textContent)
  assert.equal(app.commandFields.step.textContent, 'Step 1')
  assert.equal(app.commandForm.hidden, true)
  app.drag(700, 760)
  assertEditorSource(app.input, 'A=(0,0)')
  assert.deepEqual(app.dots(), [[460,300]])
  assert.equal(app.commandDialog.hidden, false)
  app.undo()
  assert.deepEqual(app.dots(), [[400,300]])
 })
}

test('the bar follows line, circle, and numeric construction steps and resets for the next object', t => {
 const app = pointApp(t, 'A=(0,0)\nB=(2,0)')
 emit(app.tools.line, 'click')
 assert.match(app.commandFields.status.textContent, /first point/)
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 click(app, 500)
 assert.match(app.commandFields.status.textContent, /second point/)
 assert.equal(app.commandFields.step.textContent, 'Step 2')
 assert.equal(app.constructionFeedback.textContent, '')
 click(app, 620)
 assert.match(app.commandFields.status.textContent, /first point/)
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assert.equal(app.constructionFeedback.textContent, 'Construction complete')
 emit(app.tools.circleRadius, 'click')
 assert.match(app.commandFields.status.textContent, /center/)
 click(app, 500)
 assert.equal(app.commandFields.status.textContent, '')
 assert.equal(app.numberInput.hidden, false)
 assert.equal(app.commandFields.step.textContent, 'Step 2')
 app.numberField.value = '2'; emit(app.numberField, 'input'); emit(app.numberForm, 'submit')
 assert.equal(app.numberInput.hidden, true)
 assert.match(app.commandFields.status.textContent, /center/)
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 emit(app.commandFields.cancel, 'click')
 assert.equal(app.commandDialog.hidden, true)
 assert.equal(app.tools.pointer.attributes['aria-pressed'], 'true')
})

for (const returnToSelect of [false, true]) test(`point creation keeps feedback only in a persistent tool with return to Select ${returnToSelect}`, t => {
 t.mock.timers.enable({ apis: ['setTimeout'] })
 const settings = defaultSettings(); settings.canvas.returnToSelect = returnToSelect
 const previous = getSettings()
 updateSettings(settings); t.after(() => updateSettings(previous))
 const app = pointApp(t, 'P=')
 emit(app.tools.point, 'click'); click(app, 500)
 assert.match(app.input.value, /P=\(0, 0\)/)
 assert.equal(app.commandDialog.hidden, returnToSelect)
 assert.equal(app.constructionFeedback.parentElement, app.commandDialog)
 assert.equal(app.commandFields.step.hidden, returnToSelect)
 assert.equal(app.constructionFeedback.textContent, returnToSelect ? '' : 'Point P created')
 t.mock.timers.tick(60000)
 app.flush()
 assert.equal(app.constructionFeedback.textContent, returnToSelect ? '' : 'Point P created')
 assert.equal(app.commandDialog.hidden, returnToSelect)
 app.drag(800, 860)
 assert.equal(app.constructionFeedback.textContent, returnToSelect ? '' : 'Point P created', 'panning preserves the feedback state')
 emit(app.tools.point, 'click'); click(app, 620)
 assert.equal(app.constructionFeedback.textContent, returnToSelect ? '' : 'Point A created')
 t.mock.timers.tick(1000)
 assert.equal(app.constructionFeedback.textContent, returnToSelect ? '' : 'Point A created')
 t.mock.timers.tick(60000)
 assert.equal(app.constructionFeedback.textContent, returnToSelect ? '' : 'Point A created')
 assert.equal(app.commandDialog.hidden, returnToSelect)
 emit(app.tools.point, 'click'); click(app, 740)
 assert.equal(app.constructionFeedback.textContent, returnToSelect ? '' : 'Point B created')
 app.dispose()
 assert.equal(app.constructionFeedback.textContent, '')
 t.mock.timers.tick(3000)
 assert.equal(app.constructionFeedback.textContent, '')
})

for (const returnToSelect of [false, true]) {
 for (const tool of ['line', 'pointer', 'command:Graph']) test(`switching to ${tool} clears completion feedback with return to Select ${returnToSelect}`, t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const previous = getSettings(), settings = defaultSettings()
  settings.canvas.returnToSelect = returnToSelect
  settings.toolbar.push({ name: 'Graph', buttons: ['command:Graph'] })
  updateSettings(settings); t.after(() => updateSettings(previous))
  const app = pointApp(t, '')
  emit(app.toolbar.querySelector('[data-choice="point"]'), 'click'); click(app, 500)
  const source = app.input.value
  assert.equal(app.constructionFeedback.textContent, returnToSelect ? '' : 'Point A created')
  emit(tool === 'pointer' ? app.tools.pointer : app.toolbar.querySelector(`[data-choice="${tool}"]`), 'click')
  assert.equal(app.constructionFeedback.textContent, '')
  assert.equal(app.commandDialog.hidden, tool === 'pointer')
  assert.equal(app.input.value, source)
  t.mock.timers.tick(3000)
  assert.equal(app.commandDialog.hidden, tool === 'pointer')
 })
}

test('confirmation persists until a repeated construction takes its first input', t => {
 t.mock.timers.enable({ apis: ['setTimeout'] })
 const app = pointApp(t, 'A=(0,0)\nB=(2,0)')
 emit(app.tools.line, 'click'); click(app, 500); click(app, 620)
 assert.equal(app.constructionFeedback.textContent, 'Construction complete')
 assert.ok(app.commandDialog.children.indexOf(app.constructionFeedback) < app.commandDialog.children.indexOf(app.commandFields.step))
 assert.equal(app.commandFields.step.hidden, false)
 t.mock.timers.tick(60000)
 assert.equal(app.constructionFeedback.textContent, 'Construction complete')
 click(app, 740)
 assert.equal(app.commandFields.step.textContent, 'Step 2')
 assert.equal(app.constructionFeedback.textContent, '')
 t.mock.timers.tick(3000)
 assert.equal(app.constructionFeedback.textContent, '')
 assert.equal(app.commandDialog.hidden, false)
 assert.equal(app.commandFields.step.hidden, false)
 assert.equal(app.commandFields.step.textContent, 'Step 2')
})

test('returning to Select hides the command bar immediately and leaves the output undoable', t => {
 const previous = getSettings(), settings = defaultSettings(); settings.canvas.returnToSelect = true
 updateSettings(settings); t.after(() => updateSettings(previous))
 const app = pointApp(t, '')
 emit(app.tools.point, 'click'); click(app, 500)
 assert.equal(app.commandDialog.hidden, true)
 assert.equal(app.commandFields.heading.hidden, true)
 assert.equal(app.commandFields.status.hidden, true)
 assert.equal(app.commandForm.hidden, true)
 assert.equal(app.constructionFeedback.textContent, '')
 assert.match(app.input.value, /A = \(0, 0\)/)
 app.undo(); assertEditorSource(app.input, '')
 app.undo(true); assert.match(app.input.value, /A = \(0, 0\)/)
 assert.equal(app.commandDialog.hidden, true)
})

function catalogApp(t, command, source = '') {
 const settings = defaultSettings(); settings.toolbar = [{ name: 'Construction', buttons: [`command:${command}`] }]
 const previous = getSettings()
 updateSettings(settings); t.after(() => updateSettings(previous))
 const app = pointApp(t, source)
 emit(app.toolbar.querySelector('.tool-primary'), 'click')
 return app
}

for (const catalog of [false, true]) test(`construction inputs share a color regardless of pick order (catalog ${catalog})`, t => {
 const source = 'A=(0,0)\nB=(2,0)'
 const app = catalog ? catalogApp(t, 'Orthocenter', source) : pointApp(t, source)
 if (!catalog) emit(app.tools.circleThree, 'click')
 const initialColor = app.commandFields.status.style.color
 click(app, 500); click(app, 620)
 app.calls.length = 0; app.pointer('pointermove', 950, 590); app.browser.flush()
 const colors = app.calls.filter(([name,,width]) => name === 'stroke' && width === 1.5).map(([,color]) => color)
 assert.equal(colors.length, 2)
 assert.equal(colors[0], colors[1])
 assert.equal(app.commandFields.status.style.color, initialColor)
 assert.equal(colors[0], initialColor)
})

test('catalog confirmation clears when the repeated construction selects its first object', t => {
 t.mock.timers.enable({ apis: ['setTimeout'] })
 const app = catalogApp(t, 'Orthocenter', 'A=(0,0)\nB=(2,0)\nC=(1,2)')
 click(app, 500); click(app, 620); click(app, 560, 200)
 assert.match(app.constructionFeedback.textContent, /^Point .+ created$/)
 t.mock.timers.tick(60000)
 assert.ok(app.constructionFeedback.textContent)
 click(app, 500)
 assert.equal(app.constructionFeedback.textContent, '')
 assert.equal(app.commandFields.step.textContent, 'Step 2')
})

for (const command of ['Restrict', 'Orthocenter', 'Graph', 'Slider']) test(`Escape exits ${command} at Step 1 from the canvas`, t => {
 const app = catalogApp(t, command, 'A=(0,0)')
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 app.canvas.focus()
 emit(app.input.ownerDocument, 'keydown', { key: 'Escape' })
 assert.equal(app.commandDialog.hidden, true)
 assert.equal(app.classes.has('construction-mode'), false)
 assertEditorSource(app.input, 'A=(0,0)')
})

test('catalog step numbers follow selection order when a numeric argument comes before an object', t => {
 const app = catalogApp(t, 'Rotate', 'A=(0,0)\nB=(2,0)')
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 click(app, 500)
 assert.equal(app.commandFields.step.textContent, 'Step 2')
 click(app, 620)
 assert.equal(app.commandFields.step.textContent, 'Step 3')
 const input = app.commandFields.fields.querySelector('input')
 input.value = '90'; emit(input, 'input'); emit(app.commandForm, 'submit')
 assert.match(app.input.value, /Rotate\(A, 90, B\)/)
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assert.match(app.constructionFeedback.textContent, /^Point .+ created$/)
})

for (const command of ['Polygon', 'Region']) test(`${command} vertex steps keep counting until completion and restart`, t => {
 const app = catalogApp(t, command)
 for (const [index, [x, y]] of [[500,320], [740,320], [740,140], [500,140]].entries()) {
  assert.equal(app.commandFields.step.textContent, `Step ${index + 1}`)
  click(app, x, y)
 }
 assert.equal(app.commandFields.step.textContent, 'Step 5')
 if (command === 'Polygon') click(app, 500, 320)
 else {
  assert.equal(app.commandFields.submit.textContent, 'Finish')
  emit(app.commandForm, 'submit')
 }
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assert.equal(app.constructionFeedback.textContent, 'Construction complete')
})

test('value entry and direction selection each advance a step, while invalid inputs stay put', t => {
 const app = catalogApp(t, 'RegularPolygon', 'A=(0,0)\nB=(2,0)')
 click(app, 500); click(app, 620)
 assert.equal(app.commandFields.step.textContent, 'Step 3')
 const input = app.commandFields.fields.querySelector('input')
 input.value = '2'; emit(input, 'input'); emit(app.commandForm, 'submit')
 assert.equal(app.commandFields.step.textContent, 'Step 3')
 assert.equal(app.constructionFeedback.textContent, '')
 input.value = '4'; emit(input, 'input'); emit(app.commandForm, 'submit')
 assert.equal(app.commandFields.step.textContent, 'Step 4')
 click(app, 560, 200)
 assert.equal(app.errors.textContent, '')
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assert.equal(app.constructionFeedback.textContent, 'Construction complete')
})

test('failed constructions do not show a creation confirmation', t => {
 const app = catalogApp(t, 'Graph')
 const input = app.commandFields.fields.querySelector('input')
 input.value = 'invalid'; emit(input, 'input'); emit(app.commandForm, 'submit')
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assert.ok(app.commandFields.error.textContent)
 assert.equal(app.constructionFeedback.textContent, '')
})

test('panning and cancelled pans preserve an unfinished construction, its undo group, and preview', t => {
 const app = pointApp(t, '')
 emit(app.tools.line, 'click'); click(app, 500)
 const pending = app.input.value
 app.drag(700, 760)
 assert.equal(app.input.value, pending)
 assert.match(app.commandFields.status.textContent, /second point/)
 assert.deepEqual(app.dots(), [[460,300]])
 app.drag(800, 860, 320, 'pointercancel')
 assert.deepEqual(app.dots(), [[460,300]])
 click(app, 680)
 assert.match(app.input.value, /Line\(A, B\)/)
 app.undo(); assertEditorSource(app.input, '')
 app.undo(true); assert.match(app.input.value, /Line\(A, B\)/)
})

test('numeric construction inputs leave panning and idle pointer-centered zoom available', t => {
 const app = pointApp(t, '')
 emit(app.tools.circleRadius, 'click'); click(app, 500)
 app.numberField.value = '2'; emit(app.numberField, 'input')
 const source = app.input.value
 app.drag(700, 760)
 assert.equal(app.input.value, source)
 assert.deepEqual(app.dots(), [[460,300]])
 emit(app.canvas, 'wheel', { clientX: 500, clientY: 320, deltaY: -Math.log(2) / 0.001, deltaMode: 0 })
 assert.deepEqual(app.dots(), [[520,300]])
 assert.equal(app.numberInput.hidden, false)
 emit(app.numberForm, 'submit')
 assert.match(app.input.value, /Circle\(A, 2\)/)
 assert.equal(app.errors.textContent, '')
})

test('TriangleCenter index entry shows the center name live and clears stale tips', async t => {
 const {defaultSettings,updateSettings}=await import(moduleUrl('src/settings/model.ts'))
 const settings=defaultSettings();settings.toolbar=[{name:'Centers',buttons:['command:TriangleCenter']}]
 updateSettings(settings);t.after(()=>updateSettings(defaultSettings()))
 const app=pointApp(t,'A=(0,0)\nB=(4,0)\nC=(1,3)\nO=')
 emit(app.toolbar.querySelector('.tool-primary'),'click')
 click(app,500);click(app,740);click(app,560,140)
 const input=app.commandFields.fields.querySelector('input')
 assert.ok(input)
 for(const [text,tip] of [['3','X(3): Circumcenter'],['4','X(4): Orthocenter'],['',''],['201','']]) {
  input.value=text;emit(input,'input');assert.equal(app.commandFields.status.textContent,tip)
 }
 input.value='3';emit(input,'input');emit(app.commandForm,'submit')
 assert.match(app.input.value,/O=TriangleCenter\(A, B, C, 3\)/)
 assert.equal(app.errors.textContent,'')
})

test('every catalog tool keeps its construction bar when background saving flushes the app', async t => {
 const { menuToolbarButtons: toolbarButtons } = await import(moduleUrl('src/settings/toolbar.ts'))
 const previous = getSettings(), settings = defaultSettings()
 settings.toolbar = [{ name: 'All tools', buttons: toolbarButtons.map(tool => tool.id) }]
 updateSettings(settings); t.after(() => updateSettings(previous))
 const app = pointApp(t, 'A=(0,0)\nB=(4,0)\nC=(1,3)')
 for (const tool of toolbarButtons.filter(tool => tool.id !== 'pointer')) {
  emit(app.toolbar.querySelector(`[data-choice="${tool.id}"]`), 'click')
  const before = [app.commandFields.heading.textContent, app.commandFields.step.textContent, app.commandFields.status.textContent]
  app.flush()
  assert.equal(app.commandDialog.hidden, false, tool.id)
  assert.deepEqual([app.commandFields.heading.textContent, app.commandFields.step.textContent, app.commandFields.status.textContent], before, tool.id)
  assert.equal(app.classes.has('construction-mode'), true, tool.id)
 }
})

test('background saves retain TriangleCenter value entry and provisional inputs', t => {
 const app = catalogApp(t, 'TriangleCenter')
 click(app, 500); click(app, 740); click(app, 560, 140)
 const source = app.input.value, field = app.commandFields.fields.querySelector('input')
 field.value = '3'; emit(field, 'input')
 app.flush()
 assert.equal(app.input.value, source)
 assert.equal(app.commandFields.fields.querySelector('input'), field)
 assert.equal(field.value, '3')
 assert.equal(app.commandDialog.hidden, false)
 emit(app.commandForm, 'submit')
 assert.equal(app.errors.textContent, '')
 assert.match(app.input.value, /TriangleCenter\(A, B, C, 3\)/)
 app.undo(); assertEditorSource(app.input, '')
})
