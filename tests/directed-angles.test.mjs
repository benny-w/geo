/* Directed angle classes, numeric coercion, transformations, and prepared point moves. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { angleDegrees } = await import(moduleUrl('src/geometry/angles.ts'))
const { formatValue } = await import(moduleUrl('src/utils/format-value.ts'))

function evaluate(source) {
  const result = runProgram(source)
  assert.deepEqual(result.errors, [], source)
  return result
}

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`)
}

test('directed angles are counterclockwise classes modulo 180 with the middle point as vertex', () => {
  for (const [third, degrees] of [
    ['(1,1)', 45], ['(-1,-1)', 45], ['(1,-1)', 135], ['(-1,1)', 135],
    ['(0,1)', 90], ['(0,-1)', 90], ['(1,0)', 0], ['(-1,0)', 0],
    ['(1e-200,-1e-200)', 135], ['(1e200,-1e200)', 135],
  ]) for (const name of ['DirectedAngle', 'MeasuredAngle']) {
    const result = evaluate(`a=${name}((1,0),(0,0),${third})`)
    const angle = result.variables.get('a')
    assert.equal(angle.kind, 'angle')
    assert.equal(angle.directed, true)
    assert.deepEqual(angle.vertex, { x: 0, y: 0 })
    near(angleDegrees(angle), degrees)
    assert.ok(angle.sweep >= 0 && angle.sweep < Math.PI)
    assert.equal(result.graphs[0].equation, angle)
    assert.equal(formatValue(angle), `${degrees}°`)
  }
})

test('line overload ignores either line direction and agrees with three-point angles', () => {
  for (const constructor of ['Line', 'Segment', 'Ray']) {
    for (const a of ['(1,0),(0,0)', '(0,0),(1,0)']) {
      for (const b of ['(0,0),(1,-1)', '(1,-1),(0,0)']) {
        const angle = evaluate(`a=DirectedAngle(${constructor}(${a}),${constructor}(${b}))`).variables.get('a')
        near(angleDegrees(angle), 135)
        near(angle.vertex.x, 0)
        near(angle.vertex.y, 0)
      }
    }
  }
  const result = evaluate('a=DirectedAngle(Graph("y=0"),Graph("y=-x+2"))\nb=MeasuredAngle(Graph("y=-x+2"),Graph("y=0"))')
  near(angleDegrees(result.variables.get('a')), 135)
  near(angleDegrees(result.variables.get('b')), 45)
  near(result.variables.get('a').vertex.x, 2)
})

test('parallel supports have a zero class anchored at the second origin', () => {
  for (const source of [
    'DirectedAngle(Line((0,0),(1,0)),Line((2,3),(1,3)))',
    'DirectedAngle(Line((0,3),(1,3)),Line((2,3),(1,3)))',
  ]) {
    const angle = evaluate(source).lineValues.get(1)
    near(angleDegrees(angle), 0)
    assert.deepEqual(angle.vertex, { x: 2, y: 3 })
  }
})

test('opposite-side inscribed angles are the same class and aliases/lists preserve the object', () => {
  const result = evaluate('A=(1,0)\nB=(-1,0)\nC=(0,1)\nD=(0.6,0.8)\na=DirectedAngle(A,B,C)\nb=MeasuredAngle(A,D,C)\nalias=a\nitems=[a,b]\nitems[1]\nequal=a==b')
  near(angleDegrees(result.variables.get('a')), 45)
  near(angleDegrees(result.variables.get('b')), 45)
  assert.equal(formatValue(result.variables.get('equal')), 'true')
  assert.strictEqual(result.variables.get('alias'), result.variables.get('a'))
  assert.strictEqual(result.lineValues.get(9), result.variables.get('b'))
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 3, 4, 5, 6, 7, 9])
})

test('numeric arithmetic casts the canonical degrees and returns ordinary real numbers', () => {
  const result = evaluate('a=DirectedAngle((1,0),(0,0),(1,-1))\nb=MeasuredAngle((1,0),(0,0),(1,1))\nsum=a+b\ndiff=a-b\nproduct=2a\nquotient=a/2\nnegative=-a\npositive=+a\npower=b^2\nroot=sqrt(b)\np=(a,b)\nv=a*(1,2)\ng=Graph("y=a*x+b")\nr=Rotate((1,0),b,(0,0))\nc=Circle((0,0),b)\ns=Slider(0,a)\nequal=a==135\nless=b<a')
  for (const [name, expected] of Object.entries({ sum: 180, diff: 90, product: 270, quotient: 67.5,
    negative: -135, positive: 135, power: 2025, root: Math.sqrt(45) })) {
    const value = result.variables.get(name)
    assert.equal(value.kind, 'number')
    near(value.value, expected)
  }
  assert.deepEqual(result.variables.get('p').point, { x: 135, y: 45 })
  assert.deepEqual(result.variables.get('v').point, { x: 135, y: 270 })
  near(result.variables.get('r').point.x, Math.SQRT1_2)
  assert.equal(formatValue(result.variables.get('equal')), 'true')
  assert.equal(formatValue(result.variables.get('less')), 'true')
  assert.equal(result.graphs.some(graph => graph.row === 3), false)
  assert.equal(result.variables.get('a').directed, true)
  near(evaluate('a=Angle((1,0),(0,0),(1,1))\na+1').lineValues.get(2).value, 46)
})

test('rotations and translations preserve the class; line reflections negate it modulo 180', () => {
  const result = evaluate('a=DirectedAngle((1,0),(0,0),(1,1))\nb=Rotate(a,30,(0,0))\nc=Translate(a,(2,3))\nd=Reflect(a,Line((0,0),(1,0)))\ne=Reflect(a,(0,0))\nf=Reflect(d,Line((0,0),(1,0)))')
  for (const [name, degrees] of [['a', 45], ['b', 45], ['c', 45], ['d', 135], ['e', 45], ['f', 45]]) {
    const angle = result.variables.get(name)
    assert.equal(angle.directed, true)
    near(angleDegrees(angle), degrees)
    assert.ok(angle.sweep >= 0 && angle.sweep < Math.PI)
  }
  assert.deepEqual(result.variables.get('c').vertex, { x: 2, y: 3 })
})

test('invalid directed angles have constructor-specific row errors without blocking independent rows', () => {
  for (const name of ['DirectedAngle', 'MeasuredAngle']) for (const args of [
    '', '(0,0)', '(0,0),(1,0)', '1,2,3', '(0,0),(0,0),(1,1)',
    '(1,0),(0,0),(0,0)', 'Circle((0,0),1),Line((0,0),(1,0))',
  ]) {
    const result = runProgram(`bad=${name}(${args})\ndependent=bad+1\nDirectedAngle((1,0),(0,0),(1,1))`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2])
    assert.ok(result.errors[0].message.startsWith(`${name}()`))
    assert.deepEqual(result.graphs.map(graph => graph.row), [3])
  }
})

test('prepared moves cross the modulo boundary, recover collapsed arms, and restore snapshots', () => {
  const document = createDocument('A=(1,0)\nB=(0,0)\nC=(1,1)\na=DirectedAngle(A,B,C)\nb=MeasuredAngle(Line(A,B),Segment(B,C))\nn=a+1')
  const before = document.snapshot()
  const move = document.beginPointMove(3)
  for (const [point, degrees] of [[{ x: 1, y: -1 }, 135], [{ x: -1, y: 0 }, 0]]) {
    assert.ok(move.move(point))
    assert.deepEqual(document.result.errors, [])
    for (const name of ['a', 'b']) near(angleDegrees(document.result.variables.get(name)), degrees)
    near(document.result.variables.get('n').value, degrees + 1)
  }
  move.move({ x: 0, y: 0 })
  assert.deepEqual(document.result.errors.map(error => error.row), [4, 5, 6])
  move.move({ x: -1, y: 1 })
  assert.deepEqual(document.result.errors, [])
  near(document.result.variables.get('n').value, 136)
  move.cancel()
  assert.equal(document.source, before.source)
  near(document.result.variables.get('n').value, 46)
  const next = document.beginPointMove(3)
  next.move({ x: 1, y: -1 })
  document.restore(before)
  near(document.result.variables.get('n').value, 46)
})
