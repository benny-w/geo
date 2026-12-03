/* Angle overloads, parameter orientation, row recovery, and dynamic dependencies. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { angleDegrees, anglePaths, anglePoint } = await import(moduleUrl('src/geometry/angles.ts'))
const { pathIntersectsBounds } = await import(moduleUrl('src/geometry/path-bounds.ts'))
const { formatValue } = await import(moduleUrl('src/utils/format-value.ts'))

function value(source) {
  const result = runProgram(source)
  assert.deepEqual(result.errors, [], source)
  return result.lineValues.get(1)
}

const magnitude = angle => Math.abs(angle.sweep) * 180 / Math.PI

test('Angle values use the smaller angle from 0 to 180 degrees in arithmetic, coordinates, and rotation', () => {
  const result = runProgram('a=Angle((1,0),(0,0),(0,-1))\nb=Angle((0,-1),(0,0),(1,0))\nc=DirectedAngle((1,0),(0,0),(0,-1))\nn=a+20\nnegative=-a\nhalf=a/2\np=(a,b)\nr=Rotate((1,0),a,(0,0))\ns=Rotate((1,0),c,(0,0))\nt=Rotate((1,0),[a][0],(0,0))\nreflected=Reflect(a,Line((0,0),(1,0)))')
  assert.deepEqual(result.errors, [])
  for (const [name, degrees] of [['a', 90], ['b', 90], ['c', 90], ['reflected', 90]]) {
    near(angleDegrees(result.variables.get(name)), degrees)
    assert.equal(formatValue(result.variables.get(name)), `${degrees}°`)
  }
  for (const [name, expected] of [['n', 110], ['negative', -90], ['half', 45]]) {
    assert.equal(result.variables.get(name).kind, 'number')
    near(result.variables.get(name).value, expected)
  }
  assert.deepEqual(result.variables.get('p').point, { x: 90, y: 90 })
  assert.deepEqual(result.variables.get('r').point, { x: 0, y: 1 })
  assert.deepEqual(result.variables.get('s').point, { x: 0, y: 1 })
  assert.deepEqual(result.variables.get('t').point, { x: 0, y: 1 })
  near(angleDegrees(value('Angle(Line((1,0),(0,0)),Line((0,0),(0,-1)))')), 90)
  near(angleDegrees(value('Angle((1,0),(0,0),(2,0))')), 0)
  near(angleDegrees(value('Angle((1,0),(0,0),(-1,0))')), 180)
})

function near(actual, expected, tolerance = 1e-12) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`)
}

test('arc rectangle selection follows both sweeps across the angle wrap without selecting the rest of the circle', () => {
  const box = (point, size) => ({ left: point.x - size, right: point.x + size, bottom: point.y - size, top: point.y + size })
  for (const start of [0, 3 * Math.PI / 4, -3 * Math.PI / 4, Math.PI]) {
    for (const sweep of [Math.PI / 3, -Math.PI / 3, Math.PI, -Math.PI]) for (const radius of [1e-100, 1, 1e100]) {
      const angle = { kind: 'angle', vertex: { x: 0, y: 0 }, start, sweep }
      const [path] = anglePaths(angle, radius)
      for (const fraction of [0, 0.5, 1]) {
        assert.equal(pathIntersectsBounds(path, box(anglePoint(angle, radius, fraction), radius * 1e-4)), true)
      }
      const opposite = { ...angle, start: start + Math.PI }
      assert.equal(pathIntersectsBounds(path, box(anglePoint(opposite, radius), radius * 1e-4)), false)
      assert.equal(pathIntersectsBounds(path, box(anglePoint(angle, radius / 2), radius * 1e-4)), false)
    }
  }
  const [quarter] = anglePaths({ kind: 'angle', vertex: { x: 0, y: 0 }, start: 0, sweep: Math.PI / 2 }, 1)
  assert.equal(quarter.kind, 'polyline')
  assert.equal(pathIntersectsBounds(quarter, { left: 0.7, right: 0.8, bottom: 0.7, top: 0.8 }), true)
  assert.equal(pathIntersectsBounds(quarter, { left: 0.9, right: 1.1, bottom: -0.1, top: 0.1 }), false)
  assert.equal(pathIntersectsBounds(quarter, { left: -2, right: -1, bottom: -1, top: 1 }), false)
})

for (const [a, b, c, degrees] of [
  [[1, 0], [0, 0], [0, 1], 90],
  [[1, 0], [0, 0], [1, 1], 45],
  [[1, 0], [0, 0], [-1, 1], 135],
  [[1, 0], [0, 0], [0, -1], 90],
  [[1, 0], [0, 0], [-1, -1], 135],
  [[0, 0], [1, 0], [2, 0], 180],
  [[2, 0], [1, 0], [0, 0], 180],
  [[0, 0], [1, 0], [0, 0], 0],
  [[0, 0], [0, 1], [0, 2], 180],
  [[1e-200, 0], [0, 0], [1e-200, 1e-200], 45],
  [[1e200, 0], [0, 0], [-1e200, -1e200], 135],
  [[2, 4], [5, 8], [-3, 14], 90],
]) {
  test(`Angle uses the middle point and matches directed lines at ${degrees} degrees: ${a};${b};${c}`, () => {
    const pointAngle = value(`Angle((${a}),(${b}),(${c}))`)
    assert.equal(pointAngle.kind, 'angle')
    assert.deepEqual(pointAngle.vertex, { x: b[0], y: b[1] })
    near(magnitude(pointAngle), degrees)
    near(angleDegrees(pointAngle), degrees)
    assert.ok(magnitude(pointAngle) >= 0 && magnitude(pointAngle) <= 180)
    for (const first of ['Line', 'Segment', 'Ray']) for (const second of ['Line', 'Segment', 'Ray']) {
      const lineAngle = value(`Angle(${first}((${a}),(${b})),${second}((${b}),(${c})))`)
      near(magnitude(lineAngle), degrees)
      near(angleDegrees(lineAngle), degrees)
      near(lineAngle.vertex.x, b[0], Math.max(1, Math.abs(b[0])) * 1e-12)
      near(lineAngle.vertex.y, b[1], Math.max(1, Math.abs(b[1])) * 1e-12)
      // Compare the actual arc, including its choice of side at 180 degrees.
      for (const fraction of [0, 0.5, 1]) {
        const p = anglePoint(pointAngle, 0.4, fraction), q = anglePoint(lineAngle, 0.4, fraction)
        near(p.x, q.x, Math.max(1, Math.abs(p.x)) * 1e-12)
        near(p.y, q.y, Math.max(1, Math.abs(p.y)) * 1e-12)
      }
    }
  })
}

test('reversing either line supplements the angle; reversing both preserves its magnitude', () => {
  for (const [first, second, expected] of [
    ['Line((1,0),(0,0))', 'Line((0,0),(1,1))', 45],
    ['Line((0,0),(1,0))', 'Line((0,0),(1,1))', 135],
    ['Line((1,0),(0,0))', 'Line((1,1),(0,0))', 135],
    ['Line((0,0),(1,0))', 'Line((1,1),(0,0))', 45],
  ]) near(magnitude(value(`Angle(${first},${second})`)), expected)
})

test('angles use supporting intersections outside segment bounds and preserve constructed directions', () => {
  const angle = value('Angle(Segment((0,0),(1,0)),Segment((2,1),(2,2)))')
  assert.deepEqual(angle.vertex, { x: 2, y: 0 })
  near(magnitude(angle), 90)
  near(magnitude(value('Angle(ParallelLine((0,0),Line((1,0),(0,0))),Line((0,0),(1,1)))')), 45)
  near(magnitude(value('Angle(PerpendicularLine((0,0),Line((0,0),(1,0))),Line((0,0),(1,1)))')), 135)
  near(magnitude(value('Angle(Graph("y=0"),Graph("x=2"))')), 90)
})

test('angle aliases and list extractions display only top-level results and format in degrees', () => {
  const result = runProgram('A=(1,0)\nB=(0,0)\nC=(1,1)\ng=Line(A,B)\ns=[Segment(B,C)]\nt=Angle(g,s[0])\nu=t\nitems=[t]\nitems[0]')
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.graphs.map(({ row, equation }) => [row, equation.kind]),
    [[1, 'point'], [2, 'point'], [3, 'point'], [4, 'line'], [6, 'angle'], [7, 'angle'], [9, 'angle']])
  assert.strictEqual(result.variables.get('t'), result.variables.get('u'))
  assert.equal(formatValue(result.variables.get('t')), '45°')
  assert.equal(formatValue(value('Angle((1,0),(0,0),(1,2))')), '63.43°')
})

test('invalid angle arguments and undefined vertices stay local to their rows', () => {
  for (const source of [
    'Angle()', 'Angle((0,0))', 'Angle((0,0),(1,0))', 'Angle(1,2,3)',
    'Angle((0,0),(0,0),(1,0))', 'Angle((1,0),(0,0),(0,0))',
    'Angle(Circle((0,0),1),Line((0,0),(1,0)))',
    'Angle(Line((0,0),(1,0)),Line((0,1),(1,1)))',
  ]) {
    const result = runProgram(`bad=${source}\ndependent=bad\nAngle((1,0),(0,0),(0,1))`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2], source)
    assert.deepEqual(result.graphs.map(graph => graph.row), [3], source)
  }
})

test('prepared point drags update both angle forms, recover from collapsed arms, and roll back', () => {
  const document = createDocument('A=(1,0)\nB=(0,0)\nC=(0,1)\np=Angle(A,B,C)\nq=Angle(Line(A,B),Segment(B,C))')
  const before = document.snapshot()
  const move = document.beginPointMove(3)
  assert.ok(move.move({ x: 1, y: 1 }))
  for (const name of ['p', 'q']) near(magnitude(document.result.variables.get(name)), 45)
  assert.ok(move.move({ x: 0, y: 0 }))
  assert.deepEqual(document.result.errors.map(error => error.row), [4, 5])
  assert.ok(move.move({ x: -1, y: 1 }))
  assert.deepEqual(document.result.errors, [])
  for (const name of ['p', 'q']) near(magnitude(document.result.variables.get(name)), 135)
  move.cancel()
  assert.equal(document.source, before.source)
  for (const name of ['p', 'q']) near(magnitude(document.result.variables.get(name)), 90)
  const next = document.beginPointMove(3)
  next.move({ x: 1, y: 0 })
  document.restore(before)
  for (const name of ['p', 'q']) near(magnitude(document.result.variables.get(name)), 90)
})
