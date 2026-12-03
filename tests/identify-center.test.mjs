/* Construction identities require varied, constrained probes without document edits. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram, parseProgram, evaluateProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { supportedTriangleCenters } = await import(moduleUrl('src/geometry/triangle-centers.ts'))
const source = 'A=(0,0)\nB=(4,0)\nC=(1,3)\nt=Polygon(A,B,C)'

function identified(source, expected, name = 'k') {
  const result = runProgram(source)
  assert.deepEqual(result.errors, [], source)
  assert.equal(result.variables.get(name)?.value, expected, source)
  return result
}

test('independent median and perpendicular-bisector constructions identify their centers', () => {
  identified(`${source}\nP=Intersect(Line(A,Midpoint(B,C)),Line(B,Midpoint(C,A)))\nk=IdentifyCenter(P,A,B,C)`, 2)
  identified(`${source}\nP=Intersect(PerpendicularBisector(A,B),PerpendicularBisector(A,C))\nk=IdentifyCenter(P,t)`, 3)
})

test('all supported ETC constructions survive identification across moving triangles', () => {
  for (const index of supportedTriangleCenters) {
    identified(`${source}\nP=TriangleCenter(t,${index})\nk=IdentifyCenter(P,t)`, index)
  }
})

test('overloads include regions, polygon outputs, aliases, nested calls and list extraction', () => {
  for (const triangle of ['A,B,C', 't', 'copy', 'items[0]', 'Region(A,B,C)', 'Polygon(A,B,C)']) {
    identified(`${source}\ncopy=t\nitems=[copy,Centroid(t)]\nk=IdentifyCenter(items[1],${triangle})`, 2)
  }
  identified(`${source}\nc,a,b,r=Polygon(A,B,C)\nk=IdentifyCenter(Circumcenter(r),r)`, 3)
  identified(`${source}\nk=IdentifyCenter(Centroid(t),t)\nQ=TriangleCenter(t,k)\nj=IdentifyCenter(Q,t)`, 2, 'j')
})

test('probes distinguish centers that currently coincide and reject accidental point overlap', () => {
  identified(`A=(0,0)\nB=(2,0)\nC=(1,${Math.sqrt(3)})\nt=Polygon(A,B,C)\nk=IdentifyCenter(Centroid(t),t)`, 2)
  const result = runProgram('A=(0,0)\nB=(4,0)\nC=(0,3)\nt=Polygon(A,B,C)\nk=IdentifyCenter(A,t)\nother=42')
  assert.deepEqual(result.errors.map(error => error.row), [5])
  assert.match(result.errors[0].message, /no supported center/)
  assert.equal(result.variables.get('other').value, 42)
})

test('persistent ambiguity under an equilateral construction chooses the lowest ETC index', () => {
  identified('A=(0,0)\nB=(4,0)\nC=Rotate(B,60,A)\nt=Polygon(A,B,C)\nk=IdentifyCenter(Centroid(t),t)', 1)
})

test('curve-constrained points retain their domains while their supporting circle moves', () => {
  identified('O=(1,2)\nc=Circle(O,3)\nA=Point(c)\nB=Point(c)\nC=Point(c)\nRestrict(A,A.x==4)\nRestrict(B,B.y==5)\nRestrict(C,C.x==-2)\nt=Polygon(A,B,C)\nk=IdentifyCenter(O,t)', 3)
  identified('A=(-1,1)\nB=(3,1)\nC=Point(PerpendicularLine(A,Line(A,B)))\nt=Polygon(A,B,C)\nk=IdentifyCenter(A,t)', 4)
})

test('Restrict conditions, including ones after the identification, remain enforced in trials', () => {
  for (const later of [false, true]) {
    const restriction = 'Restrict(C,IsOn(C,PerpendicularLine(A,Line(A,B))))'
    const lines = ['A=(0,0)', 'B=(4,0)', 'C=(0,3)', 't=Polygon(A,B,C)', 'k=IdentifyCenter(A,t)']
    lines.splice(later ? 5 : 3, 0, restriction)
    identified(lines.join('\n'), 4)
  }
})

test('probe evaluation does not publish point, slider, or intersection branch changes', () => {
  const base = `${source}\nr=Slider(1,5,2)\ng=Circle(A,r)\nP=Point(g)\nh=Line(B,C)\nhits=IntersectList(g,h)`
  const baseline = runProgram(base)
  const inputs = new Map(baseline.pointInputs), sliders = new Map(baseline.sliderInputs)
  const history = structuredClone(baseline.intersectionHistory)
  const result = evaluateProgram(parseProgram(`${base}\nk=IdentifyCenter(Centroid(t),t)`), inputs, undefined, undefined, sliders, history)
  assert.deepEqual(result.errors, [])
  assert.deepEqual(inputs, baseline.pointInputs)
  assert.deepEqual(sliders, baseline.sliderInputs)
  assert.deepEqual(history, baseline.intersectionHistory)
  assert.deepEqual(result.pointInputs, baseline.pointInputs)
  assert.deepEqual(result.intersectionHistory, baseline.intersectionHistory)
  assert.deepEqual(result.graphs, baseline.graphs)
})

test('identification follows prepared drags, recovers from degeneracy, and preserves rollback', () => {
  const document = createDocument(`${source}\nP=Centroid(t)\nk=IdentifyCenter(P,t)`)
  assert.deepEqual(document.result.errors, [])
  const before = document.snapshot(), dependencies = document.result.dependencyGraph
  const movement = document.beginPointMove(3)
  movement.move({ x: -1, y: 0.5 })
  assert.equal(document.result.dependencyGraph, dependencies)
  assert.equal(document.result.variables.get('k').value, 2)
  movement.move({ x: 2, y: 0 })
  assert.deepEqual(document.result.errors.map(error => error.row), [5, 6])
  movement.move({ x: 1, y: 3 })
  assert.deepEqual(document.result.errors, [])
  movement.cancel()
  assert.deepEqual(document.snapshot(), before)
})

test('invalid arguments, no matches and insufficient movable trials fail only dependent rows', () => {
  for (const expression of ['IdentifyCenter()', 'IdentifyCenter(A)', 'IdentifyCenter(A,B,C)',
    'IdentifyCenter(1,t)', 'IdentifyCenter(A,[A,B,C])', 'IdentifyCenter(A,Region(A,B,C,(2,4)))',
    'IdentifyCenter(A,A,B,3)', 'IdentifyCenter((100,100),t)',
    'IdentifyCenter(Centroid((0,0),(4,0),(1,3)),(0,0),(4,0),(1,3))']) {
    const result = runProgram(`${source}\nk=${expression}\nj=k\nother=42`)
    assert.deepEqual(result.errors.map(error => error.row), [5, 6], expression)
    assert.ok(result.errors.every(error => error.kind === 'value'), expression)
    assert.equal(result.variables.get('other').value, 42)
  }
  assert.equal(runProgram('IdentifyCenter=2').errors[0].kind, 'syntax')
})

test('fully pinned free inputs produce an insufficient-trials error without moving the document', () => {
  const result = runProgram('A=Point()\nB=(4+0,0)\nC=(1+0,3)\nRestrict(A,A.x==0 && A.y==0)\nt=Polygon(A,B,C)\nk=IdentifyCenter(Centroid(t),t)')
  assert.deepEqual(result.errors.map(error => error.row), [6])
  assert.match(result.errors[0].message, /distinct valid trials/)
  assert.deepEqual(result.variables.get('A').point, { x: 0, y: 0 })
})

test('identification uses triangle-relative tolerances across tiny, large and offset frames', () => {
  for (const [scale, offset] of [[1e-100, 0], [1e100, 0], [1, 1e10]]) {
    identified(`A=(${offset},${offset})\nB=(${offset + 4 * scale},${offset})\nC=(${offset + scale},${offset + 3 * scale})\nk=IdentifyCenter(Centroid(A,B,C),A,B,C)`, 2)
  }
})
