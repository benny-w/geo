/* Tests directed half-lines across evaluation, shared paths, intersections, and stored inputs. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram, parseProgram, evaluateProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { curvePaths } = await import(moduleUrl('src/geometry/curves.ts'))
const { closestPoint } = await import(moduleUrl('src/geometry/projection.ts'))
const { withinRange } = await import(moduleUrl('src/geometry/lines.ts'))
const { pointAt } = await import(moduleUrl('src/geometry/parameterization.ts'))
const { formatValue } = await import(moduleUrl('src/utils/format-value.ts'))
const { hitTestEquations } = await import(moduleUrl('src/canvas/rendering/hit-test.ts'))
const { pointPlacement } = await import(moduleUrl('src/canvas/point-placement.ts'))
const { toScreen } = await import(moduleUrl('src/canvas/view.ts'))
const bounds = { left: -10, right: 10, bottom: -10, top: 10 }
const near = (actual, expected) => assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) < 1e-9,
  `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
function value(source) {
  const result = runProgram(source)
  assert.deepEqual(result.errors, [], source)
  return result.lineValues.get(1)
}

test('Ray accepts distinct points, keeps aliases and dependencies, and formats its directed bound', () => {
  const result = runProgram('A=(1,2)\nB=(3,4)\nr=Ray(A,B)\ns=r\nitems=[r]\nitems[0]')
  assert.deepEqual(result.errors, [])
  assert.equal(result.variables.get('r'), result.variables.get('s'))
  assert.equal(result.variables.get('r'), result.lineValues.get(6))
  assert.deepEqual(result.dependencyGraph.references.get(3), new Set(['A', 'B']))
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 3, 4, 6])
  assert.equal(formatValue(result.variables.get('r')), 'x-y = -1, x>=1')
  assert.equal(formatValue(value('Ray((2,3),(2,-3))')), 'x = 2, y<=3')
  assert.equal(runProgram('Ray=1').errors[0].kind, 'syntax')
  for (const call of ['Ray()', 'Ray((0,0))', 'Ray((0,0),(1,1),(2,2))', 'Ray(1,(1,1))', 'Ray((0,0),Graph("x=1"))', 'Ray((1,1),(1,1))']) {
    const result = runProgram(`r=${call}\ns=r\n7`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2])
    assert.equal(result.errors[0].message, call === 'Ray((1,1),(1,1))' ?
      'Ray() requires two distinct points.' : 'Ray() expects two point arguments.')
    assert.equal(result.lineValues.get(3).value, 7)
  }
})

test('rays draw, project, and parameterize only forwards in every direction and at tiny scales', () => {
  for (const [dx, dy] of [[1,0], [-1,0], [0,1], [0,-1], [1,2], [-1,2], [1,-2], [-1,-2], [1e-100,1e-100]]) {
    const ray = value(`Ray((0,0),(${dx},${dy}))`)
    const paths = curvePaths(ray.equation, bounds, .01)
    assert.equal(paths.length, 1)
    const points = paths[0].points
    assert.ok(points.some(p => p.x === 0 && p.y === 0))
    const tip = points.find(p => p.x !== 0 || p.y !== 0)
    assert.ok(tip.x * dx + tip.y * dy > 0)
    assert.ok(Math.max(Math.abs(tip.x), Math.abs(tip.y)) === 10)
    near(closestPoint(ray.equation, { x: -dx, y: -dy }), { x: 0, y: 0 })
    near(closestPoint(ray.equation, { x: 3 * dx, y: 3 * dy }), { x: 3 * dx, y: 3 * dy })
    near(pointAt(ray.parameterization, { value: -2 }), { x: 0, y: 0 })
    near(pointAt(ray.parameterization, { value: 3 }), { x: 3 * dx, y: 3 * dy })
    assert.equal(withinRange({ x: -dx, y: -dy }, ray.equation.inequality), false)
  }
  assert.deepEqual(curvePaths(value('Ray((20,0),(30,0))').equation, bounds, .01), [])
  const entering = curvePaths(value('Ray((20,0),(19,0))').equation, bounds, .01)[0].points
  assert.deepEqual(entering.map(p => p.x).sort((a,b) => a-b), [-10, 10])
})

test('picking and snapping exclude backward extensions and include the origin and forward extension', () => {
  const ray = value('Ray((0,0),(1,0))').equation
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  let start, end
  const ctx = {
    save() {}, restore() {}, setTransform() {}, setLineDash() {}, beginPath() {},
    moveTo(x, y) { start = { x, y } }, lineTo(x, y) { end = { x, y } },
    isPointInStroke(x, y) { return y === start.y && x >= Math.min(start.x, end.x) && x <= Math.max(start.x, end.x) },
  }
  for (const [x, expected] of [[-1, []], [0, [0]], [3, [0]]]) {
    assert.deepEqual(hitTestEquations(ctx, view, [ray], toScreen({ x, y: 0 }, view)), expected)
  }
  const document = createDocument('r=Ray((0,0),(1,0))\ng=Graph("x=-1")')
  const snap = point => pointPlacement(toScreen(point, view), view, document.placementCurves)
  assert.equal(snap({ x: -1, y: .01 }).constraint.kind, 'curve')
  near(snap({ x: -.04, y: .03 }).point, { x: 0, y: 0 })
  assert.equal(snap({ x: -.2, y: 0 }).constraint, undefined)
  const forward = snap({ x: 3, y: .03 })
  assert.equal(forward.constraint.curve.reference, 'r')
  document.appendPoint(forward.point, forward.constraint)
  near(document.getPoint('A'), { x: 3, y: 0 })
})

test('intersections respect ray direction, endpoint contacts, finite segments, and collinear overlap', () => {
  const r = (a,b) => `Ray((${a}),(${b}))`
  for (const [a,b,expected] of [
    [r('0,0','1,0'), 'Graph("x=-1")', []],
    [r('0,0','1,0'), 'Graph("x=0")', [[0,0]]],
    [r('0,0','1,0'), 'Graph("x=3")', [[3,0]]],
    [r('0,0','1,1'), 'Circle((0,0),2)', [[Math.SQRT2,Math.SQRT2]]],
    [r('0,0','-1,0'), 'Circle((0,0),1)', [[-1,0]]],
    [r('0,0','1,0'), 'Graph("(x+2)*(x-3)=0")', [[3,0]]],
    [r('0,0','1e-100,0'), 'Graph("x=-1e-100")', []],
    [r('0,0','1,0'), r('-1,0','-2,0'), []],
    [r('0,0','1,0'), r('0,0','-1,0'), [[0,0]]],
    [r('0,0','0,1'), r('0,0','0,-1'), [[0,0]]],
    [r('1,1','2,2'), r('1,1','0,0'), [[1,1]]],
    [r('0,0','1,0'), r('2,-1','2,-2'), []],
    [r('0,0','1,0'), r('2,-1','2,0'), [[2,0]]],
    [r('0,0','1,0'), 'Segment((-1,0),(0,0))', [[0,0]]],
    [r('0,0','1,0'), 'Segment((-2,0),(-1,0))', []],
  ]) for (const [first,second] of [[a,b],[b,a]]) {
    const items = value(`IntersectList(${first},${second})`).items
    assert.equal(items.length, expected.length, `${first}; ${second}`)
    items.forEach((item,i) => near(item.point, { x: expected[i][0], y: expected[i][1] }))
  }
  for (const [a,b] of [
    [r('0,0','1,0'), r('1,0','2,0')],
    [r('0,0','1,0'), r('1,0','0,0')],
    [r('0,0','0,-1'), 'Graph("xy=0")'],
    [r('0,0','1,0'), 'Segment((-1,0),(1,0))'],
  ]) for (const [first,second] of [[a,b],[b,a]]) {
    assert.equal(runProgram(`IntersectList(${first},${second})`).errors[0].message, 'Curves intersect at infinitely many points.')
  }
})

test('rays retain proven incidence and recover prepared evaluation after coincident endpoints', () => {
  const result = runProgram('A=(-1,0)\nB=(1,0)\nr=Ray(A,B)\ns=r\nc=Circle((0,0),B)\nL=IntersectList(s,c)\nP=Intersect(s,c)')
  assert.deepEqual(result.errors, [])
  assert.equal(result.variables.get('L').items[0], result.variables.get('B'))
  near(result.variables.get('P').point, { x: -1, y: 0 })
  const prepared = parseProgram('A=Point()\nB=(2,0)\nr=Ray(A,B)\ns=r\nIntersectList(s,Graph("x=1"))')
  for (const [x,count] of [[0,1],[3,1],[2,null],[1.5,0],[-1,1]]) {
    const result = evaluateProgram(prepared, new Map([[1, { x, y: 0 }]]))
    if (count === null) assert.deepEqual(result.errors.map(e => e.row), [3,4,5])
    else { assert.deepEqual(result.errors, []); assert.equal(result.lineValues.get(5).items.length, count) }
  }
})

test('ray constraints clamp, preserve forward ratios, and restore snapshots and cancelled group moves', () => {
  const document = createDocument('A=(0,0)\nB=(2,0)\nr=Ray(A,B)\ns=r\nP=Point(s)\nQ=P')
  document.beginPointMove(6).move({ x: 6, y: 8 })
  near(document.getPoint('P'), { x: 6, y: 0 })
  const saved = document.snapshot()
  const movement = document.beginTranslation([3,4,5])
  movement.move({ x: 1, y: 2 })
  near(document.getPoint('P'), { x: 7, y: 2 })
  movement.cancel()
  assert.deepEqual(document.snapshot(), saved)
  document.beginPointMove(2).move({ x: 0, y: -4 })
  near(document.getPoint('P'), { x: 0, y: -12 })
  document.beginPointMove(5).move({ x: 2, y: 9 })
  near(document.getPoint('P'), { x: 0, y: 0 })
  document.restore(saved)
  near(document.getPoint('P'), { x: 6, y: 0 })
})

test('reflections preserve ray direction, bounds, affine parameters, and fixed outputs', () => {
  const result = runProgram('r=Ray((1,0),(3,0))\ns=Reflect(r,Graph("y=x"))\nt=Reflect(r,(0,0))\nP=Polar(Ray((1,0),(1,2)),Circle((0,0),1))\nT=TangentList((-2,0),r)')
  assert.deepEqual(result.errors, [])
  for (const [name,origin,forward] of [['s',{ x: 0, y: 1 },{ x: 0, y: 5 }], ['t',{ x: -1, y: 0 },{ x: -5, y: 0 }]]) {
    const ray = result.variables.get(name)
    near(pointAt(ray.parameterization, { value: 2 }), forward)
    near(closestPoint(ray.equation, { x: 4, y: -4 }), origin)
    assert.equal(formatValue(ray).includes('Infinity'), false)
    const document = createDocument(`r=Ray((1,0),(3,0))\ns=${name === 's' ? 'Reflect(r,Graph("y=x"))' : 'Reflect(r,(0,0))'}\nP=Point(s)`)
    document.beginPointMove(3).move(forward)
    near(document.getPoint('P'), forward)
    assert.equal(document.translationTargets.has(2), false)
  }
  near(result.variables.get('P').point, { x: 1, y: 0 })
  assert.equal(result.variables.get('T').items.length, 1)
})
