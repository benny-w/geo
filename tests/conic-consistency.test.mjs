/* Checks agreement between conic rendering, placement, projection, and intersections
 * after translating small curves away from the origin. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { conicPaths } = await import(moduleUrl('src/geometry/conics.ts'))
const { closestPoint } = await import(moduleUrl('src/geometry/projection.ts'))
const { intersectionPoints } = await import(moduleUrl('src/geometry/intersections.ts'))
const bounds = { left: -2000, right: 2000, bottom: -2000, top: 2000 }

test('small translated circles remain draggable curves and have two line intersections', () => {
  const document = createDocument('w=Circle((1000,0),0.0001)\nP=Point(w)')
  const equation = document.result.variables.get('w').equation
  assert.equal(conicPaths(equation.conic, bounds, 1e-6)[0].kind, 'ellipse')
  document.beginPointMove(2).move({ x: 1000, y: 0.0001 })
  assert.deepEqual(document.result.errors, [])
  const point = document.result.variables.get('P').point
  assert.ok(Math.abs(point.x - 1000) < 1e-10)
  assert.ok(Math.abs(point.y - 0.0001) < 1e-10)
  const intersections = intersectionPoints(equation, { kind: 'line', line: { a: 0, b: 1, c: 0 } })
  assert.equal(intersections.length, 2)
  assert.ok(intersections[0].x > 1000 && intersections[1].x < 1000)
})

test('small translated empty conics stay empty in every geometry operation', () => {
  for (const source of ['(x-1)^2+(y-1)^2=-1e-14', '(x-1)^2=-1e-14']) {
    const result = runProgram(`w=Graph("${source}")\nP=Point(w)`)
    const curve = result.variables.get('w')
    assert.deepEqual(conicPaths(curve.equation.conic, bounds, 0.001), [])
    assert.equal(curve.parameterization.kind, 'empty')
    assert.equal(closestPoint(curve.equation, { x: 1, y: 1 }), undefined)
    assert.deepEqual(intersectionPoints(curve.equation, { kind: 'line', line: { a: 0, b: 1, c: 1 } }), [])
    assert.deepEqual(result.errors.map(error => error.row), [2])
  }
})

test('a small positive translated conic is not confused with its singleton limit', () => {
  const result = runProgram('w=Graph("(x-1)^2+(y-1)^2=1e-14")\nP=Point(w)')
  assert.deepEqual(result.errors, [])
  const curve = result.variables.get('w')
  const path = conicPaths(curve.equation.conic, bounds, 1e-10)[0]
  assert.equal(path.kind, 'ellipse')
  assert.ok(curve.parameterization.l > 0)
  assert.equal(curve.parameterization.l, path.rx)
  assert.equal(intersectionPoints(curve.equation, { kind: 'line', line: { a: 0, b: 1, c: 1 } }).length, 2)
})

test('translated singleton points and line pairs retain their genuine degeneracies', () => {
  for (const [source, kind, paths, target, expected, hits] of [
    ['(x-1)^2+(y-1)^2=0', 'conic', 1, { x: 2, y: 3 }, { x: 1, y: 1 }, 0],
    ['(x-2)*(y+3)=0', 'crossing', 2, { x: 3, y: -1 }, { x: 2, y: -1 }, 1],
    ['(x-2)^2=1', 'parallel', 2, { x: 2.8, y: -1 }, { x: 3, y: -1 }, 2],
    ['(x-y-2)^2=0', 'parallel', 1, { x: 3, y: -1 }, { x: 2, y: 0 }, 1],
  ]) {
    const curve = runProgram(`Graph("${source}")`).lineValues.get(1)
    assert.equal(curve.parameterization.kind, kind)
    assert.equal(conicPaths(curve.equation.conic, bounds, 0.001).length, paths)
    const actual = closestPoint(curve.equation, target)
    assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) < 1e-9)
    assert.equal(intersectionPoints(curve.equation, { kind: 'line', line: { a: 0, b: 1, c: 0 } }).length, hits)
  }
})
