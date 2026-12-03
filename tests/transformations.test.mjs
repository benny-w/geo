/* Rigid transformations preserve equations, curve parameters, bounds, and fixed outputs. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { pointAt } = await import(moduleUrl('src/geometry/parameterization.ts'))
const { curvePaths } = await import(moduleUrl('src/geometry/curves.ts'))
const { closestPoint } = await import(moduleUrl('src/geometry/projection.ts'))
const { anglePoint, angleDegrees } = await import(moduleUrl('src/geometry/angles.ts'))
const { formatValue } = await import(moduleUrl('src/utils/format-value.ts'))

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

test('rotation uses counterclockwise degrees and the supplied center, including negative/full turns', () => {
  for (const [degrees, center, expected] of [
    [90, '(0,0)', [-3, 2]], [-90, '(0,0)', [3, -2]],
    [180, '(0,0)', [-2, -3]], [450, '(0,0)', [-3, 2]],
    [0, '(1,2)', [2, 3]], [360, '(1,2)', [2, 3]],
    [90, '(1,2)', [0, 3]], [-270, '(1,2)', [0, 3]],
  ]) {
    const value = run(`Rotate((2,3),${degrees},${center})`).lineValues.get(1)
    assert.deepEqual(value.point, { x: expected[0], y: expected[1] })
  }
  near(run('Rotate((1,0),45,(0,0))').lineValues.get(1).point, { x: Math.SQRT1_2, y: Math.SQRT1_2 })
  near(run('Rotate((1,0),1e308,(0,0))').lineValues.get(1).point,
    { x: Math.cos((1e308 % 360) * Math.PI / 180), y: Math.sin((1e308 % 360) * Math.PI / 180) })
  assert.deepEqual(run('Rotate((1e308,0),90,(0,0))').lineValues.get(1).point, { x: 0, y: 1e308 })
  assert.deepEqual(run('Rotate((1e308,0),360,(-1e308,0))').lineValues.get(1).point, { x: 1e308, y: 0 })
  near(run('Rotate((1,0),Angle((1,0),(0,0),(0,1)),(0,0))').lineValues.get(1).point, { x: 0, y: 1 })
})

test('translation accepts point differences and scaled vectors without changing source points', () => {
  const result = run('A=(2,3)\nB=(3,5)\nC=Translate(A,2(B-A))\nD=Translate(C,-2(B-A))')
  assert.deepEqual(result.variables.get('C').point, { x: 4, y: 7 })
  assert.deepEqual(result.variables.get('D').point, { x: 2, y: 3 })
  assert.deepEqual(result.variables.get('A').point, { x: 2, y: 3 })
  assert.deepEqual([...result.editablePoints], [[1, 1], [2, 2]])
  assert.equal(run('Translate((1e308,2),(0,0))').lineValues.get(1).point.x, 1e308)
})

test('transformed equations and retained frames agree for all curve families and inverse operations', () => {
  const theta = 33.3 * Math.PI / 180, cos = Math.cos(theta), sin = Math.sin(theta)
  const operations = [
    ['Rotate(s,33.3,(2,-1))', 'Rotate(r,-33.3,(2,-1))', p => ({
      x: 2 + cos * (p.x - 2) - sin * (p.y + 1), y: -1 + sin * (p.x - 2) + cos * (p.y + 1),
    })],
    ['Translate(s,(3,-4))', 'Translate(r,(-3,4))', p => ({ x: p.x + 3, y: p.y - 4 })],
  ]
  for (const source of [
    'Line((1,2),(4,6))', 'Graph("x=2")', 'Segment((1,2),(4,6))', 'Ray((1,2),(4,6))',
    'Circle((2,3),5)', 'Circle((2,3),0)', 'Circle((0,0),(2,0),(0,2))',
    'Circle((0,0),(2,0),(4,0))',
    'Graph("(x+y-2)^2/18+(x-y+4)^2/8=1")', 'Graph("y=x^2")', 'Graph("(x+y)^2=x-y")',
    'Graph("x^2/4-y^2=1")', 'Graph("y^2/4-x^2=1")',
    'Graph("xy=0")', 'Graph("x^2=4")', 'Graph("(x-y)^2=0")', 'Graph("(x-2)^2+(y+3)^2=0")',
  ]) for (const [operation, inverse, expected] of operations) {
    const result = run(`s=${source}\nr=${operation}\nd=${inverse}`)
    const original = result.variables.get('s'), transformed = result.variables.get('r'), restored = result.variables.get('d')
    assert.equal(transformed.parameterization.kind, original.parameterization.kind)
    const branches = ['parallel', 'crossing'].includes(original.parameterization.kind) ? [-1, 1] : [1]
    for (const branch of branches) for (const value of [-3, -0.5, 0, 0.75, 3]) {
      const p = pointAt(original.parameterization, { value, branch })
      const r = pointAt(transformed.parameterization, { value, branch })
      near(r, expected(p))
      onCurve(transformed.equation, r)
      near(pointAt(restored.parameterization, { value, branch }), p)
    }
  }
})

test('rotated segments and rays keep bounds, lengths, directions, and usable point constraints', () => {
  const result = run('s=Rotate(Segment((1,0),(3,0)),90,(1,1))\nr=Rotate(Ray((1,0),(3,0)),90,(1,1))\nIntersectList(s,Graph("y=2"))\nIntersectList(s,Graph("y=4"))\nIntersectList(r,Graph("y=0"))\nIntersectList(r,Graph("y=4"))')
  const segment = result.variables.get('s')
  assert.equal(formatValue(segment), '2')
  assert.deepEqual(segment.parameterization.direction, { x: 0, y: 2 })
  const paths = curvePaths(segment.equation, { left: -5, right: 5, top: 5, bottom: -5 }, 0.01)
  assert.deepEqual(paths[0].points, [{ x: 2, y: 1 }, { x: 2, y: 3 }])
  near(result.lineValues.get(3).items[0].point, { x: 2, y: 2 })
  assert.deepEqual(result.lineValues.get(4).items, [])
  assert.deepEqual(result.lineValues.get(5).items, [])
  near(result.lineValues.get(6).items[0].point, { x: 2, y: 4 })
  const document = createDocument('s=Rotate(Segment((1,0),(3,0)),90,(1,1))\nP=Point(s)')
  for (const [target, expected] of [[{ x: -1, y: -8 }, { x: 2, y: 1 }], [{ x: 7, y: 10 }, { x: 2, y: 3 }]]) {
    assert.ok(document.beginPointMove(2).move(target))
    near(document.result.variables.get('P').point, expected)
  }
  const lineAngle = run('Angle(Rotate(Line((1,0),(0,0)),33.3,(2,1)),Rotate(Line((0,0),(1,1)),33.3,(2,1)))').lineValues.get(1)
  assert.ok(Math.abs(angleDegrees(lineAngle) - 45) < 1e-12)
})

test('transformed circles remain exact circles and empty conics remain empty', () => {
  const result = run('c=Translate(Rotate(Circle((2,3),2),90,(1,1)),(3,-4))')
  const curve = result.variables.get('c')
  assert.equal(curve.equation.conic.a, curve.equation.conic.c)
  assert.equal(curve.equation.conic.b, 0)
  assert.equal(formatValue(curve), '(x-2)^2+(y+2)^2 = 4')
  near(closestPoint(curve.equation, { x: 8, y: -2 }), { x: 4, y: -2 })
  for (const source of ['Graph("x^2+y^2=-1")', 'Graph("x^2=-1")']) {
    const transformed = run(`Translate(Rotate(${source},33.3,(2,-1)),(3,-4))`).lineValues.get(1)
    assert.equal(transformed.parameterization.kind, 'empty')
    assert.deepEqual(curvePaths(transformed.equation, { left: -20, right: 20, top: 20, bottom: -20 }, 0.01), [])
  }
})

test('polygons, regions, angles, aliases, and extracted geometry retain their types and display only outputs', () => {
  const result = run('objects=[Polygon((0,0),(2,0),(0,2)),Angle((1,0),(0,0),(0,1))]\np=Translate(objects[0],(3,4))\na,b,c,r=Rotate(p,90,(3,4))\ns=r\nt=Translate(Rotate(objects[1],90,(1,1)),(2,3))')
  assert.deepEqual(result.variables.get('r').points, [{ x: 3, y: 4 }, { x: 3, y: 6 }, { x: 1, y: 4 }])
  assert.equal(result.variables.get('s'), result.variables.get('r'))
  assert.equal(formatValue(result.variables.get('p')), '2')
  assert.deepEqual(result.graphs.map(graph => graph.row), [2, 2, 2, 2, 3, 3, 3, 3, 4, 5])
  assert.deepEqual(result.variables.get('t').vertex, { x: 4, y: 3 })
  assert.equal(angleDegrees(result.variables.get('t')), 90)
  near(anglePoint(result.variables.get('t'), 1, 0), { x: 4, y: 4 })
  assert.deepEqual([...result.editablePoints], [])
})

test('transformation arguments, unsupported object types, overflows, and reserved names fail locally', () => {
  for (const source of [
    'Rotate()', 'Rotate((1,2),90)', 'Rotate((1,2),90,(0,0),1)', 'Rotate(1,90,(0,0))',
    'Rotate((1,2),(1,0),(0,0))', 'Rotate((1,2),90,2)', 'Rotate([(1,2)],90,(0,0))',
    'Translate()', 'Translate((1,2))', 'Translate((1,2),(3,4),1)', 'Translate(1,(2,3))',
    'Translate((1,2),3)', 'Translate([(1,2)],(3,4))', 'Translate((1e308,0),(1e308,0))',
  ]) {
    const result = runProgram(`bad=${source}\ndependent=bad\n7`)
    assert.deepEqual(result.errors.map(error => [error.row, error.kind]), [[1, 'value'], [2, 'value']], source)
    assert.equal(result.lineValues.get(3).value, 7)
    assert.deepEqual(result.graphs, [])
  }
  for (const name of ['Rotate', 'Translate']) assert.equal(runProgram(`${name}=3`).errors[0].kind, 'syntax')
})

test('a polygon rotation center is not inferred to lie on transformed edges from coordinate coincidence', () => {
  const result = run('O=(0,0)\ng=Line(O,(1,0))\np=Rotate(Polygon((2,2),(2,0),(-2,0)),90,O)\nh=p[1]')
  const intersections = result.intersections(result.variables.get('h'), result.variables.get('g'))
  assert.equal(intersections.trivialCount, 0)
  near(intersections.items[0].point, { x: 0, y: 0 })
})

test('points on transformed curves retain parameters through moving inputs, slider rotation, rollback, and snapshots', () => {
  const document = createDocument('A=(1,2)\nV=Point()\nO=(0,0)\ntheta=Slider(0,180,1)\ns=Segment(A,(4,6))\nt=Translate(s,V)\nr=Rotate(t,theta,O)\nP=Point(r)\nQ=P')
  assert.ok(document.beginPointMove(8).move({ x: 2.5, y: 4 }))
  const saved = document.snapshot(), before = document.result.variables.get('P').point
  const parameters = saved.named.get('P').parameters
  for (const row of [6, 7]) assert.equal(document.translationTargets.has(row), false)
  assert.equal(document.beginPointMove(7), undefined)
  const move = document.beginPointMove(2)
  assert.ok(move.move({ x: 3, y: -2 }))
  near(document.result.variables.get('P').point, { x: before.x + 3, y: before.y - 2 })
  const slider = document.beginSliderMove(4)
  assert.ok(slider.move(90))
  near(document.result.variables.get('P').point, { x: -2, y: 5.5 })
  const expected = pointAt(document.result.variables.get('r').parameterization, parameters[0])
  near(document.result.variables.get('Q').point, expected)
  assert.equal(document.snapshot().named.get('P').parameters, parameters)
  slider.cancel()
  move.cancel()
  near(document.result.variables.get('P').point, before)
  document.restore(saved)
  near(document.result.variables.get('P').point, before)
  const collapse = document.beginPointMove(1)
  collapse.move({ x: 4, y: 6 })
  assert.deepEqual(document.result.errors.map(error => error.row), [5, 6, 7, 8, 9])
  collapse.move({ x: 1, y: 2 })
  assert.deepEqual(document.result.errors, [])
  near(document.result.variables.get('P').point, before)
})
