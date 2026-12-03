/* Preview readiness follows all remaining overloads, with no provisional edits on hover. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { pointApp, emit } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { createConstructionController } = await import(moduleUrl('src/construction.ts'))
const { createHistory } = await import(moduleUrl('src/document/history.ts'))
const { createAttributeStore } = await import(moduleUrl('src/presentation/attribute-store.ts'))
const { toolbarButtons } = await import(moduleUrl('src/settings/toolbar.ts'))
const { functionOverloads } = await import(moduleUrl('src/language/signatures.ts'))
const { appearancePresets, defaultSettings, updateSettings } = await import(moduleUrl('src/settings/model.ts'))
const classicSettings = () => ({ ...defaultSettings(), appearance: { ...appearancePresets.Classic } })
const source = 'A=(0,0)\nB=(6,0)\nC=(1,4)\nP=(4,3)\ng=Line(A,B)\nc=Circle(A,2)\nt=Polygon(A,B,C)\nE=(2,0)'

function session() {
 const document = createDocument(source), attributes = createAttributeStore()
 const snapshot = () => ({ document: document.snapshot(), attributes: attributes.snapshot() })
 const history = createHistory(snapshot())
 const controller = createConstructionController(document, attributes, {
  snapshot, history: () => history, select() {}, present() {}, focusCanvas() {}, cancelSliderDrag() {},
  isBlocked: () => false, isNumberInputOpen: () => false, openNumberInput() {}, closeNumberInput() {},
 })
 const placement = name => {
  const graph = document.result.graphs.find(graph => graph.name === name)
  assert.ok(graph, name)
  return { point: graph.equation.point ?? { x: 0, y: 0 }, object: { row: graph.row, name, equation: graph.equation } }
 }
 return { document, controller, history, placement, pick(name) { controller.place(placement(name)) } }
}

for (const tool of toolbarButtons.filter(tool => !tool.mode &&
 !['IdentifyCenter','Inradius','Circumradius','AffineRatio'].includes(tool.command) && !tool.command.startsWith('Is') &&
 functionOverloads(tool.command).some(types => types.length === 3 && types.every(type => type === 'Point')))) {
 test(`${tool.command} previews the final point through the catalog's inferred input path`, () => {
  const s = session(); s.controller.startCommand(tool.command)
  assert.deepEqual(s.controller.preview(s.placement('A')), [])
  s.pick('A')
  assert.deepEqual(s.controller.preview(s.placement('B')), [])
  s.pick('B')
  const before = s.document.snapshot(), result = s.document.result, history = s.history.snapshot()
  const finalPoint = tool.command === 'HarmonicConjugate' ? 'E' : 'C'
  const preview = s.controller.preview(s.placement(finalPoint))
  assert.ok(preview.length, tool.command)
  assert.deepEqual(s.document.snapshot(), before)
  assert.equal(s.document.result, result)
  assert.deepEqual(s.history.snapshot(), history)
  assert.deepEqual(preview, s.document.previewCommand(tool.command, ['A','B',finalPoint]))
 })
}

test('numeric affine ratios do not create preview geometry or provisional point definitions', () => {
 const s = session(); s.controller.startCommand('AffineRatio'); s.pick('A'); s.pick('B')
 const before = s.document.snapshot(), history = s.history.snapshot()
 assert.deepEqual(s.controller.preview(s.placement('E')), [])
 assert.deepEqual(s.document.snapshot(), before)
 assert.deepEqual(s.history.snapshot(), history)
 s.pick('E')
 assert.deepEqual(s.document.result.errors, [])
 assert.equal(s.document.result.lineValues.get(9).value, 1 / 3)
 assert.equal(s.document.result.graphs.some(graph => graph.row === 9), false)
})

test('default tools preview midpoints, angles, bisectors, and the next polygon vertex', () => {
 for (const [mode, picks, kind] of [
  ['center',['A'],'point'], ['angle',['A','B'],'angle'], ['angleBisector',['A','B'],'line'],
  ['perpendicular',['g'],'line'], ['parallel',['g'],'line'], ['polygon',['A','B'],'line'],
 ]) {
  const s = session(); s.controller.setMode(mode)
  for (const name of picks) s.pick(name)
  const before = s.document.snapshot()
  const preview = s.controller.preview(s.placement('C'))
  assert.ok(preview.length, mode)
  assert.equal(preview[0].kind, kind, mode)
  assert.deepEqual(s.document.snapshot(), before)
 }
})

test('any remaining non-point input possibility suppresses previews, including when hovering a valid point', () => {
 for (const [mode, picks, target] of [
  ['center',[],'A'], ['perpendicularBisector',[],'A'], ['angle',[],'A'],
  ['reflect',['P'],'A'], ['tangent',['c'],'P'], ['perpendicular',['A'],'B'], ['polar',['P'],'C'],
 ]) {
  const s = session(); s.controller.setMode(mode)
  for (const name of picks) s.pick(name)
  assert.deepEqual(s.controller.preview(s.placement(target)), [], mode)
 }
 for (const [command, picks, target] of [
  ['Orthocenter',[],'A'], ['DirectedAngle',[],'A'], ['Trace',[],'A'],
  ['Translate',[],'A'], ['Circle',['A'],'B'], ['Invert',['P'],'A'], ['IsogonalConjugate',['P'],'A'], ['Tangent',['c'],'P'],
 ]) {
  const s = session(); s.controller.startCommand(command)
  for (const name of picks) s.pick(name)
  // Even a supplied radius must not resolve Invert's point-or-circle choice.
  if (command === 'Invert') s.controller.setCommandValue(2, '2')
  assert.deepEqual(s.controller.preview(s.placement(target)), [], command)
 }
})

test('point-only overloads resume previews after ambiguity is resolved, including variable vertices', () => {
 const s = session(); s.controller.startCommand('IsogonalConjugate')
 s.pick('P'); s.pick('A'); s.pick('B')
 assert.equal(s.controller.preview(s.placement('C'))[0].kind, 'point')
 s.controller.cancel(); s.controller.startCommand('Region')
 s.pick('A'); s.pick('B')
 assert.equal(s.controller.preview(s.placement('C'))[0].kind, 'region')
 s.controller.cancel(); s.controller.startCommand('Translate'); s.pick('t')
 const preview = s.controller.preview({point:{x:2,y:3}})
 assert.equal(preview[0].kind, 'region')
 assert.deepEqual(preview[0].points[0], {x:2,y:3})
})

test('supplied numeric values preview transformations and update without mutating the selected geometry', () => {
 const s = session(); s.controller.startCommand('Rotate'); s.pick('g')
 assert.deepEqual(s.controller.preview(s.placement('A')), [])
 s.controller.setCommandValue(1, '90')
 assert.equal(s.controller.preview(s.placement('A'))[0].kind, 'line')
 s.pick('A')
 const before = s.document.snapshot()
 const first = s.controller.overlay()
 s.controller.setCommandValue(1, '45')
 assert.notDeepEqual(s.controller.overlay(), first)
 s.controller.setCommandValue(1, 'invalid')
 assert.deepEqual(s.controller.overlay(), [])
 assert.deepEqual(s.document.snapshot(), before)
})

test('point outputs render as temporary markers, follow the mouse, honor settings, and clear on leave/cancellation', t => {
 const settings = classicSettings(); settings.toolbar = [{name:'Center',buttons:['command:Orthocenter']}]
 updateSettings(settings); t.after(() => updateSettings(classicSettings()))
 const app = pointApp(t, source)
 emit(app.toolbar.querySelector('.tool-primary'), 'click')
 const click = (x,y=320) => { app.pointer('pointerdown',x,y); app.pointer('pointerup',x,y) }
 click(500); click(860)
 const before = app.input.value
 const markers = () => {
  app.calls.length = 0; app.browser.flush()
  return app.calls.filter(([name,,,radius]) => name === 'arc' && radius === 3)
 }
 app.pointer('pointermove',560,80)
 assert.ok(markers().length)
 assert.equal(app.input.value,before)
 app.pointer('pointerleave',560,80)
 assert.deepEqual(markers(),[])
 app.pointer('pointermove',620,140)
 assert.ok(markers().length)
 settings.canvas.constructionPreview = false; updateSettings(settings)
 assert.deepEqual(markers(),[])
 assertEditorSource(app.input,source)
 app.dispose()
 assert.equal(app.browser.frames.size,0)
})
