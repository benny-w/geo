/* Polygon area and simple convexity queries, overloads, and prepared updates. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { formatValue } = await import(moduleUrl('src/utils/format-value.ts'))
const { isConvexRegion } = await import(moduleUrl('src/geometry/regions.ts'))

const region = vertices => ({ kind: 'region', points: vertices.map(([x, y]) => ({ x, y })) })
const pointArguments = vertices => vertices.map(([x, y]) => `(${x},${y})`).join(',')

test('Area accepts regions, polygons, ordered points, and point lists as numeric values', () => {
  for (const [vertices, area] of [
    [[[0, 0], [4, 0], [0, 3]], 6],
    [[[0, 0], [4, 0], [4, 4], [2, 1], [0, 4]], 10],
    [[[0, 0], [1, 1], [2, 2]], 0],
    // Preserve the signed-shoelace convention already used for polygon tags.
    [[[-2, -1], [2, 1], [-2, 1], [2, -1]], 0],
    [[[0, 0], [4, 4], [0, 4], [2, 0]], 4],
  ]) {
    for (const points of [vertices, [...vertices].reverse(), vertices.map(([x, y]) => [x + 1e12, y - 1e12])]) {
      const args = pointArguments(points)
      for (const input of [args, `[${args}]`, `Region(${args})`, `Polygon(${args})`]) {
        const expression = `Area(${input})`
        const result = runProgram(`a=${expression}\nb=2*a+1`)
        assert.deepEqual(result.errors, [], expression)
        assert.equal(result.variables.get('a').value, area, expression)
        assert.equal(result.variables.get('b').value, 2 * area + 1, expression)
        assert.deepEqual(result.graphs, [], expression)
      }
    }
  }
  const tiny = runProgram('Area((0,0),(1e-50,0),(0,1e-50))')
  assert.equal(tiny.lineValues.get(1).value, 5e-101)
  const huge = runProgram('a=Area((0,0),(1e200,0),(0,1e200))\nb=a\nindependent=42')
  assert.deepEqual(huge.errors.map(error => error.row), [1, 2])
  assert.equal(huge.variables.get('independent').value, 42)
})

test('convexity requires a simple positive-area polygon in either winding', () => {
  const star = Array.from({ length: 5 }, (_, i) => [Math.cos(i * 4 * Math.PI / 5), Math.sin(i * 4 * Math.PI / 5)])
  for (const [vertices, convex] of [
    [[[0, 0], [4, 0], [0, 3]], true],
    [[[0, 0], [4, 0], [4, 3], [0, 3]], true],
    [[[0, 0], [2, 0], [4, 0], [4, 3], [0, 3]], true],
    [[[0, 0], [1, 0], [0, 1e-20]], true],
    [[[0, 0], [4, 0], [4, 4], [2, 1], [0, 4]], false],
    [[[-2, -1], [2, 1], [-2, 1], [2, -1]], false],
    [star, false], // All local turns agree, despite five edge crossings.
    [[[0, 0], [3, 0], [1, 0], [4, 0], [4, 3], [0, 3]], false],
    [[[0, 0], [4, 0], [4, 3], [2, 0], [0, 3]], false],
    [[[0, 0], [0, 0], [0, 3]], false],
    [[[0, 0], [4, 0], [0, 3], [0, 0]], false],
    [[[0, 0], [4, 0], [0, 3], [0, 0], [4, 0], [0, 3]], false],
    [[[0, 0], [1, 1], [2, 2]], false],
    [[[0, 0], [0, 0], [0, 0]], false],
  ]) {
    for (const points of [vertices, [...vertices].reverse()]) {
      for (const scale of [1, 1e-150, 1e150]) {
        const scaled = points.map(([x, y]) => [x * scale, y * scale])
        assert.equal(isConvexRegion(region(scaled)), convex, JSON.stringify(scaled))
      }
      const args = pointArguments(points)
      for (const input of [args, `[${args}]`, `Region(${args})`]) {
        const expression = `IsConvex(${input})`
        const result = runProgram(expression)
        assert.deepEqual(result.errors, [], expression)
        assert.equal(formatValue(result.lineValues.get(1)), String(convex), expression)
        assert.deepEqual(result.graphs, [], expression)
      }
    }
  }
  assert.equal(isConvexRegion(region([[1e12, -1e12], [1e12 + 4, -1e12], [1e12, -1e12 + 3]])), true)
})

test('polygon queries follow aliases, extracted regions, arbitrary point expressions, and condition conjunctions', () => {
  const result = runProgram(`A=(0,0)
B=(4,0)
C=(0,3)
p=Polygon(A,B,C)
q=p
r=p[3]
items=[q,r,[A,B,C]]
a=Area(items[0])
b=Area(items[1])
c=Area(items[2])
d=Area(Midpoint(A,B),B,C)
flag=IsConvex(q) && IsConvex(items[1]) && IsConvex(items[2]) && a==6`)
  assert.deepEqual(result.errors, [])
  for (const name of ['a', 'b', 'c']) assert.equal(result.variables.get(name).value, 6)
  assert.equal(result.variables.get('d').value, 3)
  assert.equal(formatValue(result.variables.get('flag')), 'true')
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6])
})

test('invalid polygon queries fail only their row and dependent definitions', () => {
  for (const name of ['Area', 'IsConvex']) {
    for (const args of ['', '(0,0)', '(0,0),(1,0)', '[]', '[(0,0),(1,0)]',
      '[(0,0),2,(0,1)]', '(0,0),2,(0,1)', 'Circle((0,0),1)',
      'Region((0,0),(1,0),(0,1)),(1,1)', '[[(0,0),(1,0),(0,1)]]']) {
      const result = runProgram(`bad=${name}(${args})\ndependent=bad\nindependent=42`)
      assert.deepEqual(result.errors.map(error => error.row), [1, 2], `${name}(${args})`)
      assert.equal(result.errors[0].message,
        `${name}() expects a polygon or region, at least three points, or a list of at least three points.`)
      assert.equal(result.variables.get('independent').value, 42)
    }
    assert.equal(runProgram(`${name}=1`).errors[0].kind, 'syntax')
  }
})

test('point drags reevaluate area and convexity through prepared programs, cancellation, and snapshots', () => {
  const source = 'A=Point()\np=Polygon(A,(4,0),(4,4),(0,4))\na=Area(p)\nflag=IsConvex(p)'
  const document = createDocument(source)
  assert.equal(document.result.variables.get('a').value, 16)
  assert.equal(formatValue(document.result.variables.get('flag')), 'true')
  const move = document.beginPointMove(1)
  move.move({ x: 3, y: 3 })
  assert.equal(document.source, source)
  assert.equal(document.result.variables.get('a').value, 4)
  assert.equal(formatValue(document.result.variables.get('flag')), 'false')
  const moved = document.snapshot()
  move.cancel()
  assert.equal(document.result.variables.get('a').value, 16)
  assert.equal(formatValue(document.result.variables.get('flag')), 'true')
  document.restore(moved)
  assert.equal(document.result.variables.get('a').value, 4)
  assert.equal(formatValue(document.result.variables.get('flag')), 'false')
})
