/* Isogonal identities, polygon concurrency/existence, overloads, and drag recovery. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { isogonalConjugate } = await import(moduleUrl('src/geometry/isogonal.ts'))
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const triangle = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 3 }]
const square = [{ x: -1, y: -1 }, { x: 1, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 }]

function near(actual, expected, tolerance = 1e-11) {
  assert.ok(actual, 'expected a finite conjugate')
  assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) <= tolerance,
    `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}

function expression(point, vertices) {
  return `IsogonalConjugate(${[point, ...vertices].map(p => `(${p.x},${p.y})`).join(',')})`
}

test('triangle conjugates agree with barycentrics inside and outside and are involutive', () => {
  for (const weights of [[1, 1, 1], [2, 3, 5], [-1, 2, 3], [3, -2, 4]]) {
    const total = weights.reduce((sum, weight) => sum + weight, 0)
    const p = { x: 4 * weights[1] / total, y: 3 * weights[2] / total }
    const inverse = [25, 9, 16].map((side, i) => side / weights[i])
    const sum = inverse.reduce((sum, weight) => sum + weight, 0)
    const q = { x: 4 * inverse[1] / sum, y: 3 * inverse[2] / sum }
    near(isogonalConjugate(p, triangle), q)
    near(isogonalConjugate(q, triangle), p)
  }
  const result = runProgram('A=(0,0)\nB=(4,0)\nC=(0,3)\nG=Centroid(A,B,C)\nS=SymmedianPoint(A,B,C)\nI=Incenter(A,B,C)\nO=Circumcenter(A,B,C)\nH=Orthocenter(A,B,C)\nIsogonalConjugate(G,A,B,C)\nIsogonalConjugate(I,A,B,C)\nIsogonalConjugate(O,A,B,C)')
  assert.deepEqual(result.errors, [])
  for (const [row, name] of [[9, 'S'], [10, 'I'], [11, 'H']]) {
    near(result.lineValues.get(row).point, result.variables.get(name).point)
  }
})

test('triangle side points map to opposite vertices; vertices and circumcircle points are undefined', () => {
  for (const p of [{ x: 1, y: 0 }, { x: 7, y: 0 }]) near(isogonalConjugate(p, triangle), triangle[2])
  for (const p of [...triangle, { x: 4, y: 3 }, { x: -0.5, y: 1.5 }]) {
    assert.equal(isogonalConjugate(p, triangle), undefined)
  }
})

test('quadrilaterals check all vertices and support exterior conjugates and opposite vertices', () => {
  near(isogonalConjugate({ x: 0, y: 0 }, square), { x: 0, y: 0 })
  near(isogonalConjugate({ x: 0.25, y: 0.25 }, square), { x: -0.25, y: -0.25 })
  near(isogonalConjugate(square[0], square), square[2])
  assert.equal(isogonalConjugate({ x: 0.2, y: 0.3 }, square), undefined)
  assert.equal(isogonalConjugate({ x: 0, y: -1 }, square), undefined)
  const quadrilateral = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 3, y: 2 }, { x: 0, y: 3 }]
  near(isogonalConjugate({ x: 9, y: 0 }, quadrilateral), { x: 0, y: 8 })
  near(isogonalConjugate({ x: 0, y: 8 }, quadrilateral), { x: 9, y: 0 })
})

test('near-concurrent conjugates tolerate tiny relative errors across similarities but reject larger mismatches', () => {
  for (const scale of [1e-100, 1, 1e100]) {
    const transform = p => ({ x: scale * (3 - p.y), y: scale * (2 + p.x) })
    const vertices = square.map(transform)
    const result = isogonalConjugate(transform({ x: 0.25, y: 0.25 + 1e-10 }), vertices)
    assert.ok(result)
    near({ x: result.y / scale - 2, y: 3 - result.x / scale }, { x: -0.25, y: -0.25 }, 1e-8)
    assert.equal(isogonalConjugate(transform({ x: 0.25, y: 0.25 + 1e-5 }), vertices), undefined)
  }
})

test('arbitrary polygons have conjugate ellipse foci; every additional vertex is required', () => {
  // Adjacent tangents of an ellipse make isogonal lines to its two foci.
  const p = { x: Math.sqrt(5), y: 0 }, q = { x: -Math.sqrt(5), y: 0 }
  for (const count of [5, 6, 9, 32]) {
    const vertices = Array.from({ length: count }, (_, i) => {
      const angle = (2 * i + 1) * Math.PI / count, divisor = Math.cos(Math.PI / count)
      return { x: 3 * Math.cos(angle) / divisor, y: 2 * Math.sin(angle) / divisor }
    })
    near(isogonalConjugate(p, vertices), q)
    near(isogonalConjugate(q, vertices), p)
    const result = runProgram(expression(p, vertices))
    assert.deepEqual(result.errors, [])
    near(result.lineValues.get(1).point, q)
    vertices[count - 1] = { x: vertices[count - 1].x + 0.1, y: vertices[count - 1].y }
    assert.equal(isogonalConjugate(p, vertices), undefined)
  }
})

test('cyclic order reversal and similarities preserve conjugates at tiny/huge scales and offsets', () => {
  const p = { x: 4 / 3, y: 1 }, q = { x: 0.72, y: 0.96 }
  for (const vertices of [triangle, [triangle[1], triangle[2], triangle[0]], [...triangle].reverse()]) {
    for (const scale of [1e-100, 1, 1e100]) {
      const transform = p => ({ x: -scale * p.y, y: scale * p.x })
      const result = isogonalConjugate(transform(p), vertices.map(transform))
      near({ x: result.x / scale, y: result.y / scale }, { x: -q.y, y: q.x })
    }
  }
  const translate = p => ({ x: p.x + 1e10, y: p.y - 1e10 })
  near(isogonalConjugate(translate(p), triangle.map(translate)), translate(q), 4e-6)
})

test('polygon, region, multiple-assignment, alias, list and nested inputs return fixed points', () => {
  const source = 'A=(-1,-1)\nB=(1,-1)\nC=(1,1)\nD=(-1,1)\nP=(0.25,0.25)\ns=Polygon(A,B,C,D)\na,b,c,d,r=s\ncopy=r\nitems=[P,copy,s]'
  for (const args of ['P,A,B,C,D', 'P,s', 'P,r', 'P,copy', 'items[0],items[1]', 'P,items[2]',
    'P,Polygon(A,B,C,D)', 'P,Region(A,B,C,D)']) {
    const document = createDocument(`${source}\nQ=IsogonalConjugate(${args})\nR=Q`)
    assert.deepEqual(document.result.errors, [], args)
    near(document.result.variables.get('Q').point, { x: -0.25, y: -0.25 })
    assert.equal(document.result.variables.get('Q'), document.result.variables.get('R'))
    assert.equal(document.result.graphs.filter(graph => graph.row === 10).length, 1)
    assert.deepEqual([...document.result.editablePoints.keys()], [1, 2, 3, 4, 5])
    assert.equal(document.beginPointMove(10), undefined)
    assert.equal(document.beginPointMove(11), undefined)
  }
})

test('invalid arguments and nonexistent or degenerate conjugates fail only their dependent rows', () => {
  const invalid = ['IsogonalConjugate()', 'IsogonalConjugate((0,0))',
    'IsogonalConjugate(1,Polygon((0,0),(4,0),(0,3)))',
    'IsogonalConjugate((1,1),(0,0),(4,0))',
    'IsogonalConjugate((1,1),(0,0),(4,0),1)',
    'IsogonalConjugate((1,1),[(0,0),(4,0),(0,3)])',
    'IsogonalConjugate((1,1),Region((0,0),(4,0),(4,0)))',
    'IsogonalConjugate((1,1),(0,0),(4,0),(2,0))',
    'IsogonalConjugate((1,1),(0,0),(0,0),(0,3))',
    expression({ x: 0.2, y: 0.3 }, square), expression({ x: 4, y: 3 }, triangle)]
  for (const call of invalid) {
    const result = runProgram(`Q=${call}\nR=Q\n42`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2], call)
    assert.ok(result.errors.every(error => error.kind === 'value'), call)
    assert.equal(result.lineValues.get(3).value, 42)
  }
  assert.equal(runProgram('IsogonalConjugate=1').errors[0].kind, 'syntax')
})

test('prepared evaluation follows point and vertex drags, recovers after nonexistence, and rolls back', () => {
  const document = createDocument('A=(-1,-1)\nB=(1,-1)\nC=(1,1)\nD=(-1,1)\nP=(0.25,0.25)\ns=Polygon(A,B,C,D)\nQ=IsogonalConjugate(P,s)\nR=Q\n42')
  const before = document.snapshot(), dependencies = document.result.dependencyGraph
  const movement = document.beginPointMove(5)
  movement.move({ x: 0.5, y: 0.5 })
  assert.equal(document.result.dependencyGraph, dependencies)
  near(document.result.variables.get('Q').point, { x: -0.5, y: -0.5 })
  movement.move({ x: 0.5, y: 0.25 })
  assert.deepEqual(document.result.errors.map(error => error.row), [7, 8])
  assert.equal(document.result.lineValues.get(9).value, 42)
  movement.move({ x: -0.5, y: 0.5 })
  assert.deepEqual(document.result.errors, [])
  near(document.result.variables.get('Q').point, { x: 0.5, y: -0.5 })
  movement.cancel()
  assert.deepEqual(document.snapshot(), before)
  const vertexMove = document.beginPointMove(3)
  vertexMove.move({ x: 2, y: 1 })
  assert.deepEqual(document.result.errors.map(error => error.row), [7, 8])
  vertexMove.cancel()
  assert.deepEqual(document.snapshot(), before)
})

const restrictedSource = `A = (-3.397,1.911)
B = (-5.022,-3.173)
C = (3.665,-3.164)
c, a, b, t = Polygon(A, B, C)
Circle(A,B,C)
P=(-1.573,-0.6373)
Q=(-3.693,-0.9227)
Restrict(Q,IsContained(Q,Polygon(A,P,C,B)))
Restrict(P,IsContained(P,Polygon(A,Q,B,C)))

Restrict(Q, Angle(A,Q,P)+Angle(B,Q,C)==180)
Restrict(P,Angle(A,P,Q)+Angle(B,P,C)==180)
Restrict(P,IsDistinct(P,Q))
d = Segment(A, Q)
e = Segment(Q, P)
f = Segment(A, P)
g = Segment(P, C)
h = Segment(Q, B)
i = Segment(Q, C)
j = Segment(B, P)

Angle(A,Q,B)
Angle(C,Q,P)
Angle(B,P,Q)
Angle(A,P,C)

Q'=IsogonalConjugate(Q,A,B,C,P)
P'=IsogonalConjugate(P,A,Q,B,C)`

function checkRestrictedConjugates(document) {
  assert.deepEqual(document.result.errors, [])
  const point = name => document.result.variables.get(name).point
  for (const [name, input, names] of [["Q'", 'Q', ['A', 'B', 'C', 'P']], ["P'", 'P', ['A', 'Q', 'B', 'C']]]) {
    const conjugate = point(name), p = point(input), vertices = names.map(point)
    const scale = Math.max(...vertices.map(v => Math.hypot(v.x - vertices[0].x, v.y - vertices[0].y)))
    // Independently reflect each input direction across the sum of the adjacent
    // unit side vectors, then check distance to every reflected line.
    for (let i = 0; i < vertices.length; i++) {
      const v = vertices[i], before = vertices[(i + vertices.length - 1) % vertices.length], after = vertices[(i + 1) % vertices.length]
      const a = Math.hypot(before.x - v.x, before.y - v.y), b = Math.hypot(after.x - v.x, after.y - v.y)
      const ux = (before.x - v.x) / a + (after.x - v.x) / b
      const uy = (before.y - v.y) / a + (after.y - v.y) / b
      const dx = p.x - v.x, dy = p.y - v.y
      const along = 2 * (ux * dx + uy * dy) / (ux * ux + uy * uy)
      const rx = along * ux - dx, ry = along * uy - dy
      const miss = Math.abs(rx * (conjugate.y - v.y) - ry * (conjugate.x - v.x)) / Math.hypot(rx, ry)
      assert.ok(miss <= 3e-8 * scale, `${name} misses vertex ${names[i]} by ${miss}`)
    }
  }
}

test('the reported angle-restricted conjugates remain visible throughout point and vertex drags and reload', () => {
  const document = createDocument(restrictedSource)
  checkRestrictedConjugates(document)
  const before = document.snapshot()
  for (const [row, name] of [[1, 'A'], [2, 'B'], [3, 'C'], [6, 'P'], [7, 'Q']]) {
    for (const step of document.prepareRestrictions()) void step
    const start = document.result.variables.get(name).point, drag = document.beginPointMove(row)
    for (let i = 0; i < 200; i++) {
      assert.ok(drag.move({ x: start.x + 0.2 * Math.sin(i / 20), y: start.y + 0.15 * Math.cos(i / 23) }))
      checkRestrictedConjugates(document)
    }
    const restored = createDocument()
    restored.restore(document.snapshot())
    checkRestrictedConjugates(restored)
    restored.updateSource(restored.source + '\nn=42')
    checkRestrictedConjugates(restored)
    drag.cancel()
    assert.deepEqual(document.snapshot(), before)
  }
})
