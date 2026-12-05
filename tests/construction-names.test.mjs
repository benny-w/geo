/* Generated names follow evaluated output types, including overloaded transformations. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { pointApp, emit } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { defaultSettings, updateSettings } = await import(moduleUrl('src/settings/model.ts'))
const source = 'A=(0,0)\nB=(4,0)\nC=(1,3)\nP=(4,3)\ng=Line(A,B)\nc=Circle(A,2)\nm=Graph("x=1")'
const nameAt = (document, row) => document.source.split('\n')[row - 1].match(/^([^=]+)\s*=/)[1].trim()

for (const [command, inputs] of [
 ['Midpoint','A,B'], ['Orthocenter','A,B,C'], ['Incenter','A,B,C'], ['Circumcenter','A,B,C'],
 ['Excenter','A,B,C'], ['TriangleCenter','A,B,C,2'], ['Foot','P,g'], ['Intersect','g,c'],
 ['Polar','m,c'], ['Reflect','P,g'], ['Translate','P,(1,2)'], ['Rotate','P,45,A'],
 ['Invert','P,c'], ['NegativeInvert','P,A,2'], ['InversionImage','P,A,2'], ['Point','c'], ['Trace','P'],
]) {
 test(`${command} uses a capital name when its result is a point`, () => {
  const document = createDocument(source), row = document.appendCommand(command, inputs)
  assert.match(nameAt(document,row), /^[A-Z](?:_[a-z0-9]+)?$/)
  const value = document.result.lineValues.get(row)
  assert.equal(value.kind === 'trace' ? value.object.kind : value.kind, 'point')
  if (!['Point','Trace','InversionImage'].includes(command)) assert.equal(document.beginPointMove(row), undefined)
 })
}

for (const [command, inputs] of [
 ['Line','A,B'], ['Segment','A,B'], ['Ray','A,B'], ['Circle','A,2'], ['Arc','A,B,C'],
 ['Polar','P,c'], ['Reflect','g,A'], ['Translate','g,P'], ['Rotate','g,45,A'], ['Invert','g,c'],
 ['Graph','"x^2+y^2=4"'], ['Region','A,B,C'], ['Polygon','A,B,C'], ['Angle','A,B,C'],
 ['Slider','0,5'], ['Distance','A,B'], ['Radius','c'], ['sqrt','4'], ['IsCollinear','A,B,C'], ['Trace','g'],
]) {
 test(`${command} uses a lowercase name for its non-point result`, () => {
  const document = createDocument(source), row = document.appendCommand(command, inputs)
  assert.match(nameAt(document,row), /^[a-z]\d*$/)
  const value = document.result.lineValues.get(row)
  assert.notEqual(value.kind === 'trace' ? value.object.kind : value.kind, 'point')
 })
}

test('lists keep lowercase container names and name each extracted result by its own type', () => {
 for (const [command, inputs, itemKind] of [['IntersectList','g,c','point'], ['TangentList','P,c','curve']]) {
  const document = createDocument(source), start = document.source.split('\n').length
  const last = document.appendCommand(command, inputs)
  assert.match(nameAt(document,start+1), /^[a-z]\d*$/)
  for (let row=start+2; row<=last; row++) {
   assert.equal(document.result.lineValues.get(row).kind,itemKind)
   assert.match(nameAt(document,row),itemKind === 'point' ? /^[A-Z](?:_\d+)?$/ : /^[a-z]\d*$/)
  }
 }
})

test('generated points and curves skip occupied names and retain their separate suffix conventions', () => {
 const upper = Array.from({length:26}, (_,i) => `${String.fromCharCode(65+i)}=(${i},0)`)
 const lower = [...'abcdefghijklmnopqrstuvwz'].map(name => `${name}=1`)
 const document = createDocument([...upper,...lower].join('\n'))
 let row = document.appendCommand('Midpoint','A,B')
 assert.equal(nameAt(document,row),'A_1')
 row = document.appendCommand('Line','A,B')
 assert.equal(nameAt(document,row),'a1')
 assert.deepEqual(document.result.errors,[])
})

for (const [command, expected] of [
 ['Circumcenter', ['O','P','Q']], ['Incenter', ['I','J','K']],
 ['Excenter', ['I_a','J_a','K_a']], ['Orthocenter', ['H','H_1','H_2']],
]) test(`${command} chooses conventional names and skips occupied names of any type`, () => {
 const triangle='A=(0,0)\nB=(4,0)\nC=(1,3)', document=createDocument(triangle)
 for (const name of expected) {
  const row=document.appendCommand(command,'A,B,C')
  assert.equal(nameAt(document,row),name)
 }
 const occupied=createDocument(`${triangle}\n${expected[0]}=1\n${expected[1]}=Line(A,B)`)
 assert.equal(nameAt(occupied,occupied.appendCommand(command,'A,B,C')),expected[2])
 const pending=createDocument(`${triangle}\nChosen = `)
 assert.equal(nameAt(pending,pending.appendCommand(command,'A,B,C')),'Chosen')
 assert.deepEqual(document.result.errors,[])
 assert.deepEqual(occupied.result.errors,[])
})

test('excenter names use the opposite vertex for both input forms and retain valid decorated names', () => {
 const document=createDocument('A=(0,0)\nB=(4,0)\nC=(1,3)\nt=Polygon(A,B,C)\nD_1=A')
 for (const [inputs, name] of [['B,C,A','I_b'],['t,C','I_c'],['D_1,B,C','I_d_1']]) {
  assert.equal(nameAt(document,document.appendCommand('Excenter',inputs)),name)
 }
 assert.deepEqual(document.result.errors,[])
})

test('center naming continues with suffixes after exhausting the alphabet', () => {
 const occupied=[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((name,index)=>`${name}=(${index},${index*index%5})`).join('\n')
 const document=createDocument(`${occupied}\nH_1=1\nI_a=1\nJ_a=1`)
 assert.equal(nameAt(document,document.appendCommand('Circumcenter','A,B,C')),'A_1')
 assert.equal(nameAt(document,document.appendCommand('Incenter','A,B,C')),'B_1')
 assert.equal(nameAt(document,document.appendCommand('Orthocenter','A,B,C')),'H_2')
 assert.deepEqual(document.result.errors,[])
})

for (const [command,name] of [['Circumcenter','O'],['Incenter','I'],['Excenter','I_a'],['Orthocenter','H']])
test(`canvas-created ${command} uses its conventional name and retains single-step undo/redo`, t => {
 const settings = defaultSettings(); settings.toolbar = [{name:'Center',buttons:[`command:${command}`]}]
 updateSettings(settings); t.after(() => updateSettings(defaultSettings()))
 const initial = 'A=(0,0)\nB=(4,0)\nC=(1,3)', app = pointApp(t, initial)
 emit(app.toolbar.querySelector('.tool-primary'),'click')
 for (const [x,y] of [[500,320],[740,320],[560,140]]) {
  app.pointer('pointerdown',x,y); app.pointer('pointerup',x,y)
 }
 assert.ok(app.input.value.includes(`${name} = ${command}(A, B, C)`))
 const created = app.input.value
 app.undo(); assertEditorSource(app.input, initial)
 app.undo(true); assert.equal(app.input.value,created)
 assert.equal(app.errors.textContent,'')
})

test('new objects fill the first unfinished assignment, retaining whitespace, comments, and source order', () => {
 const document = createDocument("// Ignored =\n  P'_{2} =  // point\nQ=\nR = (\nU = missing")
 assert.equal(document.appendPoint({x:2,y:3}),2)
 assert.equal(document.source,"// Ignored =\n  P'_{2} =  (2, 3) // point\nQ=\nR = (\nU = missing")
 assert.equal(document.appendPoint({x:5,y:6}),3)
 assert.equal(document.source.split('\n')[2],'Q=(5, 6)')
 assert.deepEqual(document.getPoint("P'_{2}"),{x:2,y:3})
 assert.deepEqual(document.result.errors.map(error=>error.row),[4,5])
})

test('curve, polygon, numeric, and list outputs reuse pending names regardless of capitalization', () => {
 for (const [command, inputs, kind] of [['Line','A,B','curve'],['Polygon','A,B,C','polygon'],['Distance','A,B','number'],['IntersectList','g,c','list']]) {
  const document=createDocument(`${source}\nChosen = \nOther = `)
  document.appendCommand(command,inputs)
  assert.equal(document.result.variables.get('Chosen').kind,kind)
  if(kind==='list') assert.equal(document.result.variables.get('Other').kind,'point')
  else assert.equal(document.source.split('\n').at(-1),'Other = ')
 }
})

test('polygon and fixed-length segment tools use pending names and the actual inserted point row', () => {
 const polygon=createDocument('A=(0,0)\nB=(4,0)\nC=(1,3)\ntri=')
 assert.equal(polygon.appendPolygon(['A','B','C']),4)
 assert.equal(polygon.result.variables.get('tri').kind,'polygon')
 const segment=createDocument('A=(2,3)\nP=\nlength=2\ns=')
 segment.appendLengthSegment('A',4)
 assert.deepEqual(segment.getPoint('P'),{x:6,y:3})
 assert.equal(segment.result.variables.get('s').kind,'curve')
 assert.equal(segment.source.split('\n')[2],'length=2')
 assert.deepEqual(segment.result.errors,[])
})

test('failed commands filling earlier rows roll back, leaving unrelated diagnostics alone', () => {
 const document=createDocument('A=(0,0)\nB=(1,0)\noutput=\ninvalid = missing')
 const before=document.source
 assert.throws(()=>document.appendCommand('Circle','A,-2'))
 assert.equal(document.source,before)
 assert.equal(document.appendCommand('Line','A,B'),3)
 assert.deepEqual(document.result.errors.map(error=>error.row),[4])
})

test('reserved names, comparisons, multi-assignments, and nonempty expressions are not placeholders', () => {
 const initial='Point=\nx=\ny=\nA==\nB,C=\nD=(\nE=missing'
 const document=createDocument(initial)
 assert.equal(document.appendPoint({x:1,y:2}),8)
 assert.ok(document.source.startsWith(initial))
})

test('canvas construction fills placeholders in order with grouped undo and cancellation', t => {
 const initial='P = \nQ = \ng = ',app=pointApp(t,initial)
 emit(app.tools.line,'click')
 for(const x of [500,620]) {app.pointer('pointerdown',x,320);app.pointer('pointerup',x,320)}
 assertEditorSource(app.input,'P = (0, 0)\nQ = (2, 0)\ng = Line(P, Q)')
 assert.equal(app.errors.textContent,'')
 const completed=app.input.value
 app.undo();assertEditorSource(app.input,initial)
 app.undo(true);assertEditorSource(app.input,completed)
 app.undo()
 app.pointer('pointerdown',500,320);app.pointer('pointerup',500,320)
 emit(app.commandFields.cancel,'click')
 assertEditorSource(app.input,initial)
})
