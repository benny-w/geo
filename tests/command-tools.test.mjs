/* All catalog commands have structured input paths; sessions retain construction history. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { pointApp, emit } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
const { commandPlans, acceptsCommandField } = await import(moduleUrl('src/construction-tools.ts'))
const { toolbarButtons } = await import(moduleUrl('src/settings/toolbar.ts'))
const { canonicalFunctionNames } = await import(moduleUrl('src/language/builtins.ts'))
const { createConstructionController } = await import(moduleUrl('src/construction.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { createHistory } = await import(moduleUrl('src/document/history.ts'))
const { createAttributeStore } = await import(moduleUrl('src/presentation/attribute-store.ts'))
const { appearancePresets, defaultSettings, updateSettings } = await import(moduleUrl('src/settings/model.ts'))
const classicSettings = () => ({ ...defaultSettings(), appearance: { ...appearancePresets.Classic } })

const source = 'A=(0,0)\nB=(6,0)\nC=(1,4)\nP=(4,3)\nT=Centroid(A,B,C)\ng=Line(A,B)\nh=Line(B,C)\nc=Circle(A,2)\nd=Circle(B,1)\ne=Circle(C,1)\nr=Region(A,B,C)\nE=(2,0)\nF=(4,0)\na=Arc((2,0),(0,2),(-2,0))\ns=Segment(A,B)\nu=Segment(B,C)'

function session(initial = source, returnToSelect = true) {
 const document = createDocument(initial), attributes = createAttributeStore()
 const snapshot = () => ({ document: document.snapshot(), attributes: attributes.snapshot() })
 const history = createHistory(snapshot())
 let state, error = ''
 const controller = createConstructionController(document, attributes, {
  snapshot, history: () => history, select() {}, present() {}, focusCanvas() {}, cancelSliderDrag() {},
  isBlocked: () => false, isNumberInputOpen: () => false, openNumberInput() {}, closeNumberInput() {},
  returnToSelect: () => returnToSelect,
  commandInput(value) { state = value }, commandError(message) { error = message },
 })
 return { document, history, controller, get state() { return state }, get error() { return error },
  pick(name) {
   const graph = document.result.graphs.find(graph => graph.name === name)
   assert.ok(graph, name)
   assert.equal(controller.accepts(graph.equation), true, name)
   controller.place({ point: graph.equation.point ?? { x: 0, y: 0 }, object: { row: graph.row, name, equation: graph.equation } })
  },
 }
}

test('every catalog command has structured input methods without raw argument or condition fields', () => {
 for (const command of canonicalFunctionNames) {
  if (['ApolloniusList', 'TangentList', 'InternalTangentList', 'ExternalTangentList'].includes(command)) continue
  assert.ok(toolbarButtons.some(tool => tool.command === command), command)
  const plans = commandPlans(command)
  assert.ok(plans.length, command)
  for (const plan of plans) for (const field of plan.fields) {
   assert.ok(['object', 'number', 'equation', 'side'].includes(field.kind), `${command}: ${field.type}`)
   if (field.kind === 'side') assert.ok(['RegularPolygon', 'RegularPolygonByCenter'].includes(command))
   if (field.kind === 'equation') assert.ok(['Graph', 'Restrict'].includes(command))
   if (field.kind === 'object') assert.ok(field.type.split(' | ').every(type =>
    ['Point', 'Line', 'Ray', 'Segment', 'Curve', 'Conic', 'Circle', 'Arc', 'Region', 'Polygon', 'Angle', 'Object'].includes(type)), `${command}: ${field.type}`)
  }
 }
})

for (const returnToSelect of [false, true]) test(`every catalog command completes with return to Select ${returnToSelect}`, () => {
 for (const tool of toolbarButtons.filter(tool => !tool.mode && tool.command !== 'Restrict')) {
  const s = session(source, returnToSelect), command = tool.command
  s.controller.startCommand(command)
  const state = s.state, plan = state.plans[0]
  const candidates = [...state.candidates]
  const pointNames = command === 'UnitVector' ? ['B'] : ['AffineRatio', 'HarmonicConjugate', 'CrossRatio'].includes(command) ? ['A', 'B', 'E', 'F'] :
   command === 'IdentifyCenter' ? ['T', 'A', 'B', 'C'] :
   ['IsogonalConjugate', 'Tangent', 'Invert', 'NegativeInvert', 'InversionImage'].includes(command) ? ['P', 'A', 'B', 'C'] : ['A', 'B', 'C', 'P']
  let pointIndex = 0, curveIndex = 0
  for (const [index, field] of plan.fields.entries()) {
   if (field.kind === 'number') {
    const number = field.label === 'Sides' ? 5 : command === 'Slider' ? [0, 10, 5][index] : field.type === 'Integer' ? 1 :
     ['Arcsec', 'Arccsc', 'Arccosh', 'Arccoth'].includes(command) ? 2 : 0.5
    s.controller.setCommandValue(index, String(number))
   } else if (field.kind === 'side') {
    s.controller.advanceCommand()
    s.controller.place({ point: { x: 2, y: 1 } })
   } else if (field.kind === 'equation') s.controller.setCommandValue(index, 'x^2+y^2=4')
   else {
    const count = field.multiple ? field.minimum ?? 0 : 1
    for (let i = 0; i < count; i++) {
     s.controller.pickCommandField(index)
     const type = field.type.split(' | ')[0]
     const name = type === 'Point' ? pointNames[pointIndex++] :
      type === 'Circle' || type === 'Conic' ? ['c','d','e'][curveIndex++] : type === 'Arc' ? 'a' :
      ['ArcLength', 'SectorArea'].includes(command) ? 'a' : command === 'Tangent' && type === 'Curve' ? 'c' :
      type === 'Line' || type === 'Curve' ? ['g','h'][curveIndex++ % 2] :
      type === 'Segment' ? ['s','u'][curveIndex++ % 2] : type === 'Object' ? 'g' : 'r'
     s.pick(name)
    }
   }
  }
  // Fixed-size geometry tools finish on the last click; value/repeated inputs use Create.
  if (s.state === state) s.controller.completeCommand()
  assert.equal(s.error, '', command)
  if (returnToSelect) assert.equal(s.state, undefined, command)
  else {
   assert.equal(s.state.command, command)
   assert.notEqual(s.state, state)
   assert.ok(s.state.values.every(values => !values.length), command)
   assert.deepEqual(s.state.candidates, candidates, command)
  }
  assert.match(s.document.source, new RegExp(`\\b${command}\\(`), command)
 }
})

test('mixed object and numeric inputs accept negative rotation angles, reject invalid integers, and group undo', () => {
 const s = session()
 s.controller.startCommand('Rotate'); s.pick('g'); s.pick('A')
 s.controller.setCommandValue(1, '-90'); s.controller.completeCommand()
 assert.equal(s.error, '')
 assert.match(s.document.source, /Rotate\(g, -90, A\)/)
 assert.equal(s.history.step(-1).document.source, source)
 assert.match(s.history.step(1).document.source, /Rotate/)
 s.controller.startCommand('TriangleCenter'); s.pick('A'); s.pick('B'); s.pick('C')
 s.controller.setCommandValue(3, '1.5'); s.controller.completeCommand()
 assert.match(s.error, /integer/)
 assert.ok(s.state)
 s.controller.setCommandValue(3, '1'); s.controller.completeCommand()
 assert.equal(s.state, undefined)
})

test('repeated vertices and point-list overloads collect clicks and finish explicitly', () => {
 for (const [command, list] of [['Region', false], ['Area', true]]) {
  const s = session()
  s.controller.startCommand(command)
  if (list) s.controller.changeCommandPlan(s.state.plans.findIndex(plan => plan.fields[0].list))
  s.pick('A'); s.pick('B'); s.pick('C')
  assert.ok(s.state)
  s.controller.completeCommand()
  assert.equal(s.error, '')
  assert.match(s.document.source, list ? /Area\(\[A, B, C\]\)/ : /Region\(A, B, C\)/)
 }
})

test('restriction and intersection filters build conditions from canvas selections', () => {
 const s = session()
 s.controller.startCommand('Restrict')
 s.pick('P')
 s.controller.changeCommandPlan(s.state.plans.findIndex(plan => plan.label === 'X coordinate'))
 s.pick('P'); s.controller.setCommandValue(2, '2'); s.controller.completeCommand()
 assert.equal(s.error, '')
 assert.match(s.document.source, /Restrict\(P, P.x == \(2\)\)/)
 assert.ok(Math.abs(s.document.result.variables.get('P').point.x - 2) < 1e-6)
 const filtered = commandPlans('Intersect').find(plan => plan.label === 'Filtered by Curve')
 assert.deepEqual(filtered.arguments([['g'],['c'],['1'],['h']]), ['g','c','1','IsOn(self, h)'])
})

test('persistent restrictions restart with point selection and clear prior inputs', () => {
 const s = session(source, false)
 s.controller.startCommand('Restrict')
 s.pick('P')
 s.controller.changeCommandPlan(s.state.plans.findIndex(plan => plan.label === 'X coordinate'))
 s.pick('P'); s.controller.setCommandValue(2, '2'); s.controller.completeCommand()
 assert.equal(s.error, '')
 assert.equal(s.state.plans[s.state.plan].label, 'X coordinate')
 assert.equal(s.state.restriction.choosing, true)
 assert.ok(s.state.values.every(values => !values.length))
 s.controller.cancel()
 assert.match(s.document.source, /Restrict\(P, P.x == \(2\)\)/)
 assert.equal(s.history.step(-1).document.source, source)
})

test('method changes and cancellation roll back created points and standalone-point naming', () => {
 const s = session('(0,0)')
 s.controller.startCommand('Rotate')
 s.controller.place({ point: { x: 0, y: 0 }, existing: { row: 1 } })
 assert.match(s.document.source, /A =/)
 s.controller.cancel()
 assert.equal(s.document.source, '(0,0)')
 s.controller.startCommand('Orthocenter')
 s.controller.place({ point: { x: 2, y: 3 } })
 assert.notEqual(s.document.source, '(0,0)')
 s.controller.changeCommandPlan(1)
 assert.equal(s.document.source, '(0,0)')
 assert.ok(s.state)
 s.controller.cancel()
 assert.equal(s.history.snapshot().entries.length, 1)
})

test('canvas pick filters distinguish circles, segments, points, and region targets', () => {
 const s = session(), fields = commandPlans('ExternalTangent')[0].fields
 assert.equal(acceptsCommandField(fields[0], s.document.result.graphs.find(graph => graph.name === 'c').equation), true)
 assert.equal(acceptsCommandField(fields[0], {kind:'conic',conic:{a:1,b:0,c:2,d:0,e:0,f:-1}}), false)
 assert.equal(acceptsCommandField(commandPlans('Orthocenter')[0].fields[0], {kind:'line',line:{a:1,b:0,c:0}}), false)
})

function appTool(t, command, initial = 'A=(0,0)\nB=(4,0)\nC=(1,3)') {
 updateSettings(classicSettings())
 const next = classicSettings(); next.toolbar = [{ name: 'Tool', buttons: [`command:${command}`] }]
 next.canvas.returnToSelect = true
 updateSettings(next); t.after(() => updateSettings(classicSettings()))
 const app = pointApp(t, initial)
 emit(app.toolbar.querySelector('.tool-primary'), 'click')
 return app
}
function click(app, x, y = 320) { app.pointer('pointerdown', x, y); app.pointer('pointerup', x, y) }
const box = (app, index) => app.commandFields.fields.querySelector(`[data-field="${index}"]`)

test('the bar shows only the next step, then one value input', t => {
 const app = appTool(t, 'Rotate')
 assert.equal(app.commandFields.fields.children.length, 0)
 assert.equal(app.commandFields.method.hidden, true)
 click(app, 560, 140); click(app, 500)
 assert.equal(box(app, 1).type, 'number')
 box(app, 1).value = '-90'; emit(box(app, 1), 'input')
 emit(app.commandForm, 'submit')
 assert.equal(app.commandDialog.hidden, false)
 assert.equal(app.commandFields.step.hidden, true)
 assert.match(app.input.value, /Rotate\(C, -90, A\)/)
 app.undo(); assertEditorSource(app.input, 'A=(0,0)\nB=(4,0)\nC=(1,3)')
})

test('new canvas vertices and the completed command are one undo step, while Escape removes provisional vertices', t => {
 const app = appTool(t, 'Orthocenter', '')
 click(app, 500); click(app, 740); click(app, 560, 140)
 const completed = app.input.value
 assert.match(completed, /Orthocenter\(A, B, C\)/)
 app.undo(); assertEditorSource(app.input, '')
 app.undo(true); assert.equal(app.input.value, completed)
 emit(app.toolbar.querySelector('.tool-primary'), 'click')
 click(app, 680, 200)
 emit(app.input.ownerDocument, 'keydown', { key: 'Escape' })
 assert.equal(app.commandDialog.hidden, false)
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assert.equal(app.input.value, completed)
})

test('equations use a single small box and numeric tools validate before modifying the document', t => {
 const app = appTool(t, 'Graph', '')
 assert.equal(box(app, 0).type, 'text')
 box(app, 0).value = 'x^3=y'; emit(box(app, 0), 'input'); emit(app.commandForm, 'submit')
 assert.equal(app.commandDialog.hidden, false)
 assert.ok(app.commandFields.error.textContent)
 assertEditorSource(app.input, '')
 box(app, 0).value = 'x^2+y^2=4'; emit(box(app, 0), 'input'); emit(app.commandForm, 'submit')
 assert.match(app.input.value, /Graph\("x\^2\+y\^2=4"\)/)
 assert.equal(app.commandDialog.hidden, false)
 assert.equal(app.commandFields.step.hidden, true)
})

test('an existing unfilled triangle can be selected directly as a construction input', t => {
 const app = appTool(t, 'Incircle', 'A=(0,0)\nB=(4,0)\nC=(1,3)\nt=Polygon(A,B,C)')
 assert.equal(app.commandFields.method.hidden, true)
 click(app, 560, 280)
 assert.equal(app.commandDialog.hidden, false)
 assert.equal(app.commandFields.step.hidden, true)
 assert.match(app.input.value, /Incircle\(t\)/)
 assert.equal(app.errors.textContent, '')
})

test('selecting a previewed standalone polygon creates a fully closed construction with undo and redo', t => {
 const source = 'Polygon((0,0),(4,0),(1,3'
 const app = appTool(t, 'Incircle', source)
 click(app, 560, 280)
 const completed = `${source}\na = Incircle(Polygon((0,0),(4,0),(1,3)))`
 assertEditorSource(app.input, completed)
 assert.equal(app.errors.textContent, '')
 app.undo(); assertEditorSource(app.input, source)
 app.undo(true); assertEditorSource(app.input, completed)
 assert.equal(app.errors.textContent, '')
})

test('the Center tool accepts a hollow regular polygon alias by its interior', t => {
 const source = 'p=RegularPolygonByCenter((2,2),(4,2),5)\nq=p'
 const app = pointApp(t, source)
 emit(app.tools.center, 'click')
 click(app, 590, 230)
 assertEditorSource(app.input, `${source}\nA = Center(q)`)
 assert.equal(app.errors.textContent, '')
 app.undo()
 assertEditorSource(app.input, source)
})

test('catalog tools infer point, curve, and triangle overloads from the selections', () => {
 const s = session()
 s.controller.startCommand('DirectedAngle'); s.pick('g'); s.pick('h')
 assert.equal(s.error, ''); assert.match(s.document.source, /DirectedAngle\(g, h\)/)
 s.controller.startCommand('Orthocenter'); s.pick('r')
 assert.equal(s.error, ''); assert.match(s.document.source, /Orthocenter\(r\)/)
 s.controller.startCommand('Invert'); s.pick('P'); s.pick('A')
 s.controller.setCommandValue(2, '2'); s.controller.advanceCommand()
 assert.equal(s.error, ''); assert.match(s.document.source, /Invert\(P, A, 2\)/)
})

test('arc midpoint tools infer arcs or three points and retain fixed outputs and undo', () => {
 for (const command of ['ArcMidpoint', 'ComplementArcMidpoint', 'MinorArcMidpoint', 'MajorArcMidpoint', 'Midpoint']) {
  for (const picks of command === 'Midpoint' ? [['a']] : [['a'], ['A', 'B', 'C']]) {
   const s = session()
   s.controller.startCommand(command)
   assert.equal(s.controller.accepts(s.document.result.variables.get('c').equation), false)
   for (const name of picks) s.pick(name)
   assert.equal(s.error, '')
   assert.equal(s.state, undefined)
   assert.ok(s.document.source.endsWith(`${command}(${picks.join(', ')})`))
   const row = s.document.source.split('\n').length
   assert.equal(s.document.result.lineValues.get(row).kind, 'point')
   assert.equal(s.document.beginPointMove(row), undefined)
   assert.equal(s.history.step(-1).document.source, source)
   assert.equal(s.history.step(1).document.source, s.document.source)
  }
 }
})

test('Intersect infers a branch by clicking near the crossing without asking for an index', t => {
 const app = appTool(t, 'Intersect', 'g=Graph("y=0")\nc=Circle((0,0),2)')
 assert.equal(app.commandFields.fields.children.length, 0)
 click(app, 622, 318)
 assert.match(app.input.value, /Intersect\(.*[12]\)/)
 assert.deepEqual(app.dots(), [[520,300]])
 assert.equal(app.errors.textContent, '')
})

test('Intersect closes a previewed standalone tangent before adding the selected intersection index', t => {
 const source = 'A=(0,1)\nc=Circle((0,0),2)\nTangent(A,Circle((0,0),1)'
 const app = appTool(t, 'Intersect', source)
 click(app, 500 - 60 * Math.sqrt(3), 260)
 assert.equal(app.errors.textContent, '')
 assertEditorSource(app.input, `${source}\nB = Intersect(c, Tangent(A,Circle((0,0),1)), 2)`)
 const dots = app.dots()
 assert.equal(dots.length, 2)
 assert.ok(Math.abs(dots[1][0] - (400 - 60 * Math.sqrt(3))) < 1e-7)
 assert.equal(dots[1][1], 240)
 const completed = app.input.value
 app.undo(); assertEditorSource(app.input, source)
 app.undo(true); assertEditorSource(app.input, completed)
 assert.equal(app.errors.textContent, '')
})

test('scalar-only tools advance through one field at a time', t => {
 const app = appTool(t, 'Slider', '')
 assert.equal(app.commandFields.fields.children.length, 1)
 assert.equal(box(app, 1), null)
 box(app, 0).value = '-2'; emit(box(app, 0), 'input'); emit(app.commandForm, 'submit')
 assert.equal(box(app, 0), null)
 assert.equal(app.commandFields.fields.children.length, 1)
 box(app, 1).value = '5'; emit(box(app, 1), 'input'); emit(app.commandForm, 'submit')
 assert.match(app.input.value, /Slider\(-2, 5\)/)
})

for (const command of ['RegularPolygon', 'RegularPolygonByCenter']) for (const direction of [-1, 1]) {
 test(`${command} previews both halves, creates vertices and perimeter, and groups undo (direction ${direction})`, t => {
  const initial = 'A=(0,0)\nB=(4,0)\ng=Line(A,B)', app = appTool(t, command, initial)
  click(app, 500); click(app, 740)
  assert.equal(box(app, 2).attributes['aria-label'], 'Sides')
  assert.equal(box(app, 2).step, '1')
  box(app, 2).value = '5.5'; emit(box(app, 2), 'input'); emit(app.commandForm, 'submit')
  assert.match(app.commandFields.error.textContent, /integer/)
  assertEditorSource(app.input, initial)
  box(app, 2).value = '2'; emit(box(app, 2), 'input'); emit(app.commandForm, 'submit')
  assert.match(app.commandFields.error.textContent, /3 to 1000/)
  assertEditorSource(app.input, initial)
  box(app, 2).value = '4'; emit(box(app, 2), 'input'); emit(app.commandForm, 'submit')
  assert.equal(box(app, 3), null)
  assert.equal(app.commandFields.fields.children.length, 0)
  assert.equal(app.commandFields.submit.hidden, true)
  assert.match(app.commandFields.status.textContent, /Click the side/)
  const hover = y => {
   app.pointer('pointermove', 620, y); app.calls.length = 0; app.browser.flush()
   return app.calls.filter(([name, , , radius]) => name === 'arc' && radius === 3).map(([, x, y]) => [x,y])
  }
  const above = hover(200), below = hover(440)
  assert.ok(above.length, 'hovering above previews generated vertices')
  assert.ok(below.length, 'hovering below previews generated vertices')
  assert.ok(above.every(([, y]) => y < 300))
  assert.ok(below.every(([, y]) => y > 300))
  assertEditorSource(app.input, initial)
  app.pointer('pointerleave', 620, 440); app.calls.length = 0; app.browser.flush()
  assert.equal(app.calls.some(([name, , , radius]) => name === 'arc' && radius === 3), false)
  // Enter cannot accept a stale hover direction; a canvas click is required.
  emit(app.commandForm, 'submit')
  assert.equal(app.commandDialog.hidden, false)
  assertEditorSource(app.input, initial)
  click(app, 620)
  assert.equal(app.commandDialog.hidden, false, 'clicking the dividing line does not choose a side')
  // One pixel from the existing line must use the raw pointer, without snapping.
  click(app, 620, 320 - direction)
  assert.equal(app.commandDialog.hidden, false)
  assert.equal(app.commandFields.step.hidden, true)
  assert.match(app.input.value, new RegExp(`${command}\\(A, B, 4, ${direction}\\)`))
  assert.equal((app.input.value.match(/Vertex\(/g) ?? []).length, command === 'RegularPolygon' ? 2 : 3)
  assert.equal(app.dots().length, command === 'RegularPolygon' ? 4 : 5)
  assert.equal(app.errors.textContent, '')
  const completed = app.input.value
  app.undo(); assertEditorSource(app.input, initial)
  app.undo(true); assert.equal(app.input.value, completed)
 })
}

test('regular polygon cancellation removes provisional canvas points and restores history', t => {
 const app = appTool(t, 'RegularPolygon', '')
 click(app, 500); click(app, 740)
 assert.match(app.input.value, /Point|\(0, 0\)/)
 box(app, 2).value = '4'; emit(box(app, 2), 'input'); emit(app.commandForm, 'submit')
 emit(app.input.ownerDocument, 'keydown', { key: 'Escape' })
 assert.equal(app.commandDialog.hidden, false)
 assert.equal(app.commandFields.step.textContent, 'Step 1')
 assertEditorSource(app.input, '')
 app.undo(); assertEditorSource(app.input, '')
})

test('regular polygon side previews switch without changing source, saved direction, or history', () => {
 const s = session()
 s.controller.startCommand('RegularPolygon'); s.pick('A'); s.pick('B')
 s.controller.setCommandValue(2, '4'); s.controller.advanceCommand()
 const before = s.document.snapshot(), history = s.history.snapshot()
 const preview = s.controller.preview({ point: { x: 3, y: -2 } })
 assert.equal(preview.length, 3)
 assert.equal(preview[0].kind, 'region')
 assert.equal(preview[0].points.length, 4)
 assert.ok(preview[0].points[2].y < 0)
 assert.ok(s.controller.preview({ point: { x: 3, y: 2 } })[0].points[2].y > 0)
 assert.deepEqual(s.state.values[3], [])
 assert.deepEqual(s.controller.overlay(), [])
 assert.deepEqual(s.controller.preview({ point: { x: 3, y: 0 } }), [])
 assert.deepEqual(s.document.snapshot(), before)
 assert.deepEqual(s.history.snapshot(), history)
})

test('side picking follows the dividing line after panning and pointer-centered zoom', t => {
 const initial = 'A=(0,0)\nB=(4,0)', app = appTool(t, 'RegularPolygon', initial)
 click(app, 500); click(app, 740)
 box(app, 2).value = '4'; emit(box(app, 2), 'input'); emit(app.commandForm, 'submit')
 app.pointer('pointerdown', 780, 500)
 app.pointer('pointermove', 810, 520)
 app.pointer('pointerup', 810, 520)
 assertEditorSource(app.input, initial)
 emit(app.canvas, 'wheel', { clientX: 530, clientY: 340, deltaY: -Math.log(2) / .002, deltaMode: 0 })
 click(app, 620, 339)
 assert.equal(app.commandDialog.hidden, false)
 assert.equal(app.commandFields.step.hidden, true)
 assert.match(app.input.value, /RegularPolygon\(A, B, 4, 1\)/)
 assert.equal(app.dots().length, 4)
 assert.equal(app.errors.textContent, '')
})

test('side selection never relies on a preceding preview or enabled construction previews', t => {
 const initial = 'A=(0,0)\nB=(4,0)', app = appTool(t, 'RegularPolygon', initial)
 const settings = classicSettings(); settings.canvas.constructionPreview = false
 settings.canvas.returnToSelect = true
 settings.toolbar = [{ name: 'Polygon', buttons: ['command:RegularPolygon'] }]
 updateSettings(settings)
 emit(app.toolbar.querySelector('.tool-primary'), 'click')
 click(app, 500); click(app, 740)
 box(app, 2).value = '4'; emit(box(app, 2), 'input'); emit(app.commandForm, 'submit')
 click(app, 620, 440)
 assert.equal(app.commandDialog.hidden, false)
 assert.equal(app.commandFields.step.hidden, true)
 assert.match(app.input.value, /RegularPolygon\(A, B, 4, -1\)/)
 assert.equal(app.errors.textContent, '')
})

test('cross ratio tools guide four ordered point picks and create one reversible numeric definition', t => {
 const initial = 'A=(0,0)\nB=(2,0)\nC=(4,0)\nD=(6,0)', app = appTool(t, 'CrossRatio', initial)
 assert.equal(app.commandFields.status.textContent, 'Select first point')
 click(app, 500)
 assert.equal(app.commandFields.status.textContent, 'Select second point')
 click(app, 620); click(app, 740)
 assert.equal(app.commandFields.status.textContent, 'Select fourth point')
 click(app, 860)
 assert.equal(app.commandDialog.hidden, false)
 assert.equal(app.commandFields.step.hidden, true)
 assert.equal(app.errors.textContent, '')
 assert.match(app.input.value, /CrossRatio\(A, B, C, D\)/)
 const completed = app.input.value
 app.undo(); assertEditorSource(app.input, initial)
 app.undo(true); assert.equal(app.input.value, completed)
})
