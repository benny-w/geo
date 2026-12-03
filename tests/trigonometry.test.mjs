/* Real trigonometry, principal inverse values, row recovery, and prepared updates. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))

function number(source) {
  const result = runProgram(source)
  assert.deepEqual(result.errors, [], source)
  const value = result.lineValues.get(1)
  assert.equal(value.kind, 'number')
  return value.value
}

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) <= 1e-12 * Math.max(1, Math.abs(expected)), `${actual} != ${expected}`)
}

test('trigonometric functions use degrees, periodicity, and exact quadrantal values', () => {
  for (const [expression, expected] of [
    ['Sin(30)', 0.5], ['Cos(60)', 0.5], ['Tan(45)', 1],
    ['Sec(60)', 2], ['Csc(30)', 2], ['Cot(45)', 1],
    ['Sin(-30)', -0.5], ['Cos(120)', -0.5], ['Tan(135)', -1],
    ['Sin(750)', 0.5], ['Cos(-660)', 0.5], ['Tan(-315)', 1],
    ['Sin(0)', 0], ['Sin(180)', 0], ['Sin(-270)', 1],
    ['Cos(90)', 0], ['Cos(-90)', 0], ['Cos(180)', -1],
    ['Tan(180)', 0], ['Cot(90)', 0], ['Sin(30)^2+Cos(30)^2', 1],
  ]) near(number(expression), expected)
  assert.ok(number('Tan(89.99999999999999)') > 1e15)
})

test('inverse trigonometric functions return principal values in degrees', () => {
  for (const [expression, expected] of [
    ['Arcsin(0.5)', 30], ['Arcsin(-1)', -90], ['Arcsin(1)', 90],
    ['Arccos(0.5)', 60], ['Arccos(-1)', 180], ['Arccos(1)', 0],
    ['Arctan(1)', 45], ['Arctan(-1)', -45],
    ['Arcsec(2)', 60], ['Arcsec(-2)', 120], ['Arcsec(-1)', 180],
    ['Arccsc(2)', 30], ['Arccsc(-2)', -30], ['Arccsc(1)', 90],
    ['Arccot(1)', 45], ['Arccot(-1)', 135], ['Arccot(0)', 90],
    ['Arcsin(Sin(150))', 30], ['Arccos(Cos(300))', 60],
  ]) near(number(expression), expected)
})

const hyperbolic = ['Sinh', 'Cosh', 'Tanh', 'Sech', 'Csch', 'Coth']
const trig = ['Sin', 'Cos', 'Tan', 'Sec', 'Csc', 'Cot']
const names = [...trig, ...trig.map(name => `Arc${name.toLowerCase()}`),
  ...hyperbolic, ...hyperbolic.map(name => `Arc${name.toLowerCase()}`)]

test('all hyperbolic functions and inverses use unitless real values', () => {
  for (const [expression, expected] of [
    ['Sinh(0)', 0], ['Cosh(0)', 1], ['Tanh(0)', 0], ['Sech(0)', 1],
    ['Sinh(1)', 1.1752011936438014], ['Cosh(1)', 1.5430806348152437],
    ['Tanh(1)', 0.7615941559557649], ['Sech(1)', 0.6480542736638853],
    ['Csch(1)', 0.8509181282393216], ['Coth(1)', 1.3130352854993312],
    ['Arccosh(1)', 0], ['Arcsech(1)', 0], ['Cosh(2)^2-Sinh(2)^2', 1],
  ]) near(number(expression), expected)
  for (const name of hyperbolic) {
    const inverse = `Arc${name.toLowerCase()}`
    for (const value of [0.25, 1, 2]) near(number(`${inverse}(${name}(${value}))`), value)
    if (!['Cosh', 'Sech'].includes(name)) near(number(`${inverse}(${name}(-1))`), -1)
  }
})

test('function signatures and reserved names are validated for every trig function', () => {
  for (const name of names) {
    for (const args of ['', '1,2', '(0,0)', '[1]', 'Line((0,0),(1,0))']) {
      const result = runProgram(`bad=${name}(${args})\ndependent=bad+1\n7`)
      assert.deepEqual(result.errors.map(error => error.row), [1, 2], `${name}(${args})`)
      assert.match(result.errors[0].message, new RegExp(`${name}\\(\\) expects one numeric argument`))
      assert.equal(result.lineValues.get(3).value, 7)
    }
    const reserved = runProgram(`${name}=1\n7`)
    assert.deepEqual(reserved.errors.map(error => [error.row, error.kind]), [[1, 'syntax']])
  }
})

test('poles, real domains, and overflow fail locally without displaying invalid geometry', () => {
  for (const expression of [
    'Tan(90)', 'Tan(-270)', 'Sec(450)', 'Csc(0)', 'Csc(-180)', 'Cot(360)',
    'Arcsin(2)', 'Arccos(-2)', 'Arcsec(0)', 'Arcsec(0.5)', 'Arccsc(-0.5)',
    'Csch(0)', 'Coth(0)', 'Arccosh(0)', 'Arctanh(1)', 'Arctanh(-1)',
    'Arcsech(0)', 'Arcsech(-0.5)', 'Arcsech(2)', 'Arccsch(0)',
    'Arccoth(1)', 'Arccoth(-1)', 'Arccoth(0.5)', 'Sinh(1000)', 'Cosh(1000)',
  ]) {
    const result = runProgram(`bad=${expression}\ndependent=(bad,0)\n(2,3)`)
    assert.deepEqual(result.errors.map(error => [error.row, error.kind]), [[1, 'value'], [2, 'value']], expression)
    assert.match(result.errors[0].message, /no finite real value/)
    assert.deepEqual(result.graphs.map(graph => graph.row), [3])
  }
})

test('trig composes with angle values, lists, points, rotation, and graph coefficients', () => {
  const result = runProgram('a=Angle((1,0),(0,0),(0,-1))\nd=DirectedAngle((1,0),(0,0),(1,-1))\ns=Sin([a][0])\nc=Cos(d)\nP=(Cos(60),Sin(30))\nQ=Rotate((1,0),Arcsin(1),(0,0))\nGraph("y=s*x")\nGraph("y=Sin(x)")\n7')
  assert.deepEqual(result.errors.map(error => error.row), [8])
  near(result.variables.get('s').value, 1)
  near(result.variables.get('c').value, -Math.SQRT1_2)
  near(result.variables.get('P').point.x, 0.5)
  near(result.variables.get('P').point.y, 0.5)
  assert.deepEqual(result.variables.get('Q').point, { x: 0, y: 1 })
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 5, 6, 7])
  assert.equal(result.lineValues.get(9).value, 7)
})

test('prepared slider updates recover trig poles and preserve rollback', () => {
  const document = createDocument('a=Slider(0,180,1)\nt=Tan(a)\nP=(Cos(a),Sin(a))\nh=Sinh(a/180)')
  const before = document.snapshot()
  const dependencies = document.result.dependencyGraph
  const move = document.beginSliderMove(1)
  move.move(90)
  assert.deepEqual(document.result.errors.map(error => error.row), [2])
  assert.deepEqual(document.result.variables.get('P').point, { x: 0, y: 1 })
  move.move(135)
  assert.deepEqual(document.result.errors, [])
  near(document.result.variables.get('t').value, -1)
  assert.equal(document.result.dependencyGraph, dependencies)
  move.cancel()
  assert.deepEqual(document.snapshot(), before)
  assert.equal(document.result.variables.get('t').value, 0)
})
