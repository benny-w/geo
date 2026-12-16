/* Tests segment curve values, shared paths, finite intersections, and reevaluation. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram, parseProgram, evaluateProgram } = await import(moduleUrl('src/language/program.ts'))
const { curvePaths } = await import(moduleUrl('src/geometry/curves.ts'))
const { formatValue } = await import(moduleUrl('src/utils/format-value.ts'))
const { hitTestEquations } = await import(moduleUrl('src/canvas/rendering/hit-test.ts'))
const bounds = { left: -10, right: 10, bottom: -10, top: 10 }

function equation(source) {
  const result = runProgram(source)
  assert.deepEqual(result.errors, [], source)
  return result.lineValues.get(1).equation
}

test('segments are bounded curve values with aliases, inline points, and dependencies', () => {
  const result = runProgram('X=(1,2)\nY=(3,4)\na=Segment(X,Y)\nb=a\nSegment((0,0),(0,2))')
  assert.deepEqual(result.errors, [])
  assert.equal(result.variables.get('a').kind, 'curve')
  assert.strictEqual(result.variables.get('a'), result.variables.get('b'))
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 3, 4, 5])
  assert.deepEqual(result.dependencyGraph.references.get(3), new Set(['X', 'Y']))
  assert.equal(formatValue(result.variables.get('a')), '2.83')
  assert.equal(formatValue(result.lineValues.get(5)), '2')
})

test('segment aliases supply their current lengths in numeric operations and keep bounded geometry', () => {
  const lines = parseProgram(`A=(0,0)
B=Point()
s=Segment(A,B)
t=s
d=2t-1
v=(sqrt(t),-t)
c=Circle(A,t)
r=Radius(c)
h=Graph("x=t")
u=Point(t)
outside=IntersectList(t,Graph("x=4"))
Ray(A,B)+1`)
  for (const [point, length, intersectionCount] of [[{ x: 3, y: 4 }, 5, 0], [{ x: 6, y: 0 }, 6, 1]]) {
    const result = evaluateProgram(lines, new Map([[2, point]]))
    assert.deepEqual(result.errors.map(error => error.row), [12])
    assert.equal(result.variables.get('t').kind, 'curve')
    assert.equal(result.variables.get('d').value, 2 * length - 1)
    assert.deepEqual(result.variables.get('v').point, { x: Math.sqrt(length), y: -length })
    assert.equal(result.variables.get('r').value, length)
    const { a, c } = result.variables.get('h').equation.line
    assert.equal(c / a, length)
    assert.equal(result.pointCurves.get(10).parameterization.segment, true)
    assert.equal(result.variables.get('outside').items.length, intersectionCount)
  }
})

test('shared drawing and picking paths stop at segment endpoints and clip to the viewport', () => {
  for (const [first, second] of [
    [[1, 2], [3, 4]], [[2, -4], [2, 3]], [[-4, 2], [3, 2]], [[0, 0], [1e-100, 1e-100]],
  ]) for (const [a, b] of [[first, second], [second, first]]) {
    const paths = curvePaths(equation(`Segment((${a}),( ${b}))`), bounds, .01)
    assert.equal(paths.length, 1)
    const actual = paths[0].points.map(p => [p.x, p.y]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
    assert.deepEqual(actual, [first, second].sort((a, b) => a[0] - b[0] || a[1] - b[1]))
  }
  const segment = equation('Segment((-20,0),(2,0))')
  assert.deepEqual(curvePaths(segment, bounds, .01)[0].points, [{ x: -10, y: 0 }, { x: 2, y: 0 }])
  assert.deepEqual(curvePaths(equation('Segment((20,0),(30,0))'), bounds, .01), [])
  const view = { center: { x: 0, y: 0 }, scale: 10, width: 200, height: 200 }
  let start, end
  const ctx = {
    save() {}, restore() {}, setTransform() {}, setLineDash() {}, beginPath() {},
    moveTo(x, y) { start = { x, y } }, lineTo(x, y) { end = { x, y } },
    isPointInStroke(x, y) {
      return y === start.y && x >= Math.min(start.x, end.x) && x <= Math.max(start.x, end.x)
    },
  }
  assert.deepEqual(hitTestEquations(ctx, view, [segment], { x: 110, y: 100 }), [0])
  assert.deepEqual(hitTestEquations(ctx, view, [segment], { x: 150, y: 100 }), [])
})

test('intersections respect both segments, endpoints, conics, and collinear overlap', () => {
  const s = (a, b) => `Segment((${a}),(${b}))`
  for (const [a, b, expected] of [
    [s('0,0', '2,0'), 'Graph("x=1")', [[1, 0]]],
    [s('0,0', '2,0'), 'Graph("x=3")', []],
    [s('0,0', '2,0'), 'Graph("x=2")', [[2, 0]]],
    [s('0,0', '2,0'), s('1,-1', '1,1'), [[1, 0]]],
    [s('0,0', '2,0'), s('1,1', '1,2'), []],
    [s('0,0', '2,0'), s('3,0', '4,0'), []],
    [s('0,0', '2,0'), s('4,0', '2,0'), [[2, 0]]],
    [s('0,0', '0,2'), s('0,2', '0,4'), [[0, 2]]],
    [s('0,0', '2,2'), s('4,4', '2,2'), [[2, 2]]],
    [s('0,0', '2,0'), 'Circle((0,0),1)', [[1, 0]]],
    [s('-1,1', '1,1'), 'Circle((0,0),1)', [[0, 1]]],
    [s('0,0', '2,0'), 'Circle((0,0),0)', [[0, 0]]],
    [s('0,0', '2,0'), 'Graph("(x-3)*(x-1)=0")', [[1, 0]]],
    [s('0,0', '1e-100,0'), 'Graph("x=2e-100")', []],
  ]) for (const [first, second] of [[a, b], [b, a]]) {
    const result = runProgram(`IntersectList(${first},${second})`)
    assert.deepEqual(result.errors, [], `${first}; ${second}`)
    const actual = result.lineValues.get(1).items.map(item => [item.point.x, item.point.y])
    assert.equal(actual.length, expected.length, `${first}; ${second}`)
    actual.forEach((point, i) => assert.ok(Math.hypot(point[0] - expected[i][0], point[1] - expected[i][1]) < 1e-9))
    assert.equal(result.editablePoints.size, 0)
  }
  for (const [a, b] of [
    [s('0,0', '2,0'), s('1,0', '3,0')],
    [s('0,0', '2,0'), s('2,0', '0,0')],
    [s('0,0', '2,0'), 'Graph("y=0")'],
    [s('0,0', '2,0'), 'Graph("xy=0")'],
  ]) {
    const result = runProgram(`IntersectList(${a},${b})`)
    assert.equal(result.errors[0].message, 'Curves intersect at infinitely many points.')
  }
})

test('segment validation is row-local and prepared calls recover as points move', () => {
  for (const [call, message] of [
    ['Segment()', 'Segment() expects two point arguments.'],
    ['Segment((0,0))', 'Segment() expects two point arguments.'],
    ['Segment((0,0),(1,1),(2,2))', 'Segment() expects two point arguments.'],
    ['Segment(1,(1,1))', 'Segment() expects two point arguments.'],
    ['Segment((0,0),Graph("x=1"))', 'Segment() expects two point arguments.'],
    ['Segment((1,1),(1,1))', 'Segment() requires two distinct points.'],
  ]) {
    const result = runProgram(`a=${call}\nb=a\n7`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2])
    assert.equal(result.errors[0].message, message)
    assert.equal(result.lineValues.get(3).value, 7)
  }
  assert.equal(runProgram('Segment=1').errors[0].kind, 'syntax')
  const prepared = parseProgram('A=Point()\nB=(2,0)\na=Segment(A,B)\nb=a\nIntersectList(b,Graph("x=1"))')
  for (const [point, count] of [[{ x: 0, y: 0 }, 1], [{ x: 3, y: 0 }, 0], [{ x: 2, y: 0 }, null], [{ x: -1, y: 0 }, 1]]) {
    const result = evaluateProgram(prepared, new Map([[1, point]]))
    if (count === null) assert.deepEqual(result.errors.map(error => error.row), [3, 4, 5])
    else {
      assert.deepEqual(result.errors, [])
      assert.equal(result.lineValues.get(5).items.length, count)
      assert.strictEqual(result.variables.get('a'), result.variables.get('b'))
    }
  }
})


test('segment annotations show lengths with standard rounding and full precision tooltips', () => {
  for (const [source, length, tag] of [
    ['Segment((1,2),(4,6))', 5, '5'],
    ['Segment((4,6),(1,2))', 5, '5'],
    ['Segment((2,3),(-2,3))', 4, '4'],
    ['Segment((2,3),(2,-3))', 6, '6'],
    ['Segment((0,0),(1,1))', Math.sqrt(2), '1.41'],
    ['Segment((0,0),(1e-100,0))', 1e-100, '1e-100'],
  ]) {
    const value = runProgram(source).lineValues.get(1)
    assert.equal(formatValue(value), tag, source)
    assert.equal(formatValue(value, String), String(length), source)
  }
  const prepared = parseProgram('A=Point()\nB=(3,4)\ns=Segment(A,B)\nt=s')
  for (const [point, length] of [[{ x: 0, y: 0 }, '5'], [{ x: 3, y: 0 }, '4']]) {
    const result = evaluateProgram(prepared, new Map([[1, point]]))
    assert.deepEqual(result.errors, [])
    assert.equal(formatValue(result.variables.get('s')), length)
    assert.equal(formatValue(result.variables.get('t')), length)
  }
  assert.equal(formatValue(runProgram('Line((0,0),(1,1))').lineValues.get(1)), 'x-y = 0')
})
