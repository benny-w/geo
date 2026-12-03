/* Tests reflection of points and all curve families, retained frames, and interactions. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { pointAt } = await import(moduleUrl('src/geometry/parameterization.ts'))
const { curvePaths } = await import(moduleUrl('src/geometry/curves.ts'))
const { closestPoint } = await import(moduleUrl('src/geometry/projection.ts'))
const { formatValue } = await import(moduleUrl('src/utils/format-value.ts'))
const bounds = { left: -20, right: 20, bottom: -20, top: 20 }

function run(source) {
  const result = runProgram(source)
  assert.deepEqual(result.errors, [], source)
  return result
}

function near(actual, expected, tolerance = 1e-9) {
  assert.ok(actual && expected)
  assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) <= tolerance,
    `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}

function onCurve(equation, point) {
  const q = equation.kind === 'line' ? equation.line : equation.conic
  const terms = equation.kind === 'line' ? [q.a * point.x, q.b * point.y, -q.c] :
    [q.a * point.x ** 2, q.b * point.x * point.y, q.c * point.y ** 2, q.d * point.x, q.e * point.y, q.f]
  assert.ok(Math.abs(terms.reduce((sum, term) => sum + term, 0)) <=
    1e-9 * Math.max(1, ...terms.map(Math.abs)), JSON.stringify({ equation, point }))
}

test('point reflection about a point is central symmetry and its output aliases are fixed', () => {
  const result = run('A=(3,5)\nO=(1,2)\nR=Reflect(A,O)\nS=R\nReflect(R,O)\nReflect(O,O)')
  assert.deepEqual(result.variables.get('R').point, { x: -1, y: -1 })
  assert.strictEqual(result.variables.get('R'), result.variables.get('S'))
  assert.deepEqual(result.lineValues.get(5).point, { x: 3, y: 5 })
  assert.deepEqual(result.lineValues.get(6).point, { x: 1, y: 2 })
  assert.deepEqual([...result.editablePoints.keys()], [1, 2])
  assert.deepEqual(run('Reflect((1e308,3),(1e308,2))').lineValues.get(1).point, { x: 1e308, y: 1 })
})

test('lines reflect about points and lines with the expected positions and directions', () => {
  for (const [source, mirror, expected] of [
    ['Line((0,0),(3,0))', '(1,2)', [{ x: 2, y: 4 }, { x: -1, y: 4 }]],
    ['Graph("y=0")', 'Graph("y=x+1")', [{ x: -1, y: 1 }, { x: -1, y: 3 }]],
    ['Line((0,0),(1,0))', 'Segment((-1,0),(0,1))', [{ x: -1, y: 1 }, { x: -1, y: 2 }]],
  ]) {
    const reflected = run(`Reflect(${source},${mirror})`).lineValues.get(1)
    assert.equal(reflected.equation.kind, 'line')
    assert.equal(reflected.equation.inequality, undefined)
    for (const p of expected) onCurve(reflected.equation, p)
  }
  const large = run('Reflect(Line((0,0),(1e308,0)),Graph("x=0"))').lineValues.get(1)
  assert.deepEqual(large.parameterization.direction, { x: -1e308, y: 0 })
})

test('reflected equations and frames agree for every curve family and double reflection recovers each point', () => {
  const mirrors = [
    ['(2,-1)', p => ({ x: 4 - p.x, y: -2 - p.y })],
    ['Graph("y=x+1")', p => ({ x: p.y - 1, y: p.x + 1 })],
    ['Graph("2x+y=3")', p => {
      const d = (2 * p.x + p.y - 3) / 5
      return { x: p.x - 4 * d, y: p.y - 2 * d }
    }],
  ]
  for (const source of [
    'Line((1,2),(4,6))', 'Graph("x=2")', 'Segment((1,2),(4,6))',
    'Circle((2,3),5)', 'Circle((2,3),0)', 'Circle((0,0),(2,0),(0,2))',
    'Circle((0,0),(2,0),(4,0))',
    'Graph("(x+y-2)^2/18+(x-y+4)^2/8=1")',
    'Graph("y=x^2")', 'Graph("(x+y)^2=x-y")',
    'Graph("x^2/4-y^2=1")', 'Graph("y^2/4-x^2=1")',
    'Graph("xy=0")', 'Graph("x^2=4")', 'Graph("(x-y)^2=0")',
    'Graph("(x-2)^2+(y+3)^2=0")',
  ]) for (const [mirror, expected] of mirrors) {
    const result = run(`s=${source}\nm=${mirror}\nr=Reflect(s,m)\nd=Reflect(r,m)`)
    const original = result.variables.get('s'), reflected = result.variables.get('r'), doubled = result.variables.get('d')
    assert.equal(reflected.parameterization.kind, original.parameterization.kind)
    const branches = ['parallel', 'crossing'].includes(original.parameterization.kind) ? [-1, 1] : [1]
    for (const branch of branches) for (const t of [-3, -0.5, 0, 0.75, 3]) {
      const p = pointAt(original.parameterization, { value: t, branch })
      const r = pointAt(reflected.parameterization, { value: t, branch })
      near(r, expected(p))
      onCurve(reflected.equation, r)
      near(pointAt(doubled.parameterization, { value: t, branch }), p)
    }
  }
})

test('reflected segments retain endpoints, length, finite intersections, and constrained dragging', () => {
  const source = 's=Segment((1,0),(3,0))\nr=Reflect(s,Graph("y=x+1"))'
  const result = run(`${source}\nIntersectList(r,Graph("y=3"))\nIntersectList(r,Graph("y=1"))`)
  const curve = result.variables.get('r')
  assert.equal(formatValue(curve), '2')
  const paths = curvePaths(curve.equation, bounds, 0.01)
  assert.equal(paths.length, 1)
  const endpoints = paths[0].points.sort((a, b) => a.y - b.y)
  near(endpoints[0], { x: -1, y: 2 })
  near(endpoints[1], { x: -1, y: 4 })
  near(result.lineValues.get(3).items[0].point, { x: -1, y: 3 })
  assert.deepEqual(result.lineValues.get(4).items, [])
  const document = createDocument(`${source}\nP=Point(r)`)
  for (const [target, expected] of [
    [{ x: 4, y: -8 }, { x: -1, y: 2 }], [{ x: 5, y: 10 }, { x: -1, y: 4 }],
    [{ x: 7, y: 3 }, { x: -1, y: 3 }],
  ]) {
    assert.ok(document.beginPointMove(3).move(target))
    near(document.result.variables.get('P').point, expected)
  }
})

test('reflected conics draw and project as their transformed equations, including empty and singleton curves', () => {
  const circle = run('Reflect(Circle((2,3),2),Graph("y=x+1"))').lineValues.get(1)
  near(closestPoint(circle.equation, { x: 7, y: 3 }), { x: 4, y: 3 })
  assert.equal(curvePaths(circle.equation, bounds, 0.01)[0].kind, 'ellipse')
  const tiltedCircle = run('Reflect(Circle((2,3),5),Graph("2x+y=3"))').lineValues.get(1)
  assert.equal(formatValue(tiltedCircle), '(x+1.2)^2+(y-1.4)^2 = 25')
  const singleton = run('Reflect(Circle((2,3),0),(2,-1))').lineValues.get(1)
  near(closestPoint(singleton.equation, { x: 9, y: 9 }), { x: 2, y: -5 })
  assert.equal(curvePaths(singleton.equation, bounds, 0.01)[0].kind, 'point')
  for (const expression of ['Graph("x^2+y^2=-1")', 'Graph("x^2=-1")']) {
    const result = runProgram(`r=Reflect(${expression},Graph("2x+y=3"))\nP=Point(r)\n7`)
    assert.deepEqual(result.errors.map(error => error.row), [2])
    assert.deepEqual(result.variables.get('r').parameterization, { kind: 'empty' })
    assert.deepEqual(curvePaths(result.variables.get('r').equation, bounds, 0.01), [])
    assert.equal(result.lineValues.get(3).value, 7)
  }
})

test('reflection accepts aliases and extracted list elements and only displays returned geometry', () => {
  const result = run('objects=[Circle((0,0),2),(1,2),Graph("x=0")]\nr=Reflect(objects[0],objects[1])\ns=r\nReflect(Reflect((3,4),objects[2]),objects[1])')
  assert.strictEqual(result.variables.get('r'), result.variables.get('s'))
  assert.deepEqual(result.graphs.map(graph => graph.row), [2, 3, 4])
  assert.deepEqual(result.dependencyGraph.references.get(2), new Set(['objects']))
  assert.deepEqual([...result.editablePoints], [])
})

test('points on reflected curves follow moving mirrors with their parameters, cancellation, and snapshots', () => {
  for (const [source, mirror, target] of [
    ['Line((1,2),(4,6))', 'O', { x: -4, y: -6 }],
    ['Segment((1,2),(4,6))', 'O', { x: -2.5, y: -4 }],
    ['Circle((2,3),2)', 'Line(O,(3,1))', { x: 4, y: 2 }],
    ['Graph("y=x^2")', 'O', { x: -2, y: -4 }],
    ['Graph("x^2/4-y^2=1")', 'Line(O,(3,1))', { x: 2, y: 3 }],
  ]) {
    const document = createDocument(`O=(0,0)\ns=${source}\nr=Reflect(s,${mirror})\nP=Point(r)\nQ=P`)
    assert.deepEqual(document.result.errors, [])
    assert.ok(document.beginPointMove(4).move(target))
    const saved = document.snapshot(), before = document.result.variables.get('P').point
    const parameters = saved.named.get('P').parameters
    const dependencies = document.result.dependencyGraph
    const movement = document.beginPointMove(1)
    assert.ok(movement.move({ x: 1, y: 2 }))
    assert.deepEqual(document.result.errors, [])
    const reflected = document.result.variables.get('r')
    near(document.result.variables.get('P').point, pointAt(reflected.parameterization, parameters[0]))
    near(document.result.variables.get('Q').point, document.result.variables.get('P').point)
    if (mirror === 'O') near(document.result.variables.get('P').point, { x: before.x + 2, y: before.y + 4 })
    assert.equal(document.snapshot().named.get('P').parameters, parameters)
    assert.equal(document.result.dependencyGraph, dependencies)
    movement.cancel()
    near(document.result.variables.get('P').point, before)
    document.restore(saved)
    near(document.result.variables.get('P').point, before)
  }
})

test('reflected segment parameters survive source changes, degenerate inputs, and restoration', () => {
  const document = createDocument('A=(0,0)\nB=(2,0)\nO=(1,1)\ns=Segment(A,B)\nr=Reflect(s,O)\nP=Point(r)\n7')
  assert.ok(document.beginPointMove(6).move({ x: 1.5, y: 2 }))
  const saved = document.snapshot()
  const parameters = saved.named.get('P').parameters
  assert.ok(document.beginPointMove(2).move({ x: 0, y: 4 }))
  near(document.result.variables.get('P').point, { x: 2, y: 1 })
  assert.ok(document.beginPointMove(2).move({ x: 0, y: 0 }))
  assert.deepEqual(document.result.errors.map(error => error.row), [4, 5, 6])
  assert.equal(document.result.lineValues.get(7).value, 7)
  assert.ok(document.beginPointMove(2).move({ x: 0, y: 4 }))
  assert.deepEqual(document.result.errors, [])
  near(document.result.variables.get('P').point, { x: 2, y: 1 })
  assert.equal(document.snapshot().named.get('P').parameters, parameters)
  document.restore(saved)
  near(document.result.variables.get('P').point, { x: 1.5, y: 2 })
})

test('reflected polygons, regions, and angles update from their inputs and stay fixed', () => {
  const document = createDocument('A=(0,1)\nB=(2,1)\nC=(0,3)\np=Polygon(A,B,C)\ng=Graph("y=0")\nr=Reflect(p,g)\ns=Reflect(Region(A,B,C),g)\na=Angle(B,A,C)\nb=Reflect(a,g)\nc=Reflect(a,(0,0))')
  assert.deepEqual(document.result.errors, [])
  const value = name => document.result.variables.get(name)
  assert.deepEqual(value('r').region.points, [{ x: 0, y: -1 },{ x: 2, y: -1 },{ x: 0, y: -3 }])
  assert.deepEqual(value('s').points, value('r').region.points)
  assert.equal(value('b').sweep, -value('a').sweep)
  assert.equal(value('c').sweep, value('a').sweep)
  assert.deepEqual(value('b').vertex, { x: 0, y: -1 })
  for (const row of [6,7,9,10]) assert.equal(document.beginPointMove(row), undefined)
  const move = document.beginPointMove(1)
  move.move({ x: 1, y: 2 })
  assert.deepEqual(value('r').region.points[0], { x: 1, y: -2 })
  assert.deepEqual(value('b').vertex, { x: 1, y: -2 })
  move.cancel()
  assert.deepEqual(value('r').region.points[0], { x: 0, y: -1 })
})
