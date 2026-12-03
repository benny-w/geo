/* Center dispatch, conic degeneracies, and dynamic fixed outputs. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))

function near(point, x, y) {
  assert.ok(Math.hypot(point.x - x, point.y - y) < 1e-10, JSON.stringify(point))
}

test('Center accepts point pairs, segment construction frames, and central conics through aliases', () => {
  for (const [expression, x, y] of [
    ['Center((1,2),(5,8))', 3, 5],
    ['Center((3,-2),(3,-2))', 3, -2],
    ['Center(Segment((2,3),(6,-1)))', 4, 1],
    ['Center(Circle((2,-3),4))', 2, -3],
    ['Center(Circle((2,-3),0))', 2, -3],
    ['Center(Graph("(x-2)^2+2*(x-2)*(y+3)+3*(y+3)^2=1"))', 2, -3],
    ['Center(Graph("(x-2)*(y+3)=1"))', 2, -3],
    ['Center(Graph("(x-2)*(y+3)=0"))', 2, -3],
    ['Center(Graph("(x-2)^2+(y+3)^2=-1"))', 2, -3],
  ]) {
    const result = runProgram(`M=${expression}\nN=M`)
    assert.deepEqual(result.errors, [], expression)
    near(result.variables.get('M').point, x, y)
    assert.equal(result.variables.get('M'), result.variables.get('N'))
    assert.equal(result.editablePoints.size, 0)
  }
})

test('Center errors stay local for invalid arguments and nonunique conic centers', () => {
  for (const expression of ['Center()', 'Center((0,0))', 'Center(1)', 'Center((0,0),1)',
    'Center(Line((0,0),(1,0)))', 'Center(Ray((0,0),(1,0)))',
    'Center(Graph("x^2=y"))', 'Center(Graph("x^2=1"))']) {
    const result = runProgram(`M=${expression}\nN=M\nA=(1,2)`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2], expression)
    assert.equal(result.graphs.length, 1)
  }
  assert.equal(runProgram('Center=1').errors[0].kind, 'syntax')
})

test('polygon and region centers use the area centroid, including aliases and regular polygons', () => {
  for (const [expression, x, y] of [
    ['RegularPolygon((0,0),(4,0),4)', 2, 2],
    ['RegularPolygonByCenter((3,-2),(5,-2),7,-1)', 3, -2],
    ['Polygon((0,0),(4,0),(4,2),(0,4))', 16 / 9, 14 / 9],
    ['Region((0,4),(4,2),(4,0),(0,0))', 16 / 9, 14 / 9],
    ['Polygon((0,0),(4e150,0),(4e150,4e150),(0,4e150))', 2e150, 2e150],
    ['Region((0,0),(4e-150,0),(4e-150,4e-150),(0,4e-150))', 2e-150, 2e-150],
  ]) {
    const result = runProgram(`p=${expression}\nq=p\nM=Center(q)`)
    assert.deepEqual(result.errors, [], expression)
    const point = result.variables.get('M').point
    assert.ok(Math.abs(point.x - x) <= 1e-12 * Math.abs(x), expression)
    assert.ok(Math.abs(point.y - y) <= 1e-12 * Math.abs(y), expression)
    assert.equal(result.editablePoints.has(3), false)
  }
})

test('polygon centers follow vertices, recover from degeneracy, and roll back', () => {
  const doc = createDocument('A=(0,2)\np=Polygon((0,0),(4,0),A)\nM=Center(p)\nN=M\nB=(7,8)')
  assert.deepEqual(doc.result.errors, [])
  near(doc.result.variables.get('M').point, 4 / 3, 2 / 3)
  assert.equal(doc.beginPointMove(3), undefined)
  const move = doc.beginPointMove(1)
  move.move({ x: 2, y: 0 })
  assert.deepEqual(doc.result.errors.map(error => error.row), [3, 4])
  assert.ok(doc.result.variables.has('B'))
  move.move({ x: 3, y: 6 })
  assert.deepEqual(doc.result.errors, [])
  near(doc.result.variables.get('M').point, 7 / 3, 2)
  move.cancel()
  near(doc.result.variables.get('M').point, 4 / 3, 2 / 3)
})

test('segment centers and one-segment perpendicular bisectors update and roll back together', () => {
  const doc = createDocument('A=(0,0)\nB=(4,2)\ns=Segment(A,B)\nM=Center(s)\ng=PerpendicularBisector(s)')
  assert.deepEqual(doc.result.errors, [])
  near(doc.result.variables.get('M').point, 2, 1)
  const move = doc.beginPointMove(2)
  move.move({ x: 2, y: 4 })
  near(doc.result.variables.get('M').point, 1, 2)
  const line = doc.result.variables.get('g').equation.line
  assert.ok(Math.abs(line.a * 1 + line.b * 2 - line.c) < 1e-10)
  assert.equal(doc.beginPointMove(4), undefined)
  move.cancel()
  near(doc.result.variables.get('M').point, 2, 1)
})

test('fixed-length segment endpoint stays on its moving radius circle through drags and restore', () => {
  const doc = createDocument('A=(1,1)')
  doc.appendLengthSegment('A', 2)
  assert.equal(doc.source, 'A=(1,1)\nB = Point(Circle(A, 2))\na = Segment(A, B)')
  const initial = doc.snapshot()
  const endpoint = doc.beginPointMove(2)
  assert.equal(endpoint.constrained, true)
  endpoint.move({ x: 1, y: 10 })
  near(doc.result.variables.get('B').point, 1, 3)
  const origin = doc.beginPointMove(1)
  origin.move({ x: -2, y: 4 })
  near(doc.result.variables.get('B').point, -2, 6)
  origin.cancel()
  near(doc.result.variables.get('B').point, 1, 3)
  doc.restore(initial)
  near(doc.result.variables.get('B').point, 3, 1)
})
