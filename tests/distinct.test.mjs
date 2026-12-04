/* Pairwise coordinate distinctness, predicate validation, and prepared point updates. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { formatValue } = await import(moduleUrl('src/utils/format-value.ts'))
const { conditionsHold } = await import(moduleUrl('src/geometry/conditions.ts'))
const { configurationConditions, configurationResiduals } = await import(moduleUrl('src/language/configuration.ts'))

test('IsDistinct checks every pair within numerical tolerance, including signed zero and nearby points', () => {
  for (const [args, expected] of [
    ['(0,0),(1,1)', true], ['(0,0),(0,0)', false],
    ['(0,0),(0,1),(1,0),(1,1)', true],
    ['(0,0),(1,1),(1,1)', false], ['(0,0),(1,1),(0,0)', false],
    ['(0,0),(1,1),(2,2),(1,1)', false],
    ['(0,-0),(-0,0)', false], ['(0,0),(1e-200,0)', false],
    ['(1,1),(1,1.000000000000001)', false],
    ['(0,0),(8e-9,8e-9)', false],
    ['(0,0),(2e-8,0)', false], ['(0,0),(1.5e-8,1.5e-8)', true],
    ['(1,1),(1,1.000001)', true],
    ['(0,0),(1e-9,0),(1e200,1e200)', false],
    ['(1e12,1e12),(1e12+1,1e12)', true],
    ['(1e200,1e200),(1.000000000000001e200,1e200)', false],
    ['(1e200,1e200),(1.00000001e200,1e200)', true],
    ['(1e200,1e200),(-1e200,1e200)', true],
    ['(1e200,1e200),(1e200,1e200)', false],
  ]) {
    const expression = `IsDistinct(${args})`
    const result = runProgram(expression)
    assert.deepEqual(result.errors, [], expression)
    assert.equal(formatValue(result.lineValues.get(1)), String(expected), expression)
    assert.deepEqual(result.graphs, [])
  }
})

test('optional real sensitivity scales the coincidence tolerance exponentially and preserves roundoff', () => {
  for (const [args, expected] of [
    ['(0,0),(1.5e-8,0),0', false],
    ['(0,0),(1.5e-8,0),-1', true],
    ['(0,0),(1e-7,0)', true], ['(0,0),(1e-7,0),1', false],
    ['(0,0),(6e-8,0),0.5', false], ['(0,0),(7e-8,0),0.5', true],
    ['(0,0),(6e-9,0),-0.5', false], ['(0,0),(7e-9,0),-0.5', true],
    ['(0,0),(1,0),(1.0000001,0),1', false],
    ['(0,0),(0,0),-1e300', false], ['(0,0),(1,0),-1e300', true],
    ['(1,1),(1,1.000000000000001),-100', false],
    ['(0,0),(1e305,0),310', true], ['(0,0),(1e302,0),310', false],
    ['(1e308,0),(-1e308,0),1e300', false],
  ]) {
    const expression = `IsDistinct(${args})`
    const result = runProgram(expression)
    assert.deepEqual(result.errors, [], expression)
    assert.equal(formatValue(result.lineValues.get(1)), String(expected), expression)
  }
})

const triangleRestrictions = `A = (-2.974,-1.15)
B = (-3.897, -2.223)
C = (5.645, -2.227)
c, a, b, t = Polygon(A, B, C)
P=(-2.852,-1.529)
Restrict(P,AP+BC==BP+AC && CP+AB==AP+BC)
Q=(-2.852,-1.529)
Restrict(Q,AQ+BC==BQ+AC && CQ+AB==AQ+BC)
IsDistinct(P,Q)`

test('independent restrictions converging to the same root are not distinct', () => {
  for (const result of [runProgram(triangleRestrictions), createDocument(triangleRestrictions).result]) {
    assert.deepEqual(result.errors, [])
    const p = result.variables.get('P').point, q = result.variables.get('Q').point
    assert.ok(Math.hypot(p.x - q.x, p.y - q.y) < 1e-10)
    assert.equal(formatValue(result.lineValues.get(9)), 'false')
  }
})

test('a restriction cannot accept rounding noise as a distinct solution', () => {
  for (const predicate of ['IsDistinct(P,Q)', 'IsDistinct(P,Q,0.5)']) {
    // Fix the triangle explicitly: recovery may otherwise move its free vertices
    // and find genuinely distinct roots in a different triangle.
    const source = triangleRestrictions.replace('A = (', 'A = (0+').replace('B = (', 'B = (0+').replace('C = (', 'C = (0+')
      .replace('CQ+AB==AQ+BC)', `CQ+AB==AQ+BC && ${predicate})`) + '\n42'
    for (const result of [runProgram(source), createDocument(source).result]) {
      assert.deepEqual(result.errors.map(error => error.row), [8, 9])
      assert.equal(result.errors[0].message, 'Restrict() could not find a valid point.')
      assert.equal(result.variables.has('Q'), false)
      assert.ok(result.variables.has('P'))
      assert.equal(result.lineValues.get(10).value, 42)
    }
  }
})

test('IsDistinct follows coordinate values through aliases, lists, calculations, and conjunctions', () => {
  const result = runProgram('A=(0,0)\nB=(2,0)\nC=(0,2)\nalias=A\nitems=[B,C]\nsame=IsDistinct(A,alias)\ncalculated=IsDistinct(A,B,Midpoint(A,B))\ncoincident=IsDistinct(B,(1+1,0))\nflag=IsDistinct(A,items[0],items[1]) && IsCollinear(A,B,Midpoint(A,B))\ncombined=IsDistinct(A,alias) && IsDistinct(B,C)')
  assert.deepEqual(result.errors, [])
  for (const [name, expected] of [['same', false], ['calculated', true], ['coincident', false], ['flag', true], ['combined', false]]) {
    assert.equal(formatValue(result.variables.get(name)), String(expected), name)
  }
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 3, 4])
})

test('IsDistinct requires at least two point arguments and validates inputs even after a duplicate', () => {
  for (const args of ['', '(0,0)', '[(0,0),(1,1)]', '(0,0),1',
    '(0,0),(1,1),Circle((0,0),1)', '(0,0),(0,0),Circle((0,0),1),1',
    '(0,0),Region((0,0),(1,0),(0,1))', '(0,0),[(1,1)]',
    '(0,0),(1,1),1,2', '1,(0,0),(1,1)',
    '(0,0),(1,1),IsDistinct((0,0),(1,1))']) {
    const result = runProgram(`bad=IsDistinct(${args})\ndependent=bad\n42`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2], args)
    assert.equal(result.errors[0].message,
      'IsDistinct() expects two or more points, optionally followed by a finite real sensitivity.')
    assert.equal(result.lineValues.get(3).value, 42)
  }
  assert.equal(runProgram('IsDistinct=1').errors[0].kind, 'syntax')
})

test('string and nonfinite sensitivities report row-local errors without blocking independent rows', () => {
  for (const sensitivity of ['"1"', '1e309', '1/0']) {
    const result = runProgram(`bad=IsDistinct((0,0),(0,0),${sensitivity})\ndependent=bad\n42`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2])
    assert.equal(result.lineValues.get(3).value, 42)
  }
})

test('sensitivity expressions follow prepared slider updates, rollback, snapshots, and wizard evaluation', () => {
  const document = createDocument('s=Slider(-1,1,0.5)\nA=(0,0)\nB=(1e-7,0)\nflag=IsDistinct(A,B,s/2+0.5)')
  const conditions = configurationConditions('IsDistinct(A,B,s/2+0.5)')
  const check = expected => {
    assert.deepEqual(document.result.errors, [])
    assert.equal(formatValue(document.result.variables.get('flag')), String(expected))
    assert.equal(conditionsHold(configurationResiduals(conditions, document.result)), expected)
  }
  check(true)
  const before = document.snapshot(), dependencies = document.result.dependencyGraph
  const move = document.beginSliderMove(1)
  move.move(1)
  check(false)
  const widened = document.snapshot()
  assert.equal(document.result.dependencyGraph, dependencies)
  move.cancel()
  assert.deepEqual(document.snapshot(), before)
  check(true)
  document.restore(widened)
  check(false)
})

test('prepared point dragging updates IsDistinct and preserves cancellation and snapshot restoration', () => {
  const document = createDocument('A=(0,0)\nB=(1,0)\nC=(0,1)\nflag=IsDistinct(A,B,C)')
  const flag = () => formatValue(document.result.variables.get('flag'))
  const before = document.snapshot()
  const dependencies = document.result.dependencyGraph
  assert.equal(flag(), 'true')
  const move = document.beginPointMove(3)
  move.move({ x: 1, y: 0 })
  assert.equal(flag(), 'false')
  const coincident = document.snapshot()
  move.move({ x: 1, y: 1 })
  assert.equal(flag(), 'true')
  assert.equal(document.result.dependencyGraph, dependencies)
  move.cancel()
  assert.deepEqual(document.snapshot(), before)
  document.restore(coincident)
  assert.equal(flag(), 'false')
})
