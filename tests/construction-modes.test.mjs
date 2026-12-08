/* Persistent tool modes, optional automatic selection, and independent undo steps. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { pointApp, emit } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
const { createConstructionController } = await import(moduleUrl('src/construction.ts'))
const { constructionTools } = await import(moduleUrl('src/construction-tools.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { createHistory } = await import(moduleUrl('src/document/history.ts'))
const { createAttributeStore } = await import(moduleUrl('src/presentation/attribute-store.ts'))
const { defaultSettings, updateSettings } = await import(moduleUrl('src/settings/model.ts'))

const source = 'A=(0,0)\nB=(4,0)\nC=(1,3)\nD=(-2,1)\nE=(2,-2)\ng=Line(A,B)\nh=Line(B,C)\nc=Circle(A,2)'
const inputs = {
 intersect: ['g','h'], center: ['A','B'], line: ['A','B'], segment: ['A','B'],
 segmentLength: ['A'], ray: ['A','B'], perpendicular: ['C','g'], parallel: ['C','g'],
 perpendicularBisector: ['A','B'], angleBisector: ['A','B','C'], externalAngleBisector: ['A','B','C'], tangent: ['C','c'], polar: ['C','c'],
 polygon: ['A','B','C','A'], circle: ['A','B'], circleRadius: ['A'], circleThree: ['A','B','C'],
 conic: ['A','B','C','D','E'], ellipse: ['A','B','C'], hyperbola: ['A','B','C'], parabola: ['C','g'],
 angle: ['A','B','C'], distance: ['A','B'], reflect: ['C','g'], foot: ['C','g'],
}

for (const mode of Object.keys(constructionTools).filter(mode => mode !== 'pointer')) {
 for (const returnToSelect of [false, true]) test(`${mode} completes with return to Select ${returnToSelect}`, () => {
  const document = createDocument(source), attributes = createAttributeStore()
  const snapshot = () => ({ document: document.snapshot(), attributes: attributes.snapshot() })
  const history = createHistory(snapshot())
  let numberOpen = false
  const controller = createConstructionController(document, attributes, {
   snapshot, history: () => history, select() {}, present() {}, focusCanvas() {}, cancelSliderDrag() {},
   isBlocked: () => false, isNumberInputOpen: () => numberOpen,
   openNumberInput() { numberOpen = true }, closeNumberInput() { numberOpen = false },
   returnToSelect: () => returnToSelect,
  })
  controller.setMode(mode)
  const completed = [source]
  for (let i = 0; i < (returnToSelect ? 1 : 2); i++) {
   if (mode === 'point') controller.place({ point: { x: 9 + i, y: 9 } })
   else for (const name of inputs[mode]) {
    const graph = document.result.graphs.find(graph => graph.name === name)
    controller.place({ point: graph.equation.point ?? { x: 0, y: 0 }, object: { row: graph.row, name, equation: graph.equation } })
   }
   if (constructionTools[mode].numberInput) controller.completeNumber(2)
   assert.equal(controller.mode, returnToSelect ? 'pointer' : mode)
   assert.equal(controller.active, !returnToSelect)
   assert.equal(controller.pending, false)
   assert.equal(numberOpen, false)
   assert.deepEqual(document.result.errors, [])
   assert.notEqual(document.source, completed.at(-1))
   completed.push(document.source)
  }
  for (let i = completed.length - 2; i >= 0; i--) assert.equal(history.step(-1).document.source, completed[i])
 })
}

const click = (app, x, y = 320) => { app.pointer('pointerdown', x, y); app.pointer('pointerup', x, y) }
function commandApp(t, command, initial) {
 const settings = defaultSettings()
 settings.toolbar = [{ name: 'Move', buttons: ['pointer'] }, { name: 'Construction', buttons: [`command:${command}`] }]
 updateSettings(settings); t.after(() => updateSettings(defaultSettings()))
 const app = pointApp(t, initial)
 const button = app.toolbar.querySelector('[data-panel="1"]').querySelector('.tool-primary')
 const pointerButton = app.toolbar.querySelector('[data-panel="0"]').querySelector('.tool-primary')
 emit(button, 'click')
 return { ...app, button, pointerButton, settings }
}

test('catalog modes remain visibly active, restart overload inference, and undo each construction separately', t => {
 const initial = 'A=(0,0)\nB=(4,0)\nC=(1,3)\nt=Polygon(A,B,C)'
 const app = commandApp(t, 'Orthocenter', initial)
 assert.equal(app.button.attributes['aria-pressed'], 'true')
 assert.equal(app.pointerButton.attributes['aria-pressed'], 'false')
 click(app, 500); click(app, 740); click(app, 560, 140)
 const first = app.input.value
 assert.match(first, /Orthocenter\(A, B, C\)/)
 assert.equal(app.commandDialog.hidden, false)
 assert.equal(app.button.attributes['aria-pressed'], 'true')
 // A new session can choose the triangle overload after using three point inputs.
 click(app, 560, 280)
 assert.match(app.input.value, /Orthocenter\(t\)/)
 app.undo(); assertEditorSource(app.input, first)
 app.undo(); assertEditorSource(app.input, initial)
})

test('equation modes reset and focus the next input; the completion preference returns to Select', t => {
 const app = commandApp(t, 'Graph', '')
 const equation = () => app.commandFields.fields.querySelector('input')
 equation().value = 'y=0'; emit(equation(), 'input'); emit(app.commandForm, 'submit')
 assert.match(app.input.value, /Graph\("y=0"\)/)
 assert.equal(equation().value, '')
 assert.equal(equation().focused, true)
 assert.equal(app.button.attributes['aria-pressed'], 'true')
 app.settings.canvas.returnToSelect = true; updateSettings(app.settings)
 emit(app.button, 'click')
 equation().value = 'x=1'; emit(equation(), 'input'); emit(app.commandForm, 'submit')
 assert.match(app.input.value, /Graph\("x=1"\)/)
 assert.equal(app.commandDialog.hidden, true)
 assert.equal(app.commandFields.step.hidden, true)
 assert.equal(app.constructionFeedback.textContent, '')
 assert.equal(app.button.attributes['aria-pressed'], 'false')
 assert.equal(app.pointerButton.attributes['aria-pressed'], 'true')
 assert.equal(app.classes.has('construction-mode'), false)
})

test('repeated catalog constructions group new vertices separately and cancel only unfinished work', t => {
 const app = commandApp(t, 'Orthocenter', '')
 click(app, 500); click(app, 740); click(app, 560, 140)
 const first = app.input.value
 click(app, 500, 440); click(app, 740, 440); click(app, 560, 560)
 const second = app.input.value
 assert.equal((second.match(/Orthocenter\(/g) ?? []).length, 2)
 click(app, 800, 200)
 emit(app.input.ownerDocument, 'keydown', { key: 'Escape' })
 assertEditorSource(app.input, second)
 app.undo(); assertEditorSource(app.input, first)
 app.undo(true); assertEditorSource(app.input, second)
})

test('automatic selection updates the toolbar and canvas after a free point or numeric construction', t => {
 const settings = defaultSettings(); settings.canvas.returnToSelect = true
 updateSettings(settings); t.after(() => updateSettings(defaultSettings()))
 const app = pointApp(t, '')
 for (const mode of ['point', 'circleRadius']) {
  emit(app.tools[mode], 'click'); click(app, 500)
  if (mode === 'circleRadius') {
   app.numberField.value = '2'; emit(app.numberField, 'input'); emit(app.numberForm, 'submit')
  }
  assert.equal(app.commandDialog.hidden, true)
  assert.equal(app.commandFields.step.hidden, true)
  assert.equal(app.constructionFeedback.textContent, '')
  assert.equal(app.tools.pointer.attributes['aria-pressed'], 'true')
  assert.equal(app.classes.has('construction-mode'), false)
 }
})

for (const inBar of [false, true]) {
 for (const tool of ['point', 'line', 'circleRadius', 'command:Orthocenter', 'command:Graph']) {
  test(`search runs ${tool} once with construction bar membership ${inBar}`, t => {
   const settings = defaultSettings()
   settings.toolbar = [{ name: 'Move', buttons: ['pointer'] }]
   if (inBar) settings.toolbar.push({ name: 'Construction', buttons: [tool] })
   updateSettings(settings); t.after(() => updateSettings(defaultSettings()))
   const initial = 'A=(0,0)\nB=(4,0)\nC=(1,3)'
   const app = pointApp(t, initial), search = app.toolSearch
   emit(search.toggle, 'click')
   const result = search.results.children.map(row => row.firstElementChild).find(item => item.dataset.tool === tool)
   if (tool === 'command:Graph') {
    search.input.value = 'Graph'; emit(search.input, 'input'); emit(search.input, 'keydown', { key: 'Enter' })
   } else emit(result, 'click', { detail: inBar ? 1 : 0 })
   assert.equal(app.commandDialog.hidden, false)
   assert.equal(app.classes.has('construction-mode'), true)
   if (tool === 'command:Graph') {
    const equation = app.commandFields.fields.querySelector('input')
    equation.value = 'y=0'; emit(equation, 'input'); emit(app.commandForm, 'submit')
   } else {
    click(app, 500)
    if (tool === 'line' || tool === 'command:Orthocenter') click(app, 740)
    if (tool === 'command:Orthocenter') click(app, 560, 140)
    if (tool === 'circleRadius') {
     app.numberField.value = '2'; emit(app.numberField, 'input'); emit(app.numberForm, 'submit')
    }
   }
   const completed = app.input.value
   assert.notEqual(completed.trim(), initial)
   assert.equal(app.commandDialog.hidden, true)
   assert.equal(app.commandFields.step.hidden, true)
   assert.equal(app.constructionFeedback.textContent, '')
   assert.equal(app.classes.has('construction-mode'), false)
   assert.equal(app.toolbar.querySelector('[data-panel="0"]').querySelector('.tool-primary').attributes['aria-pressed'], 'true')
   click(app, 850, 500)
   assertEditorSource(app.input, completed)
   app.undo(); assertEditorSource(app.input, initial)
  })
 }
}

test('choosing a bar tool after search restores its persistent mode', t => {
 updateSettings(defaultSettings()); t.after(() => updateSettings(defaultSettings()))
 const app = pointApp(t, ''), search = app.toolSearch
 emit(search.toggle, 'click'); search.input.value = 'Point'; emit(search.input, 'input')
 emit(search.results.children.map(row => row.firstElementChild).find(item => item.dataset.tool === 'point'), 'click')
 click(app, 500)
 assert.equal(app.classes.has('construction-mode'), false)
 emit(app.tools.point, 'click')
 click(app, 620); click(app, 740)
 assert.equal(app.classes.has('construction-mode'), true)
 assert.equal(app.commandDialog.hidden, false)
 assert.equal(app.input.value.trim().split('\n').length, 3)
})
