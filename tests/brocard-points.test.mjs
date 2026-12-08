/* Brocard angles, ordered triangle overloads, validation, and live document updates. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { brocardPoint } = await import(moduleUrl('src/geometry/triangle-centers.ts'))

const vertices = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 3 }]
const source = 'A=(0,0)\nB=(4,0)\nC=(0,3)\nt=Triangle(A,B,C)'

function near(actual, expected, tolerance = 1e-12) {
  assert.ok(actual)
  assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) <= tolerance,
    `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}

test('BrocardPoint accepts three points, triangles, polygons, regions, aliases, and extracted values', () => {
  const definitions = `${source}\np=Polygon(A,B,C)\nr=Region(A,B,C)\ncopy=t\nitems=[t]\na,b,c,fill=Triangle(A,B,C)`
  for (const args of ['A,B,C', 't', 'p', 'r', 'copy', 'items[0]', 'fill', 'Triangle(A,B,C)']) {
    const result = runProgram(`${definitions}\nP=BrocardPoint(${args})\nP1=brocardpoint(${args},1)\nP2=BROCARDPOINT(${args},2)\nM=BrocardMidpoint(t)`)
    assert.deepEqual(result.errors, [], args)
    const p = result.variables.get('P').point, q = result.variables.get('P2').point
    near(p, { x: 900 / 769, y: 432 / 769 })
    near(q, { x: 576 / 769, y: 1200 / 769 })
    near(result.variables.get('P1').point, p)
    near(result.variables.get('M').point, { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 })
    assert.equal(result.editablePoints.has(11), false)
  }
})

test('both Brocard points satisfy their defining equal angles and follow vertex order', () => {
  function angle(vertex, first, second) {
    const ux = first.x - vertex.x, uy = first.y - vertex.y
    const vx = second.x - vertex.x, vy = second.y - vertex.y
    return Math.atan2(Math.abs(ux * vy - uy * vx), ux * vx + uy * vy)
  }
  for (const triangle of [vertices,
    [{ x: -2, y: 1 }, { x: 4, y: 2 }, { x: -3, y: 0 }],
    [...vertices].reverse(),
  ]) {
    const [a, b, c] = triangle
    for (const index of [1, 2]) {
      const p = brocardPoint(triangle, index)
      const angles = index === 1 ? [angle(a, p, b), angle(b, p, c), angle(c, p, a)] :
        [angle(a, p, c), angle(c, p, b), angle(b, p, a)]
      assert.ok(angles[0] > 0)
      angles.forEach(value => assert.ok(Math.abs(value - angles[0]) < 1e-12))
      near(brocardPoint([b, c, a], index), p)
      near(brocardPoint([a, c, b], index === 1 ? 2 : 1), p)
    }
  }
})

test('Brocard points coincide for equilateral triangles and remain stable under scale and translation', () => {
  const equilateral = [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: Math.sqrt(3) }]
  for (const index of [1, 2]) {
    near(brocardPoint(equilateral, index), { x: 1, y: Math.sqrt(3) / 3 })
    const expected = brocardPoint(vertices, index)
    for (const scale of [1e-150, 1e150]) {
      const p = brocardPoint(vertices.map(p => ({ x: p.x * scale, y: p.y * scale })), index)
      near({ x: p.x / scale, y: p.y / scale }, expected)
    }
    const p = brocardPoint(vertices.map(p => ({ x: p.x + 1e12, y: p.y - 1e12 })), index)
    near(p, { x: expected.x + 1e12, y: expected.y - 1e12 }, 2e-4)
  }
})

test('invalid Brocard inputs and degeneracy fail locally while independent rows evaluate', () => {
  for (const expression of [
    'BrocardPoint()', 'BrocardPoint(A,B)', 'BrocardPoint(A,B,1)', 'BrocardPoint(1)',
    'BrocardPoint([A,B,C])', 'BrocardPoint(Polygon(A,B,(4,3),C))',
    'BrocardPoint(Region(A,B,(4,3),C))', 'BrocardPoint(t,A)', 'BrocardPoint(t,1,2)',
    'BrocardPoint(A,B,C,1,2)', 'BrocardPoint(A,A,C)', 'BrocardPoint(A,B,(2,0))',
    'BrocardPoint(Region(A,A,C),2)',
    ...[0, -1, 3, 1.5, 1e100].flatMap(i => [`BrocardPoint(t,${i})`, `BrocardPoint(A,B,C,${i})`]),
  ]) {
    const result = runProgram(`${source}\nP=${expression}\nQ=P\nindependent=42`)
    assert.deepEqual(result.errors.map(error => error.row), [5, 6], expression)
    assert.ok(result.errors.every(error => error.kind === 'value'), expression)
    assert.equal(result.variables.get('independent').value, 42)
  }
})

test('vertex drags update fixed Brocard points, recover from degeneracy, and roll back exactly', () => {
  const document = createDocument(`${source}\nP=BrocardPoint(t)\nQ=BrocardPoint(A,B,C,2)\ncopy=P`)
  const before = document.snapshot(), dependencies = document.result.dependencyGraph
  for (const row of [5, 6, 7]) assert.equal(document.beginPointMove(row), undefined)
  const move = document.beginPointMove(3)
  move.move({ x: 1, y: 4 })
  assert.deepEqual(document.result.errors, [])
  assert.equal(document.result.dependencyGraph, dependencies)
  for (const [name, index] of [['P', 1], ['Q', 2]]) {
    near(document.getPoint(name), brocardPoint([vertices[0], vertices[1], { x: 1, y: 4 }], index))
  }
  assert.equal(document.result.variables.get('P'), document.result.variables.get('copy'))
  move.move({ x: 2, y: 0 })
  assert.deepEqual(document.result.errors.map(error => error.row), [5, 6, 7])
  move.move({ x: -1, y: 2 })
  assert.deepEqual(document.result.errors, [])
  move.cancel()
  assert.deepEqual(document.snapshot(), before)
})
