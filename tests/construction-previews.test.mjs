/* Previews use the same constructions as completed values and leave no document state. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { canonicalFunctionNames } = await import(moduleUrl('src/language/builtins.ts'))
const { functionOverloads } = await import(moduleUrl('src/language/signatures.ts'))

function onEquation(equation, {x,y}) {
  const q=equation.conic
  const residual=q.a*x*x+q.b*x*y+q.c*y*y+q.d*x+q.e*y+q.f
  assert.ok(Math.abs(residual)<1e-10,JSON.stringify({equation,x,y}))
}

for (const [command,source,references,targets] of [
  ['Conic','A=(2,0)\nB=(-2,0)\nC=(0,2)\nD=(0,-2)',['A','B','C','D'],[{x:1.2,y:1.6},{x:2,y:2}]],
  ['Ellipse','F=(-3,0)\nG=(3,0)',['F','G'],[{x:0,y:2},{x:1,y:3}]],
  ['Hyperbola','F=(-3,0)\nG=(3,0)',['F','G'],[{x:1,y:0},{x:2,y:1}]],
]) test(`${command} previews start when determined, follow the pointer, and preserve source, inputs, and branch history`, () => {
  const doc=createDocument(source), before=doc.snapshot()
  assert.deepEqual(doc.previewConstruction(command,references.slice(0,-1),targets[0]),[])
  const first=doc.previewConstruction(command,references,targets[0])
  const second=doc.previewConstruction(command,references,targets[1])
  assert.equal(first.length,1)
  assert.equal(second.length,1)
  onEquation(first[0],targets[0])
  onEquation(second[0],targets[1])
  assert.notDeepEqual(first,second)
  if (command==='Conic') for (const name of references) onEquation(first[0],doc.getPoint(name))
  assert.deepEqual(doc.snapshot(),before)
  const row=doc.appendPoint(targets[0])
  const name=doc.ensurePointName(row)
  const output=doc.appendConstruction(command,[...references,name])
  assert.deepEqual(doc.result.lineValues.get(output).equation,first[0])
})

test('perpendicular bisector previews remain equidistant from both inputs and ignore coincident inputs', () => {
  const doc=createDocument('A=(1,1)'), before=doc.snapshot()
  const horizontal=doc.previewConstruction('PerpendicularBisector',['A'],{x:1,y:3})[0].line
  const vertical=doc.previewConstruction('PerpendicularBisector',['A'],{x:3,y:1})[0].line
  assert.ok(Math.abs(horizontal.a*5+horizontal.b*2-horizontal.c)<1e-10)
  assert.ok(Math.abs(vertical.a*2+vertical.b*5-vertical.c)<1e-10)
  assert.deepEqual(doc.previewConstruction('PerpendicularBisector',['A'],{x:1,y:1}),[])
  assert.deepEqual(doc.snapshot(),before)
})

test('temporarily invalid conic previews disappear and recover without recording inputs', () => {
  const doc=createDocument('F=(-3,0)\nG=(3,0)'), before=doc.snapshot()
  assert.deepEqual(doc.previewConstruction('Hyperbola',['F','G'],{x:0,y:2}),[])
  assert.equal(doc.previewConstruction('Hyperbola',['F','G'],{x:1,y:2}).length,1)
  assert.deepEqual(doc.previewConstruction('Ellipse',['F','G'],{x:0,y:0}),[])
  assert.equal(doc.previewConstruction('Ellipse',['F','G'],{x:0,y:2}).length,1)
  assert.deepEqual(doc.snapshot(),before)
})

const source = 'A=(0,0)\nB=(6,0)\nC=(1,4)\nP=(4,3)\ng=Line(A,B)\nc=Circle(A,2)\nt=Polygon(A,B,C)\nr=Region(A,B,C)\na=Angle(A,B,C)\nE=(2,0)'

function geometry(value) {
  if (value.kind === 'curve') return [value.equation]
  if (value.kind === 'polygon') return [value.region]
  if (value.kind === 'list') return value.items.flatMap(geometry)
  if (value.kind === 'trace') return geometry(value.object)
  return [value]
}

for (const command of canonicalFunctionNames.filter(command => !command.startsWith('Is') &&
  !['IdentifyCenter','Inradius','Circumradius','AffineRatio'].includes(command) && functionOverloads(command).some(types =>
    types.length === 3 && types.every(type => type === 'Point')))) {
  test(`${command} previews its three-point output using normal evaluation and leaves no state`, () => {
    const doc = createDocument(source), before = doc.snapshot(), result = doc.result
    const finalPoint = command === 'HarmonicConjugate' ? 'E' : 'C'
    const target = doc.getPoint(finalPoint)
    const preview = doc.previewConstruction(command, ['A','B'], target)
    assert.ok(preview.length, command)
    assert.deepEqual(doc.snapshot(), before)
    assert.equal(doc.result, result)
    const row = doc.appendCommand(command, `A, B, ${finalPoint}`)
    assert.deepEqual(preview, geometry(doc.result.lineValues.get(row)))
  })
}

for (const object of ['A','g','c','t','r','a']) {
  test(`Translate previews transformed ${object} geometry, including point, region, and angle outputs`, () => {
    const doc = createDocument(source), before = doc.snapshot()
    const preview = doc.previewConstruction('Translate', [object], {x:2,y:3})
    assert.ok(preview.length)
    assert.deepEqual(doc.snapshot(), before)
    const row = doc.appendCommand('Translate', `${object}, (2,3)`)
    assert.deepEqual(preview, geometry(doc.result.lineValues.get(row)))
  })
}

test('inline references, aliases, list extraction, and stored anonymous Point positions preview without naming or moving them', () => {
  const doc = createDocument('Point()\nA=(0,0)\nB=(6,0)\nC=(1,4)\nt=Polygon(A,B,C)\nshapes=[t]\nu=shapes[0]')
  doc.beginPointMove(1).move({x:1.123456789,y:2.987654321})
  const before = doc.snapshot(), point = doc.result.graphs.find(graph => graph.row === 1).equation
  const reference = doc.previewReference(1, point)
  const moved = doc.previewCommand('Translate', [reference, '(2,3)'])
  assert.deepEqual(moved, [{kind:'point',point:{x:point.point.x+2,y:point.point.y+3}}])
  assert.equal(doc.previewCommand('Translate', ['u[0]', '(2,3)'])[0].kind, 'line')
  assert.equal(doc.previewCommand('Translate', ['shapes[0]', '(2,3)'])[0].kind, 'region')
  assert.deepEqual(doc.snapshot(), before)
})

test('preview intersections and tangents share incidence/order while isolating branch history', () => {
  const doc = createDocument('A=(2,0)\nc=Circle((0,0),2)\ng=Line(A,(3,0))\nP=(4,3)\nold=IntersectList(g,c)\ntangents=TangentList(P,c)')
  const before = doc.snapshot(), oldResult = doc.result
  const preview = doc.previewCommand('Intersect', ['g','c'])
  const tangent = doc.previewCommand('TangentList', ['P','c'])
  assert.equal(tangent.length, 2)
  assert.deepEqual(doc.snapshot(), before)
  assert.equal(doc.result, oldResult)
  const row = doc.appendCommand('Intersect', 'g, c')
  assert.deepEqual(preview, geometry(doc.result.lineValues.get(row)))
})

test('degenerate or incomplete results vanish and recover without evaluating restrictions or leaking errors', () => {
  const doc = createDocument(source), before = doc.snapshot(), errors = doc.result.errors
  assert.deepEqual(doc.previewCommand('Circumcenter', ['A','A','B']), [])
  assert.deepEqual(doc.previewCommand('Rotate', ['g','','A']), [])
  assert.deepEqual(doc.previewCommand('Restrict', ['A','A.x==9']), [])
  assert.equal(doc.previewCommand('Circumcenter', ['A','B','C']).length, 1)
  assert.deepEqual(doc.snapshot(), before)
  assert.equal(doc.result.errors, errors)
})
