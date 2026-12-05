/* Construction navigation restores inputs without navigating the project's history. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pointApp, emit } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { moduleUrl } from './helpers/load-source.mjs'
const { defaultSettings, getSettings, updateSettings, appearancePresets } = await import(moduleUrl('src/settings/model.ts'))

const click = (app, x, y = 320) => { app.pointer('pointerdown', x, y); app.pointer('pointerup', x, y) }
const back = app => emit(app.commandFields.back, 'click')
function key(app, properties = {}) {
 app.canvas.focus()
 emit(app.input.ownerDocument, 'keydown', { key: 'Escape', ...properties })
}
function commandApp(t, command, source = '') {
 const previous = getSettings(), settings = defaultSettings()
 settings.appearance = { ...appearancePresets.Classic }
 settings.toolbar = [{ name: 'Move', buttons: ['pointer'] }, { name: 'Tool', buttons: [`command:${command}`] }]
 updateSettings(settings); t.after(() => updateSettings(previous))
 const app = pointApp(t, source)
 emit(app.toolbar.querySelector('[data-panel="1"]').querySelector('.tool-primary'), 'click')
 return app
}
function value(app, index, text) {
 const input = app.commandFields.fields.querySelector(`[data-field="${index}"]`)
 assert.ok(input); input.value = text; emit(input, 'input')
}
function chooseRestriction(app, label) {
 const option = app.commandFields.method.descendants().find(element => element.tag === 'option' && element.textContent === label)
 assert.ok(option, label)
 app.commandFields.method.value = option.value; emit(app.commandFields.method, 'change')
}

for (const mode of ['circleThree', 'polygon', 'conic']) test(`${mode} Back removes only the latest new point and permits a replacement`, t => {
 const app = pointApp(t, 'P=(0,0)')
 emit(app.tools[mode], 'click')
 assert.equal(app.commandFields.back.hidden, true)
 click(app, 500); click(app, 620)
 assert.equal(app.commandFields.step.textContent, 'Step 3')
 assert.equal(app.commandFields.back.hidden, false)
 back(app)
 assert.equal(app.commandFields.step.textContent, 'Step 2')
 assertEditorSource(app.input, 'P=(0,0)')
 assert.deepEqual(app.dots(), [[400,300]])
 click(app, 560, 200)
 assert.equal(app.commandFields.step.textContent, 'Step 3')
 assert.match(app.input.value, /A = \(1, 2\)/)
 back(app); back(app)
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assert.equal(app.commandFields.back.hidden, true)
 assertEditorSource(app.input, 'P=(0,0)')
})

test('Back restores standalone point names and retains precision and Point() state', t => {
 const source = 'P=Point()\n(1.23456789,2.3456789)', app = pointApp(t, source)
 emit(app.tools.circleThree, 'click')
 click(app, 500)
 click(app, 500 + 1.23456789 * 60, 320 - 2.3456789 * 60)
 assert.match(app.input.value, /A = \(1.23456789,2.3456789\)/)
 back(app)
 assertEditorSource(app.input, source)
 back(app)
 assertEditorSource(app.input, source)
 const dots = app.dots()
 assert.ok(dots.some(([x,y]) => Math.hypot(x - (400 + 1.23456789 * 60), y - (300 - 2.3456789 * 60)) < 1e-7))
 assert.ok(dots.some(([x,y]) => x === 400 && y === 300))
})

for (const mode of ['circleRadius', 'segmentLength']) test(`${mode} Back closes value entry and removes its provisional starting point`, t => {
 const app = pointApp(t, '')
 emit(app.tools[mode], 'click'); click(app, 500)
 app.numberField.value = '3'; emit(app.numberField, 'input')
 assert.equal(app.numberInput.hidden, false)
 back(app)
 assert.equal(app.numberInput.hidden, true)
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assertEditorSource(app.input, '')
 click(app, 620)
 assert.equal(app.numberInput.hidden, false)
 assert.equal(app.numberField.value, '')
})

test('Back restores catalog overload inference so a triangle can replace three-point input', t => {
 const source = 'A=(0,0)\nB=(4,0)\nC=(1,3)\np=Polygon(A,B,C)', app = commandApp(t, 'Orthocenter', source)
 click(app, 500)
 assert.equal(app.commandFields.step.textContent, 'Step 2')
 back(app)
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assert.match(app.commandFields.status.textContent, /vertex or triangle/)
 click(app, 560, 280)
 assert.match(app.input.value, /Orthocenter\(p\)/)
 assert.equal(app.errors.textContent, '')
})

test('Back revisits confirmed numeric values without turning them into project undo steps', t => {
 const app = commandApp(t, 'Slider')
 value(app, 0, '0'); emit(app.commandForm, 'submit')
 value(app, 1, '10')
 assert.equal(app.commandFields.step.textContent, 'Step 2')
 assert.equal(app.commandFields.fields.querySelector('input').value, '10')
 back(app)
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assert.equal(app.commandFields.fields.querySelector('input').value, '0')
 emit(app.commandForm, 'submit'); value(app, 1, '8'); emit(app.commandForm, 'submit')
 assert.match(app.input.value, /Slider\(0, 8\)/)
 app.undo(); assertEditorSource(app.input, '')
 app.undo(true); assert.match(app.input.value, /Slider\(0, 8\)/)
})

test('Back returns from polygon direction to sides, then steps through its selected vertices', t => {
 const app = commandApp(t, 'RegularPolygon')
 click(app, 500); click(app, 620)
 value(app, 2, '4'); emit(app.commandForm, 'submit')
 assert.equal(app.commandFields.step.textContent, 'Step 4')
 back(app)
 assert.equal(app.commandFields.step.textContent, 'Step 3')
 assert.equal(app.commandFields.fields.querySelector('input').value, '4')
 back(app)
 assert.equal(app.commandFields.step.textContent, 'Step 2')
 assertEditorSource(app.input, 'A = (0, 0)')
 back(app)
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assertEditorSource(app.input, '')
})

test('restriction Back revisits object inputs, type choice, and its original target', t => {
 const app = commandApp(t, 'Restrict', 'P=(0,0)\nA=(2,0)')
 click(app, 500); chooseRestriction(app, 'Distance'); click(app, 620)
 assert.equal(app.commandFields.step.textContent, 'Step 4')
 back(app)
 assert.equal(app.commandFields.step.textContent, 'Step 3')
 assert.match(app.commandFields.status.textContent, /first point/)
 back(app)
 assert.equal(app.commandFields.step.textContent, 'Step 2')
 assert.equal(app.commandFields.status.textContent, 'Choose restriction type for P')
 chooseRestriction(app, 'Y coordinate')
 assert.equal(app.commandFields.step.textContent, 'Step 3')
 back(app); back(app)
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assert.equal(app.commandFields.method.hidden, true)
 assertEditorSource(app.input, 'P=(0,0)\nA=(2,0)')
})

test('changing restriction type clears discarded navigation and provisional input names', t => {
 const source = 'P=(0,0)\n(2,0)', app = commandApp(t, 'Restrict', source)
 click(app, 500); chooseRestriction(app, 'Distance'); click(app, 620)
 assert.match(app.input.value, /A =/)
 chooseRestriction(app, 'X coordinate')
 assertEditorSource(app.input, source)
 back(app)
 assert.equal(app.commandFields.status.textContent, 'Choose restriction type for P')
 back(app)
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assertEditorSource(app.input, source)
})

test('Back preserves intervening panning and completion still creates one document undo step', t => {
 const app = pointApp(t, 'P=Point()')
 app.edit('P=Point()\nn=7')
 emit(app.tools.circleThree, 'click'); click(app, 500); click(app, 620)
 app.drag(800, 860)
 back(app)
 assert.equal(app.commandFields.step.textContent, 'Step 2')
 assert.deepEqual(app.dots(), [[460,300]])
 click(app, 620, 200); click(app, 740)
 assert.match(app.input.value, /Circle\(P, A, B\)/)
 app.undo(); assertEditorSource(app.input, 'P=Point()\nn=7')
 assert.deepEqual(app.dots(), [[460,300]])
 app.undo(); assert.deepEqual(app.dots(), [[400,300]])
 app.undo(); assertEditorSource(app.input, 'P=Point()')
})

for (const modifier of ['ctrlKey', 'metaKey']) for (const created of [false, true]) {
 test(`${modifier}+Z restarts intermediate construction steps without undoing the project (new points ${created})`, t => {
  const source = 'A=(0,0)\nB=(2,0)', app = pointApp(t, source)
  app.edit(`${source}\nn=7`)
  emit(app.tools.polygon, 'click')
  click(app, created ? 560 : 500, created ? 200 : 320)
  click(app, created ? 680 : 620, created ? 200 : 320)
  key(app, { key: 'z', [modifier]: true })
  assertEditorSource(app.input, `${source}\nn=7`)
  assert.equal(app.commandDialog.hidden, false)
  assert.equal(app.commandFields.step.textContent, 'Step 1')
  assert.equal(app.commandFields.back.hidden, true)
  key(app, { key: 'z', [modifier]: true })
  assertEditorSource(app.input, `${source}\nn=7`)
  app.undo(); assertEditorSource(app.input, source)
 })
}

test('Escape restarts all intermediate steps, including catalog tools, then exits at Step 1', t => {
 const app = commandApp(t, 'Orthocenter')
 click(app, 500); click(app, 620)
 assert.equal(app.commandFields.step.textContent, 'Step 3')
 key(app)
 assertEditorSource(app.input, '')
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assert.equal(app.commandDialog.hidden, false)
 assert.equal(app.classes.has('construction-mode'), true)
 key(app)
 assert.equal(app.commandDialog.hidden, true)
 assert.equal(app.tools.pointer.attributes['aria-pressed'], 'true')
})

test('Ctrl+Z in a construction value field resets inputs while unrelated fields retain their own undo', t => {
 const app = commandApp(t, 'RegularPolygon', 'P=(0,0)')
 app.edit('P=(0,0)\nn=7')
 emit(app.toolbar.querySelector('[data-panel="1"]').querySelector('.tool-primary'), 'click')
 click(app, 500); click(app, 620)
 const text = app.input.value
 const other = app.input.ownerDocument.createElement('input'); other.focus()
 emit(app.input.ownerDocument, 'keydown', { key: 'z', ctrlKey: true })
 assert.equal(app.input.value, text)
 value(app, 2, '5')
 emit(app.commandDialog, 'keydown', { key: 'z', ctrlKey: true })
 assertEditorSource(app.input, 'P=(0,0)\nn=7')
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 app.undo(); assertEditorSource(app.input, 'P=(0,0)')
})

test('Ctrl+Z at Step 1 undoes a completed point and stays in the tool', t => {
 const app = pointApp(t, '')
 emit(app.tools.point, 'click'); click(app, 500)
 const completed = app.input.value
 key(app, { key: 'z', ctrlKey: true })
 assertEditorSource(app.input, '')
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assert.equal(app.commandDialog.hidden, false)
 assert.equal(app.tools.point.attributes['aria-pressed'], 'true')
 assert.equal(app.constructionFeedback.textContent, '')
 app.undo(true); assert.equal(app.input.value, completed)
})

test('failed scalar submissions do not create a spurious Back step', t => {
 const app = commandApp(t, 'Graph')
 value(app, 0, 'invalid'); emit(app.commandForm, 'submit')
 assert.ok(app.commandFields.error.textContent)
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assert.equal(app.commandFields.back.hidden, true)
})

for (const modifier of ['ctrlKey', 'metaKey']) test(`${modifier}+Z exits a fresh Step 1 without undoing an earlier edit`, t => {
 const app = pointApp(t, 'P=(0,0)')
 app.edit('P=(0,0)\nn=7')
 emit(app.tools.line, 'click')
 key(app, { key: 'z', [modifier]: true })
 assert.equal(app.commandDialog.hidden, true)
 assert.equal(app.tools.pointer.attributes['aria-pressed'], 'true')
 assertEditorSource(app.input, 'P=(0,0)\nn=7')
 app.undo(); assertEditorSource(app.input, 'P=(0,0)')
})

test('undoing a completed line removes its generated points as one step and leaves Line active', t => {
 const app = pointApp(t, 'n=1')
 app.edit('n=2')
 emit(app.tools.line, 'click'); click(app, 500); click(app, 620)
 assert.match(app.input.value, /Line\(A, B\)/)
 key(app, { key: 'z', ctrlKey: true })
 assertEditorSource(app.input, 'n=2')
 assert.equal(app.tools.line.attributes['aria-pressed'], 'true')
 assert.equal(app.commandDialog.hidden, false)
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assert.deepEqual(app.dots(), [])
 key(app, { key: 'z', ctrlKey: true })
 assert.equal(app.commandDialog.hidden, true)
 assertEditorSource(app.input, 'n=2')
 app.undo(); assertEditorSource(app.input, 'n=1')
})

test('Ctrl+Z in a catalog value field undoes a completed construction while retaining that tool', t => {
 const app = commandApp(t, 'Graph', 'P=(0,0)')
 value(app, 0, 'y=1'); emit(app.commandForm, 'submit')
 emit(app.commandDialog, 'keydown', { key: 'z', ctrlKey: true })
 assertEditorSource(app.input, 'P=(0,0)')
 assert.equal(app.commandDialog.hidden, false)
 assert.equal(app.commandFields.heading.textContent, 'Graph')
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assert.equal(app.commandFields.fields.querySelector('input').value, '')
 assert.equal(app.classes.has('construction-mode'), true)
 emit(app.commandDialog, 'keydown', { key: 'z', ctrlKey: true })
 assert.equal(app.commandDialog.hidden, true)
 assertEditorSource(app.input, 'P=(0,0)')
})

test('Ctrl+Z undoes a completed restriction and restores its Point() input while keeping Restrict active', t => {
 const app = commandApp(t, 'Restrict', 'P=Point()')
 click(app, 500); chooseRestriction(app, 'Y coordinate'); click(app, 500); value(app, 2, '2'); emit(app.commandForm, 'submit')
 assert.match(app.input.value, /Restrict\(/)
 key(app, { key: 'z', ctrlKey: true })
 assertEditorSource(app.input, 'P=Point()')
 assert.deepEqual(app.dots(), [[400,300]])
 assert.equal(app.commandFields.heading.textContent, 'Restrict')
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assert.equal(app.classes.has('construction-mode'), true)
})

test('returning to Step 1 with Back starts a fresh construction rather than undoing the previous output', t => {
 const app = pointApp(t, '')
 emit(app.tools.line, 'click'); click(app, 500); click(app, 620)
 const completed = app.input.value
 click(app, 500); back(app)
 key(app, { key: 'z', ctrlKey: true })
 assert.equal(app.input.value, completed)
 assert.equal(app.commandDialog.hidden, true)
})

test('Ctrl+Z after a post-construction pan exits without undoing the pan as if it were the construction', t => {
 const app = pointApp(t, '')
 emit(app.tools.point, 'click'); click(app, 500)
 const completed = app.input.value
 app.drag(700, 760)
 key(app, { key: 'z', ctrlKey: true })
 assert.equal(app.input.value, completed)
 assert.equal(app.commandDialog.hidden, true)
 assert.deepEqual(app.dots(), [[460,300]])
 app.undo(); assert.deepEqual(app.dots(), [[400,300]])
 app.undo(); assertEditorSource(app.input, '')
})

test('Back and its divider appear after all instruction controls and hide together at Step 1', t => {
 const app = commandApp(t, 'RegularPolygon', 'A=(0,0)\nB=(2,0)')
 assert.equal(app.commandFields['name-divider'].hidden, false)
 assert.equal(app.commandFields['back-divider'].hidden, true)
 click(app, 500); click(app, 620)
 const children = app.commandDialog.children
 assert.ok(children.indexOf(app.commandFields['name-divider']) < children.indexOf(app.commandFields.step))
 assert.ok(children.indexOf(app.commandForm) < children.indexOf(app.commandFields['back-divider']))
 assert.ok(children.indexOf(app.commandFields['back-divider']) < children.indexOf(app.commandFields.back))
 assert.equal(app.commandFields['back-divider'].hidden, false)
 key(app)
 assert.equal(app.commandFields.back.hidden, true)
 assert.equal(app.commandFields['back-divider'].hidden, true)
 key(app)
 assert.equal(app.commandFields['name-divider'].hidden, true)
})

for (const mode of ['circleRadius', 'segmentLength']) {
 for (const modifier of ['ctrlKey', 'metaKey']) test(`${mode} value entry shares construction undo with catalog fields (${modifier})`, t => {
  const app = pointApp(t, 'n=1')
  app.edit('n=2')
  emit(app.tools[mode], 'click'); click(app, 500)
  app.numberField.value = '3'; emit(app.numberField, 'input')
  emit(app.numberInput, 'keydown', { key: 'z', [modifier]: true })
  assert.equal(app.numberInput.hidden, true)
  assert.equal(app.commandFields.step.textContent, 'Step 1')
  assert.equal(app.commandDialog.hidden, false)
  assertEditorSource(app.input, 'n=2')
  app.undo(); assertEditorSource(app.input, 'n=1')
 })
 test(`${mode} ignores composing and modified Escape, then restarts normally`, t => {
  const app = pointApp(t, '')
  emit(app.tools[mode], 'click'); click(app, 500)
  const pending = app.input.value
  for (const properties of [{ isComposing: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
   emit(app.numberInput, 'keydown', { key: 'Escape', ...properties })
   assert.equal(app.numberInput.hidden, false)
   assert.equal(app.input.value, pending)
  }
  emit(app.numberInput, 'keydown', { key: 'Escape' })
  assert.equal(app.numberInput.hidden, true)
  assert.equal(app.commandFields.step.textContent, 'Step 1')
  assertEditorSource(app.input, '')
 })
}
