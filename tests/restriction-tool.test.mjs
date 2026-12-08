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
 assert.equal(app.commandFields.status.textContent, 'Select the point to adjust')
 const before = app.input.value
 click(app, 820, 500)
 assert.equal(app.input.value, before, 'empty clicks do not create a restriction target')
 click(app, 620, 200)
 assert.equal(app.commandFields.step.textContent, 'Step 2')
 assert.equal(app.commandFields.status.textContent, 'Choose restriction type for P')
 assert.equal(app.commandFields.method.hidden, false)
 assert.equal(app.commandFields.method.value, '')
 assert.equal(app.commandFields.fields.children.length, 0)
 assert.equal(app.commandFields.submit.hidden, true)
 click(app, 740)
 assert.equal(app.commandFields.status.textContent, 'Choose restriction type for P')
 assert.equal(app.input.value, before)
})

test('fixed targets are rejected, while movable aliases retain their selected names', () => {
 const s = session()
 s.pick('F')
 assert.match(s.error, /movable point/)
 assert.equal(s.state.values[0].length, 0)
 s.pick('Q'); s.choose('X coordinate')
 assert.deepEqual(s.state.values[0], ['Q'])
 s.pick('Q'); s.controller.setCommandValue(2, '3'); s.controller.advanceCommand()
 assert.equal(s.completed, 1)
 assert.match(s.document.source, /Restrict\(Q, Q.x == \(3\)\)/)
 assert.ok(Math.abs(s.document.result.variables.get('P').point.x - 3) < 1e-6)
})

for (const operator of ['==', '!=', '<', '<=', '>', '>=']) test(`coordinate restrictions support ${operator}`, () => {
 const s = session('P=(0,0)')
 s.pick('P'); s.choose('X coordinate'); s.pick('P')
 s.controller.setRestrictionOptions(operator, false)
 s.controller.setCommandValue(2, '2'); s.controller.advanceCommand()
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

test('distance and angle conditions use independently selected inputs rather than the target', () => {
 const s = session()
 s.pick('P'); s.choose('Distance'); s.pick('A'); s.pick('B')
 const before = s.document.snapshot()
 s.controller.setCommandValue(3, 'Distance(B,C)'); s.controller.advanceCommand()
 assert.equal(s.completed, 0)
 assert.ok(s.error)
 assert.deepEqual(s.document.snapshot(), before, 'a target-independent condition must not move A, B, or C')
 s.controller.setCommandValue(3, '4'); s.controller.advanceCommand()
 assert.equal(s.completed, 1)
 assert.match(s.document.source, /Restrict\(P, Distance\(A, B\) == \(4\)\)/)
 const a = session('P=(2,2)\nB=(0,0)\nC=(1,0)\nD=P+(0,1)')
 a.pick('P'); a.choose('Angle'); a.pick('B'); a.pick('C'); a.pick('D')
 a.controller.setCommandValue(4, '90'); a.controller.advanceCommand()
 assert.equal(a.completed, 1)
 assert.match(a.document.source, /Restrict\(P, Angle\(B, C, D\) == \(90\)\)/)
 assert.ok(Math.abs(a.document.result.variables.get('P').point.x - 1) < 1e-6)
})

test('coordinate and geometric conditions can adjust a target through dependent points', () => {
 const coordinate = session('P=(0,0)\nQ=P+(1,0)')
 coordinate.pick('P'); coordinate.choose('X coordinate'); coordinate.pick('Q')
 coordinate.controller.setCommandValue(2, '3'); coordinate.controller.advanceCommand()
 assert.equal(coordinate.completed, 1)
 assert.match(coordinate.document.source, /Restrict\(P, Q.x == \(3\)\)/)
 assert.ok(Math.abs(coordinate.document.result.variables.get('P').point.x - 2) < 1e-6)
 const geometric = session('P=(2,2)\nQ=P+(1,0)\nA=(0,0)\nB=(4,0)')
 geometric.pick('P'); geometric.choose('Collinear points')
 for (const name of ['Q', 'A', 'B']) geometric.pick(name)
 geometric.controller.advanceCommand()
 assert.equal(geometric.completed, 1)
 assert.match(geometric.document.source, /Restrict\(P, IsCollinear\(Q, A, B\)\)/)
 assert.ok(Math.abs(geometric.document.result.variables.get('P').point.y) < 1e-6)
})

test('all distance and angle input methods select their full condition independently', () => {
 const source = 'P=(3,3)\nA=(0,0)\nB=(1,0)\nC=(0,1)\nD=(1,1)\ng=Line(A,B)\nh=Line(A,C)\nk=Line(C,D)\nr=Polygon(A,B,C)'
 for (const [index, plan] of restrictionPlans().entries()) {
  if (!/^(Distance|Angle):/.test(plan.label)) continue
  const angle = plan.label.startsWith('Angle:')
  const types = plan.fields.slice(1, -1).map(field => field.type)
  const names = angle ? types.length === 3 ? ['B','A','C'] : ['g','h'] :
   types[0] === 'Line' ? ['g','k'] : ['A', types[1] === 'Point' ? 'B' : types[1] === 'Curve' ? 'g' : 'r']
  const s = session(source)
  s.pick('P'); s.controller.changeCommandPlan(index)
  for (const name of names) s.pick(name)
  s.controller.setCommandValue(plan.fields.length - 1, angle ? '90' : names.includes('A') && !names.includes('B') ? '0' : '1')
  s.controller.advanceCommand()
  assert.equal(s.completed, 1, `${plan.label}: ${s.error}`)
  assert.deepEqual(s.document.result.errors, [], plan.label)
  assert.ok(s.document.source.includes(`Restrict(P, ${angle ? 'Angle' : 'Distance'}(${names.join(', ')})`), plan.label)
  assert.deepEqual(s.document.result.variables.get('P').point, { x: 3, y: 3 })
 }
})

test('angle prompts and Back distinguish the adjustable point from the selected vertex', t => {
 const app = appRestriction(t, 'P=(2,2)\nA=(0,0)\nB=(1,0)\nC=P+(0,1)')
 click(app, 620, 200); app.choose('Angle')
 assert.match(app.commandFields.status.textContent, /Select first arm point/)
 click(app, 500)
 assert.equal(app.commandFields.status.textContent, 'Select vertex')
 click(app, 560)
 assert.equal(app.commandFields.status.textContent, 'Select second arm point')
 emit(app.commandFields.back, 'click')
 assert.equal(app.commandFields.status.textContent, 'Select vertex')
 click(app, 560); click(app, 620, 140)
 app.setValue(4, '90')
 assert.equal(app.commandFields.fields.querySelector('.restriction-summary').textContent, 'Adjust P: Angle(A, B, C) = 90')
 emit(app.commandForm, 'submit')
 assert.equal(app.errors.textContent, '')
 assert.match(app.input.value, /Restrict\(P, Angle\(A, B, C\) == \(90\)\)/)
})

test('geometric restrictions infer curve/polygon inputs and wait for Apply before solving', () => {
 for (const name of ['g', 'c', 'r']) {
  const s = session()
  s.pick('P'); s.choose('On curve or polygon'); s.pick('P'); s.pick(name)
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
 s.pick('P'); s.choose('Inside curve or polygon'); s.pick('P'); s.pick('r')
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
 s.pick('P'); s.controller.setCommandValue(2, '3'); s.controller.advanceCommand()
 assert.equal(s.completed, 1)
 assert.equal(s.history.step(-1).document.source, 'P=(1,1)\n(0,0)')
})

test('invalid conditions stay editable without moving points or recording a successful application', t => {
 const app = appRestriction(t)
 click(app, 620, 200); app.choose('X coordinate'); click(app, 620, 200); app.setValue(2, 'unknown')
 const before = app.input.value
 emit(app.commandForm, 'submit')
 assert.equal(app.input.value, before)
 assert.ok(app.commandFields.error.textContent)
 assert.equal(app.constructionFeedback.textContent, '')
 app.setValue(2, '3'); emit(app.commandForm, 'submit')
 assert.match(app.input.value, /Restrict\(P, P.x == \(3\)\)/)
 assert.equal(app.constructionFeedback.textContent, 'Restriction applied')
 assert.equal(app.commandFields.step.textContent, 'Step 1')
})

test('comparison controls and summary hide on returning to Select, preserving cancellation and undo', t => {
 const app = appRestriction(t, 'P=(0,0)', true)
 click(app, 500); app.choose('X coordinate'); click(app, 500)
 assert.equal(app.commandFields.step.textContent, 'Step 4')
 const comparison = app.commandFields.fields.querySelector('[aria-label="Comparison"]')
 assert.deepEqual(comparison.children.map(option => option.textContent), ['=', '≠', '<', '≤', '>', '≥'])
 comparison.value = '>='; emit(comparison, 'change'); app.setValue(2, '2')
 assert.equal(app.commandFields.fields.querySelector('.restriction-summary').textContent, 'Adjust P: P.x ≥ 2')
 assert.equal(app.commandFields.submit.textContent, 'Apply restriction')
 emit(app.commandForm, 'submit')
 assert.equal(app.errors.textContent, '')
 assert.equal(app.constructionFeedback.textContent, '')
 assert.equal(app.commandDialog.hidden, true)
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
 const source = 'P=(3,3)\nA=(0,0)\nB=(1,0)\nC=(0,1)\nD=(1,1)\nE=(2,0)\ng=Line(A,B)\nh=Line(A,C)\nj=Line(A,D)\nk=Line(C,D)\nc=Circle((0,1),1)\nr=Polygon((0,0),(2,0),(0,2))\ns=Segment(A,D)\nt=Segment(B,C)'
 const picks = { IsSeparated: ['A','P','k'], IsCoincident: ['A','A'], IsCollinear: ['A','B','E'],
  IsCyclic: ['A','B','D','C'], IsDistinct: ['A','B'], IsIntersecting: ['s','t'], IsConcurrent: ['g','h','j'],
  IsParallel: ['g','k'], IsPerpendicular: ['g','h'], IsTangent: ['g','c'], IsConvex: ['r'] }
 for (const [index, plan] of restrictionPlans().entries()) {
  if (plan.restriction.kind !== 'predicate') continue
  const predicate = plan.arguments(plan.fields.map((_, i) => [`v${i}`]))[1].split('(')[0]
  const s = session(source)
  s.pick('P'); s.controller.changeCommandPlan(index)
  const names = predicate === 'IsConvex' && plan.fields[1].type === 'Point' ? ['A','B','D','C'] :
   ['IsOn', 'IsContained'].includes(predicate) ? ['A', plan.fields[2].type === 'Curve' ? 'g' : 'r'] : picks[predicate]
  for (const name of names) s.pick(name)
  assert.equal(s.completed, 0, plan.label)
  s.controller.advanceCommand()
  assert.equal(s.completed, 1, `${plan.label}: ${s.error}`)
  assert.deepEqual(s.document.result.errors, [], plan.label)
  assert.ok(s.document.source.includes(`Restrict(P, ${predicate}(${names.join(', ')})`), plan.label)
  assert.deepEqual(s.document.result.variables.get('P').point, { x: 3, y: 3 })
 }
})

test('constrained point targets apply and undo with their full stored state', () => {
 const source = 'c=Circle((0,0),2)\nP=Point(c)', s = session(source)
 const before = s.document.snapshot()
 s.pick('P'); s.choose('Y coordinate'); s.pick('P'); s.controller.setCommandValue(2, '1'); s.controller.advanceCommand()
 assert.equal(s.completed, 1)
 assert.ok(Math.abs(s.document.result.variables.get('P').point.y - 1) < 1e-6)
 assert.deepEqual(s.history.step(-1).document, before)
})

test('restriction choices appear only on their step, and advanced summaries omit entered code', t => {
 const app = appRestriction(t, 'P=(0,0)')
 click(app,500); app.choose('Compare expressions')
 assert.equal(app.commandFields.method.hidden,true)
 app.setValue(1,'P.x + 1'); app.setValue(2,'Distance(P,(1,2))')
 const summary = app.commandFields.fields.querySelector('.restriction-summary')
 assert.equal(summary.textContent,'P: Compare expressions')
 const field = app.commandFields.fields.querySelector('input')
 assert.ok(field.classList.contains('code-input'))
 app.flush()
 assert.equal(app.commandFields.fields.querySelector('input'),field)
 assert.equal(field.value,'P.x + 1')
 emit(app.commandFields.back,'click')
 assert.equal(app.commandFields.method.hidden,false)
 app.choose('Custom condition'); app.setValue(1,'P.x >= 2 && P.y == 0')
 assert.equal(app.commandFields.fields.querySelector('.restriction-summary').textContent,'P: Custom condition')
 assert.ok(!app.commandFields.status.textContent.startsWith('Adjust'))
})

test('picked inputs retain role colors through Back, saving, and cancellation', t => {
 const app=appRestriction(t,'P=(2,2)\nA=(0,0)\nB=(4,0)')
 const colors = () => { app.calls.length=0; app.pointer('pointermove',950,590); app.browser.flush(); return app.calls.filter(([name,,width])=>name==='stroke'&&width===1.5).map(([,color])=>color) }
 click(app,620,200); app.choose('Distance'); click(app,500)
 assert.deepEqual(colors(),['#a17b58','#647c91'])
 click(app,740)
 assert.deepEqual(colors(),['#a17b58','#647c91','#647c91'])
 app.flush(); assert.deepEqual(colors(),['#a17b58','#647c91','#647c91'])
 emit(app.commandFields.back,'click')
 assert.deepEqual(colors(),['#a17b58','#647c91'])
 emit(app.commandFields.cancel,'click')
 assert.deepEqual(colors(),[])
})

test('a repeated restriction point keeps each selected role through Back and type changes', () => {
 const s = session('P=(0,0)\nA=(2,0)')
 s.pick('P'); s.choose('Distance'); s.pick('P'); s.pick('A')
 assert.deepEqual([...s.controller.highlights], [[1, ['#a17b58', '#647c91']], [2, ['#647c91']]])
 s.controller.back()
 assert.deepEqual([...s.controller.highlights], [[1, ['#a17b58', '#647c91']]])
 s.controller.back()
 assert.deepEqual([...s.controller.highlights], [[1, ['#a17b58']]])
 s.pick('P'); s.choose('Y coordinate')
 assert.deepEqual([...s.controller.highlights], [[1, ['#a17b58']]])
 s.pick('P')
 assert.deepEqual([...s.controller.highlights], [[1, ['#a17b58', '#647c91']]])
 s.controller.cancel()
 assert.deepEqual([...s.controller.highlights], [])
})

test('the reported polygon restriction preserves hidden construction lines and their styling through undo/redo', t => {
 const source = `A = (-3.215, 3.013)
B = (0.1712, 3.047)
C = (2.227,0.6727)
D = (0.4257,-2.162)
a = Segment(A, B)
b = ParallelLine(D, a)
E = Point(b)
c = Segment(B, C)
d = Segment(C, D)
e = ParallelLine(E, c)
f = ParallelLine(A, d)
F = Intersect(e, f, 1)
g1, g2, g3, g4, g5, g6, g = Polygon(A, B, C, D, E, F)`
 const app=appRestriction(t,source)
 emit(app.commandFields.cancel,'click')
 const hidden=[5,6,8,9,10,11]
 const visibility = row => app.elements['.editor-visibility-lines'].children[row-1].children[0]
 for(const row of hidden) emit(visibility(row),'click')
 const assertHidden=()=>{for(const row of hidden) assert.equal(visibility(row).attributes['aria-pressed'],'false',`row ${row}`)}
 assertHidden()
 emit(app.tools['command:Restrict'],'click')
 click(app,500+60*2.227,320-60*0.6727); app.choose('Custom condition')
 app.setValue(1,'BC*EF == CD*AF == AB*DE')
 emit(app.commandForm,'submit')
 assert.equal(app.errors.textContent,'')
 assert.equal(app.commandFields.error.textContent,'')
 assert.match(app.input.value,/Restrict\(C, BC\*EF == CD\*AF == AB\*DE\)/)
 assertHidden()
 app.undo(); assertHidden()
 app.undo(true); assertHidden()
})
