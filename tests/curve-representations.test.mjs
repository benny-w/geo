/* Tests that every curve is constructed with equivalent implicit and Cartesian
 * parametric forms, and construction-relative parameters transport placed points.
 * curve() evaluates one expression; near() compares world positions; onCurve()
 * checks equation residuals and inclusive segment ranges for parameter samples.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { pointAt } = await import(moduleUrl('src/geometry/parameterization.ts'))
const { withinRange } = await import(moduleUrl('src/geometry/lines.ts'))

function curve(source) {
  const result = runProgram(source)
  assert.deepEqual(result.errors, [], source)
  const value = result.lineValues.get(1)
  assert.equal(value.kind, 'curve')
  assert.ok(value.parameterization, source)
  return value
}

function near(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) <= tolerance,
    `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}

function onCurve(equation, point) {
  assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y))
  let terms
  if (equation.kind === 'line') {
    const { a, b, c } = equation.line
    terms = [a * point.x, b * point.y, -c]
    assert.ok(withinRange(point, equation.inequality))
  } else {
    const { a, b, c, d, e, f } = equation.conic
    terms = [a * point.x ** 2, b * point.x * point.y, c * point.y ** 2, d * point.x, e * point.y, f]
  }
  assert.ok(Math.abs(terms.reduce((sum, term) => sum + term, 0)) <=
    1e-9 * Math.max(1, ...terms.map(Math.abs)), JSON.stringify(point))
}

test('every curve-producing built-in supplies both representations before a Point is constructed', () => {
  for (const source of [
    'Line((1,2),(4,6))', 'Ray((1,2),(4,6))', 'Ray((2,3),(2,-3))', 'Segment((1,2),(4,6))', 'Segment((2,3),(2,-3))',
    'Line((3,4),Line((0,0),(2,0)))', 'ParallelLine((3,4),Segment((0,0),(2,0)))',
    'PerpendicularLine((3,4),Graph("2x+y=3"))',
    'PerpendicularBisector((1,2),(5,6))', 'AngleBisector((2,0),(0,0),(0,1))',
    'Circle((2,3),5)', 'Circle((2,3),(4,6))', 'Circle((2,3),0)',
    'Circle((0,0),(2,0),(0,2))', 'Circle((0,0),(2,0),(4,0))',
    'Graph("2x+3y=1")', 'Graph("(x+y-2)^2/18+(x-y+4)^2/8=1")',
    'Graph("y=x^2")', 'Graph("(x+y)^2=x-y")',
    'Graph("x^2/4-y^2=1")', 'Graph("y^2/4-x^2=1")',
    'Graph("(x+y-2)^2/8-(x-y+4)^2/2=1")',
    'Graph("xy=0")', 'Graph("x^2=4")', 'Graph("(x-y)^2=0")',
    'Graph("(x-2)^2+(y+3)^2=0")',
  ]) {
    const value = curve(source)
    const branches = ['parallel', 'crossing'].includes(value.parameterization.kind) ? [-1, 1] : [1]
    for (const branch of branches) for (const t of [-3, -0.5, 0, 0.75, 3]) {
      onCurve(value.equation, pointAt(value.parameterization, { value: t, branch }))
    }
  }
  for (const source of ['Graph("x^2+y^2=-1")', 'Graph("x^2=-1")']) {
    const value = curve(source)
    assert.deepEqual(value.parameterization, { kind: 'empty' })
    assert.equal(pointAt(value.parameterization, { value: 0 }), undefined)
  }
})

test('constructed line parameterizations use their anchors and defining directions', () => {
  for (const [source, t, expected] of [
    ['ParallelLine((3,4),Line((0,0),(2,0)))', 2, { x: 7, y: 4 }],
    ['Line((3,4),Segment((0,0),(2,0)))', 2, { x: 7, y: 4 }],
    ['PerpendicularLine((3,4),Line((0,0),(2,0)))', 1.5, { x: 3, y: 7 }],
    ['PerpendicularBisector((0,0),(2,0))', 0.5, { x: 1, y: 1 }],
    ['AngleBisector((2,0),(0,0),(0,1))', Math.SQRT2, { x: 1, y: 1 }],
    ['AngleBisector((1,0),(0,0),(-1,0))', 2, { x: 0, y: 2 }],
    ['AngleBisector((1,0),(0,0),(-1,1e-20))', 2, { x: 1e-20, y: 2 }],
  ]) near(pointAt(curve(source).parameterization, { value: t }), expected)
})

test('points on constructed lines follow moving anchors, source scale, and orientation', () => {
  for (const [constructor, initial, translated, rotated] of [
    ['ParallelLine', { x: 1, y: 2 }, { x: 4, y: 4 }, { x: 3, y: 6 }],
    ['Line', { x: 1, y: 2 }, { x: 4, y: 4 }, { x: 3, y: 6 }],
    ['PerpendicularLine', { x: 0, y: 3 }, { x: 3, y: 5 }, { x: 1, y: 4 }],
  ]) {
    const document = createDocument(`A=(0,0)\nB=(2,0)\nC=(0,2)\nw=[${constructor}(C,Segment(A,B))]\ng=w[0]\nP=Point(g)\nQ=P`)
    const move = (row, point) => assert.ok(document.beginPointMove(row).move(point))
    move(7, initial)
    const saved = document.snapshot()
    const original = document.result.variables.get('P').point
    move(3, { x: 3, y: 4 })
    near(document.result.variables.get('P').point, translated)
    move(2, { x: 0, y: 4 })
    near(document.result.variables.get('P').point, rotated)
    near(document.result.variables.get('Q').point, rotated)
    move(2, { x: 2, y: 0 })
    move(3, { x: 0, y: 2 })
    assert.deepEqual(document.result.variables.get('P').point, original)
    document.restore(saved)
    assert.deepEqual(document.result.variables.get('P').point, original)
  }
})

test('bisector points move along their line when the construction anchor moves along that same line', () => {
  for (const [source, placement, replacements, expected] of [
    ['A=(0,0)\nB=(2,0)\nw=PerpendicularBisector(A,B)\nP=Point(w)', { x: 1, y: 1 },
      [[1, { x: 0, y: 2 }], [2, { x: 2, y: 2 }]], { x: 1, y: 3 }],
    ['A=(2,0)\nB=(0,0)\nC=(0,2)\nw=AngleBisector(A,B,C)\nP=Point(w)', { x: 1, y: 1 },
      [[1, { x: 4, y: 2 }], [2, { x: 2, y: 2 }], [3, { x: 2, y: 4 }]], { x: 3, y: 3 }],
  ]) {
    const document = createDocument(source)
    const row = source.split('\n').length
    document.beginPointMove(row).move(placement)
    const parameter = document.snapshot().named.get('P').parameters
    for (const [row, point] of replacements) document.beginPointMove(row).move(point)
    assert.deepEqual(document.result.errors, [])
    near(document.result.variables.get('P').point, expected)
    assert.equal(document.snapshot().named.get('P').parameters, parameter)
  }
})

test('three-point circles explicitly retain an absolute angle through movement, collinearity, and recovery', () => {
  const document = createDocument('A=(1,0)\nB=(0,1)\nC=(-1,0)\nw=Circle(A,B,C)\nP=Point(w)')
  document.beginPointMove(5).move({ x: 3, y: 4 })
  const original = document.result.variables.get('P').point
  const source = document.source
  for (const [row, point] of [[1, { x: 3, y: 3 }], [2, { x: 2, y: 4 }], [3, { x: 1, y: 3 }]]) {
    document.beginPointMove(row).move(point)
  }
  near(document.result.variables.get('P').point, { x: 2.6, y: 3.8 })
  document.beginPointMove(2).move({ x: 2, y: 3 })
  assert.equal(document.result.variables.get('w').parameterization.kind, 'line')
  document.updateSource(source)
  assert.deepEqual(document.result.variables.get('P').point, original)
})

test('angular Cartesian parameters trace both hyperbola branches without storing a branch variable', () => {
  const document = createDocument('A=(0,0)\nw=Graph("(x-A.x)^2/4-(y-A.y)^2=1")\nP=Point(w)')
  const frame = document.result.variables.get('w').parameterization
  const sides = new Set()
  for (const t of [0.75, Math.PI - 0.2, -Math.PI + 0.2, -0.75]) {
    const point = pointAt(frame, { value: t })
    const radius = frame.l / (1 + frame.eccentricity * Math.cos(t))
    near(point, {
      x: frame.focus.x + radius * (frame.u.x * Math.cos(t) + frame.v.x * Math.sin(t)),
      y: frame.focus.y + radius * (frame.u.y * Math.cos(t) + frame.v.y * Math.sin(t)),
    })
    sides.add(Math.sign(point.x))
    document.beginPointMove(3).move(point)
    const parameter = document.snapshot().named.get('P').parameters[0]
    assert.deepEqual(Object.keys(parameter), ['kind', 'value'])
    assert.equal(parameter.kind, 'conic')
    assert.ok(Math.abs(parameter.value - t) < 1e-10)
    document.beginPointMove(1).move({ x: 2, y: 3 })
    near(document.result.variables.get('P').point, { x: point.x + 2, y: point.y + 3 })
    document.beginPointMove(1).move({ x: 0, y: 0 })
    near(document.result.variables.get('P').point, point)
  }
  assert.deepEqual([...sides].sort(), [-1, 1])
})
