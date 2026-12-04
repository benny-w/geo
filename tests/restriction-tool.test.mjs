/* Point-first restriction sessions, explicit application, comparisons, and recovery. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { pointApp, emit } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
const { createConstructionController } = await import(moduleUrl('src/construction.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { createHistory } = await import(moduleUrl('src/document/history.ts'))
const { createAttributeStore } = await import(moduleUrl('src/presentation/attribute-store.ts'))
const { restrictionPlans } = await import(moduleUrl('src/restriction-tools.ts'))
const { defaultSettings, getSettings, updateSettings, appearancePresets } = await import(moduleUrl('src/settings/model.ts'))

const initial = 'P=(2,2)\nA=(0,0)\nB=(4,0)\nC=(0,4)\ng=Line(A,B)\nc=Circle(A,3)\nr=Polygon(A,B,C)\nQ=P\nF=Center(A,B)'
const click = (app, x, y = 320) => { app.pointer('pointerdown', x, y); app.pointer('pointerup', x, y) }

function session(source = initial, repeat = false) {
 const document = createDocument(source), attributes = createAttributeStore()
 const snapshot = () => ({ document: document.snapshot(), attributes: attributes.snapshot() })
 const history = createHistory(snapshot())
 let state, error = '', completed = 0
 const controller = createConstructionController(document, attributes, {
  snapshot, history: () => history, select() {}, present() {}, focusCanvas() {}, cancelSliderDrag() {},
  isBlocked: () => false, isNumberInputOpen: () => false, openNumberInput() {}, closeNumberInput() {},
  commandInput(value) { state = value }, commandError(value) { error = value }, completed() { completed++ },
 })
 controller.startCommand('Restrict', undefined, repeat)
 return { document, history, controller, get state() { return state }, get error() { return error }, get completed() { return completed },
  choose(label) { controller.changeCommandPlan(state.plans.findIndex(plan => plan.label.split(':')[0] === label)) },
  pick(name) {
   const graph = document.result.graphs.find(graph => graph.name === name)
   assert.ok(graph, name)
   controller.place({ point: graph.equation.point ?? { x: 0, y: 0 }, object: { row: graph.row, name, equation: graph.equation } })
  },
 }
}

function appRestriction(t, source = initial.replace('\nQ=P', ''), returnToSelect = false) {
 const previous = getSettings(), settings = defaultSettings()
 settings.canvas.returnToSelect = returnToSelect
 settings.appearance = { ...appearancePresets.Classic }
 updateSettings(settings); t.after(() => updateSettings(previous))
 const app = pointApp(t, source)
 emit(app.tools['command:Restrict'], 'click')
 return { ...app, choose(label) {
  const options = app.commandFields.method.descendants().filter(element => element.tag === 'option')
  const option = options.find(option => option.textContent === label)
  assert.ok(option, label)
  app.commandFields.method.value = option.value; emit(app.commandFields.method, 'change')
 }, setValue(index, value) {
  const input = app.commandFields.fields.querySelector(`[data-field="${index}"]`)
  assert.ok(input); input.value = value; emit(input, 'input')
 } }
}

test('the default restriction panel asks for a movable point before offering any types', t => {
 const app = appRestriction(t)
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assert.equal(app.commandFields.method.hidden, true)
 assert.equal(app.commandFields.status.textContent, 'Select the point to restrict')
 const before = app.input.value
 click(app, 820, 500)
 assert.equal(app.input.value, before, 'empty clicks do not create a restriction target')
 click(app, 620, 200)
 assert.equal(app.commandFields.step.textContent, 'Step 2')
 assert.equal(app.commandFields.status.textContent, 'Choose restriction type on P')
 assert.equal(app.commandFields.method.hidden, false)
 assert.equal(app.commandFields.method.value, '')
 assert.equal(app.commandFields.fields.children.length, 0)
 assert.equal(app.commandFields.submit.hidden, true)
 click(app, 740)
 assert.equal(app.commandFields.status.textContent, 'Choose restriction type on P')
 assert.equal(app.input.value, before)
})

test('fixed targets are rejected, while movable aliases retain their selected names', () => {
 const s = session()
 s.pick('F')
 assert.match(s.error, /movable point/)
 assert.equal(s.state.values[0].length, 0)
 s.pick('Q'); s.choose('X coordinate')
 assert.deepEqual(s.state.values[0], ['Q'])
 s.controller.setCommandValue(1, '3'); s.controller.advanceCommand()
 assert.equal(s.completed, 1)
 assert.match(s.document.source, /Restrict\(Q, Q.x == \(3\)\)/)
 assert.ok(Math.abs(s.document.result.variables.get('P').point.x - 3) < 1e-6)
})

for (const operator of ['==', '!=', '<', '<=', '>', '>=']) test(`coordinate restrictions support ${operator}`, () => {
 const s = session('P=(0,0)')
 s.pick('P'); s.choose('X coordinate')
 s.controller.setRestrictionOptions(operator, false)
 s.controller.setCommandValue(1, '2'); s.controller.advanceCommand()
 assert.deepEqual(s.document.result.errors, [])
 assert.ok(s.document.source.includes(`P.x ${operator} (2)`))
 const x = s.document.result.variables.get('P').point.x
 if (operator === '==') assert.ok(Math.abs(x - 2) < 1e-6)
 if (operator === '!=') assert.ok(Math.abs(x - 2) > 1e-6)
 if (operator === '<') assert.ok(x < 2)
 if (operator === '<=') assert.ok(x <= 2)
 if (operator === '>') assert.ok(x > 2 - 1e-8)
 if (operator === '>=') assert.ok(x >= 2 - 1e-8)
 assert.equal(s.completed, 1)
 assert.equal(s.history.step(-1).document.source, 'P=(0,0)')
})

test('distance comparisons accept another measurement and angles use the selected point as vertex', () => {
 const s = session()
 s.pick('P'); s.choose('Distance'); s.pick('A')
 s.controller.setCommandValue(2, 'Distance(B,C)'); s.controller.advanceCommand()
 assert.equal(s.completed, 1)
 assert.match(s.document.source, /Distance\(P, A\) == \(Distance\(B,C\)\)/)
 const a = session()
 a.pick('P'); a.choose('Angle at point'); a.pick('A'); a.pick('B')
 a.controller.setCommandValue(3, '90'); a.controller.advanceCommand()
 assert.equal(a.completed, 1)
 assert.match(a.document.source, /Angle\(A, P, B\) == \(90\)/)
})

test('geometric restrictions infer curve/polygon inputs and wait for Apply before solving', () => {
 for (const name of ['g', 'c', 'r']) {
  const s = session()
  s.pick('P'); s.choose('On curve or polygon'); s.pick(name)
  assert.equal(s.document.source, initial)
  assert.equal(s.completed, 0)
  s.controller.advanceCommand()
  assert.deepEqual(s.document.result.errors, [])
  assert.match(s.document.source, new RegExp(`Restrict\\(P, IsOn\\(P, ${name}\\)\\)`))
  assert.equal(s.completed, 1)
 }
})

test('predicate negation and custom compound conditions use the language parser', () => {
 const s = session()
 s.pick('P'); s.choose('Inside curve or polygon'); s.pick('r')
 s.controller.setRestrictionOptions('==', true); s.controller.advanceCommand()
 assert.equal(s.completed, 1)
 assert.match(s.document.source, /!\(IsContained\(P, r\)\)/)
 const custom = session()
 custom.pick('P'); custom.choose('Custom condition')
 custom.controller.setCommandValue(1, 'P.x >= 1 && P.y != 0'); custom.controller.advanceCommand()
 assert.equal(custom.completed, 1)
 assert.match(custom.document.source, /P.x >= 1 && P.y != 0/)
})

test('changing type keeps the target and removes provisional names from other inputs', () => {
 const s = session('P=(1,1)\n(0,0)')
 s.pick('P'); s.choose('Distance')
 s.controller.place({ point: { x: 0, y: 0 }, existing: { row: 2 } })
 assert.match(s.document.source, /A =/)
 s.choose('Y coordinate')
 assert.deepEqual(s.state.values[0], ['P'])
 assert.equal(s.document.source, 'P=(1,1)\n(0,0)')
 s.controller.setCommandValue(1, '3'); s.controller.advanceCommand()
 assert.equal(s.completed, 1)
 assert.equal(s.history.step(-1).document.source, 'P=(1,1)\n(0,0)')
})

test('invalid conditions stay editable without moving points or recording a successful application', t => {
 const app = appRestriction(t)
 click(app, 620, 200); app.choose('X coordinate'); app.setValue(1, 'unknown')
 const before = app.input.value
 emit(app.commandForm, 'submit')
 assert.equal(app.input.value, before)
 assert.ok(app.commandFields.error.textContent)
 assert.equal(app.constructionFeedback.textContent, '')
 app.setValue(1, '3'); emit(app.commandForm, 'submit')
 assert.match(app.input.value, /Restrict\(P, P.x == \(3\)\)/)
 assert.equal(app.constructionFeedback.textContent, 'Restriction applied')
 assert.equal(app.commandFields.step.textContent, 'Step 1')
})

test('comparison controls, summary, confirmation, cancellation, and undo stay in the construction bar', t => {
 const app = appRestriction(t, 'P=(0,0)', true)
 click(app, 500); app.choose('X coordinate')
 assert.equal(app.commandFields.step.textContent, 'Step 3')
 const comparison = app.commandFields.fields.querySelector('[aria-label="Comparison"]')
 assert.deepEqual(comparison.children.map(option => option.textContent), ['=', '≠', '<', '≤', '>', '≥'])
 comparison.value = '>='; emit(comparison, 'change'); app.setValue(1, '2')
 assert.equal(app.commandFields.fields.querySelector('.restriction-summary').textContent, 'P.x ≥ 2')
 assert.equal(app.commandFields.submit.textContent, 'Apply restriction')
 emit(app.commandForm, 'submit')
 assert.equal(app.errors.textContent, '')
 assert.equal(app.constructionFeedback.textContent, 'Restriction applied')
 assert.equal(app.classes.has('construction-mode'), false)
 app.undo(); assertEditorSource(app.input, 'P=(0,0)')
 app.undo(true); assert.match(app.input.value, /P.x >= \(2\)/)
 emit(app.tools['command:Restrict'], 'click'); click(app, 620)
 emit(app.commandFields.cancel, 'click')
 assert.equal(app.commandDialog.hidden, true)
 assert.match(app.input.value, /P.x >= \(2\)/)
})

test('both sides of an expression comparison stay editable after a failed application', t => {
 const app = appRestriction(t, 'P=(0,0)')
 click(app, 500); app.choose('Compare expressions')
 app.setValue(1, 'unknown'); app.setValue(2, '3')
 emit(app.commandForm, 'submit')
 assert.ok(app.commandFields.error.textContent)
 assertEditorSource(app.input, 'P=(0,0)')
 app.setValue(1, 'P.x + P.y')
 emit(app.commandForm, 'submit')
 assert.equal(app.errors.textContent, '')
 assert.match(app.input.value, /\(P.x \+ P.y\) == \(3\)/)
 assert.equal(app.constructionFeedback.textContent, 'Restriction applied')
})

test('all supported geometric predicates have a structured restriction choice', () => {
 const calls = restrictionPlans().filter(plan => plan.restriction.kind === 'predicate').map(plan =>
  plan.arguments(plan.fields.map((_, i) => [`v${i}`]))[1].split('(')[0])
 for (const name of ['IsCoincident', 'IsOn', 'IsContained', 'IsCollinear', 'IsCyclic', 'IsDistinct', 'IsIntersecting',
  'IsConcurrent', 'IsParallel', 'IsPerpendicular', 'IsTangent', 'IsConvex']) assert.ok(calls.includes(name), name)
})

test('every geometric choice applies its selected inputs through document evaluation', () => {
 const source = 'P=(0,0)\nA=(1,0)\nB=(2,0)\nC=(0,1)\nD=(1,1)\ng=Line(A,B)\nh=Line(P,C)\nj=Line(P,D)\nk=Line(C,D)\nc=Circle((0,1),1)\nr=Polygon((0,0),(2,0),(0,2))\ns=Segment(P,D)\nt=Segment(A,C)'
 const picks = { IsCoincident: ['P'], IsOn: ['g'], IsContained: ['r'], IsCollinear: ['A','B'],
  IsCyclic: ['A','D','C'], IsDistinct: ['A'], IsIntersecting: ['s','t'], IsConcurrent: ['g','h','j'],
  IsParallel: ['g','k'], IsPerpendicular: ['g','h'], IsTangent: ['g','c'], IsConvex: ['r'] }
 for (const [index, plan] of restrictionPlans().entries()) {
  if (plan.restriction.kind !== 'predicate') continue
  const predicate = plan.arguments(plan.fields.map((_, i) => [`v${i}`]))[1].split('(')[0]
  const s = session(source)
  s.pick('P'); s.controller.changeCommandPlan(index)
  const names = predicate === 'IsConvex' && plan.fields[1].type === 'Point' ? ['A','D','C'] :
   ['IsOn', 'IsContained'].includes(predicate) ? plan.fields[1].type === 'Curve' ? ['g'] : ['r'] : picks[predicate]
  for (const name of names) s.pick(name)
  assert.equal(s.completed, 0, plan.label)
  s.controller.advanceCommand()
  assert.equal(s.completed, 1, `${plan.label}: ${s.error}`)
  assert.deepEqual(s.document.result.errors, [], plan.label)
  assert.ok(s.document.source.includes(predicate), plan.label)
 }
})

test('constrained point targets apply and undo with their full stored state', () => {
 const source = 'c=Circle((0,0),2)\nP=Point(c)', s = session(source)
 const before = s.document.snapshot()
 s.pick('P'); s.choose('Y coordinate'); s.controller.setCommandValue(1, '1'); s.controller.advanceCommand()
 assert.equal(s.completed, 1)
 assert.ok(Math.abs(s.document.result.variables.get('P').point.y - 1) < 1e-6)
 assert.deepEqual(s.history.step(-1).document, before)
})
