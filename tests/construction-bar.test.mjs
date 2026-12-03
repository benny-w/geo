/* Every default tool shares the next-step bar; construction clicks never consume pans. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { pointApp, emit } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
const { constructionTools } = await import(moduleUrl('src/construction-tools.ts'))

const click = (app, x, y = 320) => { app.pointer('pointerdown', x, y); app.pointer('pointerup', x, y) }

for (const mode of Object.keys(constructionTools).filter(mode => mode !== 'pointer')) {
 test(`${mode} shows a next step and permits panning without constructing or moving objects`, t => {
  const app = pointApp(t, 'A=(0,0)')
  emit(app.tools[mode], 'click')
  assert.equal(app.commandDialog.hidden, false)
  assert.ok(app.commandFields.status.textContent)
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
 click(app, 500)
 assert.match(app.commandFields.status.textContent, /second point/)
 click(app, 620)
 assert.match(app.commandFields.status.textContent, /first point/)
 emit(app.tools.circleRadius, 'click')
 assert.match(app.commandFields.status.textContent, /center/)
 click(app, 500)
 assert.equal(app.commandFields.status.textContent, '')
 assert.equal(app.numberInput.hidden, false)
 app.numberField.value = '2'; emit(app.numberField, 'input'); emit(app.numberForm, 'submit')
 assert.equal(app.numberInput.hidden, true)
 assert.match(app.commandFields.status.textContent, /center/)
 emit(app.commandFields.cancel, 'click')
 assert.equal(app.commandDialog.hidden, true)
 assert.equal(app.tools.pointer.attributes['aria-pressed'], 'true')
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
