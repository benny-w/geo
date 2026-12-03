/* Tests shared focus-angle conics, signed hyperbola radii, poles, and state recovery.
 * near() compares points; value() evaluates a curve; onCurve() checks its implicit
 * equation, ensuring the angular and Cartesian representations remain equivalent.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { createHistory } = await import(moduleUrl('src/document/history.ts'))
const { pointAt } = await import(moduleUrl('src/geometry/parameterization.ts'))
const { centeredConic } = await import(moduleUrl('src/geometry/polar-conics.ts'))

function near(actual, expected, tolerance = 1e-8) {
  assert.ok(actual)
  assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) <= tolerance,
    `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}

function value(source) {
  const result = runProgram(source)
  assert.deepEqual(result.errors, [], source)
  return result.lineValues.get(1)
}

function onCurve(equation, point) {
  assert.ok(point && Number.isFinite(point.x) && Number.isFinite(point.y))
  const { a, b, c, d, e, f } = equation.conic
  const terms = [a * point.x ** 2, b * point.x * point.y, c * point.y ** 2, d * point.x, e * point.y, f]
  assert.ok(Math.abs(terms.reduce((sum, t) => sum + t, 0)) <= 1e-8 * Math.max(1, ...terms.map(Math.abs)))
}

test('circles, ellipses, parabolas, and hyperbolas share a focus-angle formula', () => {
  for (const source of [
    'Circle((2,3),4)', 'Circle((0,0),(1,0),(0,1))',
    'Graph("x^2/9+y^2/4=1")', 'Graph("(x+y-2)^2/18+(x-y+4)^2/8=1")',
    'Graph("y=x^2")', 'Graph("x=y^2")', 'Graph("y=-2x^2+4x+3")',
    'Graph("(x+y)^2=x-y")', 'Graph("x^2-y^2=1")', 'Graph("y^2-x^2=1")',
    'Graph("(x+y-2)^2/8-(x-y+4)^2/2=1")',
  ]) {
    const curve = value(source)
    const frame = curve.parameterization
    assert.equal(frame.kind, 'conic')
    for (let i = 0; i < 120; i++) {
      const t = -Math.PI + (i + 0.25) * 2 * Math.PI / 120
      const radius = frame.l / (1 + frame.eccentricity * Math.cos(t))
      const point = pointAt(frame, { value: t })
      onCurve(curve.equation, point)
      near(point, {
        x: frame.focus.x + radius * (frame.u.x * Math.cos(t) + frame.v.x * Math.sin(t)),
        y: frame.focus.y + radius * (frame.u.y * Math.cos(t) + frame.v.y * Math.sin(t)),
      }, 1e-6 * Math.max(1, Math.hypot(point.x, point.y)))
    }
  }
})

test('poles are undefined while finite points on both sides remain on their hyperbola', () => {
  const curve = value('Graph("x^2-y^2/3=1")')
  const frame = curve.parameterization
  const pole = Math.acos(-1 / frame.eccentricity)
  for (const t of [pole, -pole, pole + 2 * Math.PI, -pole - 2 * Math.PI]) {
    assert.equal(pointAt(frame, { value: t }), undefined)
  }
  for (const t of [pole - 1e-5, pole + 1e-5, -pole - 1e-5, -pole + 1e-5]) {
    onCurve(curve.equation, pointAt(frame, { value: t }))
  }
  const parabola = value('Graph("y=x^2")')
  assert.equal(pointAt(parabola.parameterization, { value: Math.PI }), undefined)
  assert.equal(pointAt(parabola.parameterization, { value: -Math.PI }), undefined)
  onCurve(parabola.equation, pointAt(parabola.parameterization, { value: Math.PI - 1e-4 }))
})

test('very eccentric ellipses keep finite far vertices without cancellation or false poles', () => {
  for (const minor of [2, 1e-4, 1e-10, 1e-50]) {
    const frame = centeredConic({ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 0, y: minor })
    near(pointAt(frame, { value: 0 }), { x: 3, y: 0 })
    near(pointAt(frame, { value: Math.PI }), { x: -3, y: 0 })
  }
  const singleton = value('Circle((2,3),0)').parameterization
  near(pointAt(singleton, { value: Math.PI }), { x: 2, y: 3 })
})

test('a deformation through a pole retains the angle and recovers through cancellation and undo', () => {
  const source = 'A=Point()\nw=Graph("x^2-y^2/(A.y^2+1)=1")\nP=Point(w)\nQ=P\nGraph("y=9")'
  const document = createDocument(source)
  const t = 2 * Math.PI / 3
  const initial = pointAt(document.result.variables.get('w').parameterization, { value: t })
  document.beginPointMove(4).move(initial)
  const original = document.result.variables.get('P').point
  const before = document.snapshot()
  const history = createHistory(before)
  const movement = document.beginPointMove(1)
  movement.move({ x: 0, y: Math.SQRT2 })
  assert.deepEqual(document.result.errors.map(error => error.row), [3, 4])
  assert.match(document.result.errors[0].message, /no finite position at its saved parameter/)
  assert.ok(document.result.graphs.some(graph => graph.row === 5))
  assert.equal(document.snapshot().named.get('P').parameters, before.named.get('P').parameters)
  history.record(document.snapshot())
  movement.cancel()
  assert.deepEqual(document.snapshot(), before)
  assert.deepEqual(document.result.variables.get('P').point, original)
  document.restore(history.step(-1))
  assert.deepEqual(document.result.variables.get('P').point, original)
  document.restore(history.step(1))
  assert.deepEqual(document.result.errors.map(error => error.row), [3, 4])
  document.beginPointMove(1).move({ x: 0, y: 0 })
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.result.variables.get('P').point, original)
  assert.equal(document.source, source)
})

test('one angular parameter survives changes between all proper conic families', () => {
  const source = 'w=Circle((0,0),1)\nP=Point(w)'
  const document = createDocument(source)
  document.beginPointMove(2).move({ x: Math.cos(1.1), y: Math.sin(1.1) })
  const original = document.result.variables.get('P').point
  const parameters = document.snapshot().named.get('P').parameters
  for (const expression of [
    'Graph("x^2/9+y^2/4=1")', 'Graph("x^2/4-y^2=1")',
    'Graph("y=x^2")', 'Circle((1,0),(0,1),(-1,0))',
  ]) {
    document.updateSource(`w=${expression}\nP=Point(w)`)
    assert.deepEqual(document.result.errors, [])
    assert.equal(document.snapshot().named.get('P').parameters, parameters)
    onCurve(document.result.variables.get('w').equation, document.result.variables.get('P').point)
    assert.deepEqual(Object.keys(parameters[0]), ['kind', 'value'])
  }
  document.updateSource(source)
  assert.deepEqual(document.result.variables.get('P').point, original)
})
