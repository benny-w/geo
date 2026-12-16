/* Point-pair distances and fallback lines preserve ordinary names, arithmetic, dependencies and renames. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { numberValue } = await import(moduleUrl('src/language/values.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))

test('point-name shorthand displays distances and works in equations', () => {
  const result = runProgram(`A'=(0,0)\nB=(3,4)\nd=A'B\ne=A' B\nf=2A'B+1\nGraph("x=A'B")\nGraph("y=A' B")`)
  assert.deepEqual(result.errors, [])
  for (const name of ['d', 'e']) {
    assert.equal(result.variables.get(name).kind, 'number')
    assert.equal(result.variables.get(name).value, 5)
  }
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 6, 7])
  assert.equal(result.variables.get('f').value, 11)
  assert.equal(result.graphs.at(-1).equation.line.c, 1)
  for (const row of [3, 4, 5, 6, 7]) {
    assert.ok(result.dependencyGraph.dependencies.get(row).has(1))
    assert.ok(result.dependencyGraph.dependencies.get(row).has(2))
  }
})

test('defined names and valid multiplication win; failed names, ambiguous pairs and explicit products keep errors', () => {
  const result = runProgram('A=(0,0)\nB=(3,4)\nAB=7\nAB\na=2\nb=3\na b\n2 B\nA*B')
  assert.deepEqual(result.errors.map(e => e.row), [9])
  assert.equal(result.lineValues.get(4).value, 7)
  assert.equal(result.lineValues.get(7).value, 6)
  assert.deepEqual(result.lineValues.get(8).point, { x: 6, y: 8 })
  assert.deepEqual(runProgram('A=(0,0)\nB=(3,4)\nAB=1/0\nAB').errors.map(e => e.row), [3, 4])
  const ambiguous = runProgram('A=(0,0)\nBC=(1,1)\nAB=(2,3)\nC=(3,4)\nABC\n42')
  assert.match(ambiguous.errors[0].message, /Ambiguous point pair/)
  assert.equal(ambiguous.lineValues.get(6).value, 42)
  assert.match(runProgram('A=3\nB=4\nAB').errors[0].message, /Undefined variable/)
})

test('shorthand updates through aliases, point drags, and Restrict dependency slices', () => {
  const doc = createDocument('A=(0,0)\nB=Point()\nC=B\nd=AC\nRestrict(B,AB==5)')
  assert.deepEqual(doc.result.errors, [])
  assert.ok(Math.abs(numberValue(doc.result.variables.get('d')).value - 5) < 1e-7)
  doc.beginPointMove(1).move({ x: 3, y: 2 })
  assert.deepEqual(doc.result.errors, [])
  assert.ok(Math.abs(numberValue(doc.result.variables.get('d')).value - 5) < 1e-7)
  doc.beginPointMove(3).move({ x: 8, y: 2 })
  assert.deepEqual(doc.getPoint('B'), doc.getPoint('C'))
  assert.ok(Math.abs(numberValue(doc.result.variables.get('d')).value - 5) < 1e-7)
})

test('definition renaming preserves shorthand meaning without capturing existing concatenated variables', () => {
  const doc = createDocument("A'=(0,0)\nB=(3,4)\nPB=8\nd=A'B\ne=A' B\nGraph(\"x=A'B\")")
  const source = doc.source.replace("A'=", 'P=')
  doc.updateSource(source, { start: 0, end: 2 }, true)
  assert.match(doc.source, /d=\(P B\)/)
  assert.match(doc.source, /e=P B/)
  assert.deepEqual(doc.result.errors, [])
  assert.equal(numberValue(doc.result.variables.get('d')).value, 5)
  assert.equal(doc.result.variables.get('PB').value, 8)
})

test('shorthand supplies construction frames and incidence, while numeric arguments use the distance', () => {
  const result = runProgram(`A=(0,0)
B=(3,4)
C=(3,0)
d=AB
g=Trace(d)
p=Foot(C,AB)
h=PerpendicularLine(C,A B)
q=Point(d)
c=Circle(A,AB)
n=sqrt(AB)+AB/2
v=(AB,-AB)
IsOn(A,d)
IsOn(B,d)
Distance(C,AB)
Distance(AB,Line(C,AB))
`)
  assert.deepEqual(result.errors, [])
  const g = result.variables.get('g').object
  assert.deepEqual(g.parameterization, { kind: 'line', origin: { x: 0, y: 0 }, direction: { x: 3, y: 4 }, segment: false })
  for (const name of ['A', 'B']) assert.ok(result.isPointOnCurve(result.variables.get(name), g.equation))
  const foot = result.variables.get('p').point
  assert.ok(Math.hypot(foot.x - 1.08, foot.y - 1.44) < 1e-12)
  assert.deepEqual(result.variables.get('q').point, { x: 0, y: 0 })
  assert.equal(result.variables.get('n').value, Math.sqrt(5) + 2.5)
  assert.deepEqual(result.variables.get('v').point, { x: 5, y: -5 })
  for (const row of [14, 15]) assert.ok(Math.abs(result.lineValues.get(row).value - 2.4) < 1e-12)
})

test('coincident shorthand gives zero and explicit lines remain geometric', () => {
  const result = runProgram('A=(1,2)\nB=(1,2)\nz=AB\nw=A B\nn=2AB+1\ng=Line(A,(2,2))\ng+1\n42')
  assert.deepEqual(result.errors.map(error => error.row), [7])
  assert.equal(result.variables.get('z').value, 0)
  assert.equal(result.variables.get('w').value, 0)
  assert.equal(result.variables.get('n').value, 1)
  assert.equal(result.lineValues.get(8).value, 42)
})

test('shorthand line fallbacks translate their finite defining point once and update dependent distances', () => {
  const doc = createDocument('A=(0,0)\nI=CP(1,0,0)\ng=AI\nh=A I\na=g\nB=(3,4)\nd=AB')
  assert.deepEqual(doc.result.errors, [])
  const drag = doc.beginTranslation([3, 4, 5])
  assert.ok(drag)
  drag.move({ x: 2, y: 1 })
  assert.deepEqual(doc.getPoint('A'), { x: 2, y: 1 })
  assert.deepEqual(doc.getPoint('B'), { x: 3, y: 4 })
  assert.equal(doc.result.variables.get('d').value, Math.sqrt(10))
  drag.cancel()
  assert.deepEqual(doc.getPoint('A'), { x: 0, y: 0 })
})

test('numeric-only slots accept point-name distances, including indices, sliders, rotation, and triangle centers', () => {
  const result = runProgram(`A=(0,0)
B=(1,0)
C=(0,1)
k=[10,20][AB]
p=Intersect(AB,Circle(A,2),AB)
s=Slider(0,AB)
r=Rotate(C,AB,A)
i=TriangleCenter(A,B,C,AB)
`)
  assert.deepEqual(result.errors, [])
  assert.equal(result.variables.get('k').value, 20)
  assert.equal(result.sliders[0].max, 1)
  const rotated = result.variables.get('r').point
  assert.ok(Math.abs(rotated.x + Math.sin(Math.PI / 180)) < 1e-12)
  assert.ok(Math.abs(rotated.y - Math.cos(Math.PI / 180)) < 1e-12)
  const center = result.variables.get('i').point
  assert.ok(Math.hypot(center.x - (1 - Math.SQRT1_2), center.y - (1 - Math.SQRT1_2)) < 1e-12)
  assert.equal(Math.abs(result.variables.get('p').point.x), 2)
})

test('a finite distance remains usable when the line coefficients overflow', () => {
  const result = runProgram('A=(1.7e308,1.7e308)\nB=(1.6e308,1.79e308)\nd=AB')
  assert.deepEqual(result.errors, [])
  assert.equal(result.variables.get('d').kind, 'number')
  assert.ok(Number.isFinite(result.variables.get('d').value))
})

test('point pairs use a line when their distance is undefined', () => {
  const result = runProgram(`A=CP(0,0)
B=CP(1,0)
I=CP(1,0,0)
d=AB
g=AI
h=AI+1
`)
  assert.deepEqual(result.errors.map(error => error.row), [6])
  assert.equal(result.variables.get('d').kind, 'number')
  assert.equal(result.variables.get('d').value, 1)
  assert.equal(result.variables.get('g').kind, 'curve')
  assert.ok(result.isPointOnCurve(result.variables.get('I'), result.variables.get('g').equation))
})
