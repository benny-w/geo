/* Focus-side conic containment, boundary membership, and prepared restriction updates. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { formatValue } = await import(moduleUrl('src/utils/format-value.ts'))

test('IsContained includes proper conics on their focus side, independently of rotation and coefficient sign', () => {
  for (const [equation, samples] of [
    ['(x-1)^2+(y+1)^2=4', [[1, -1, true], [3, -1, true], [4, -1, false]]],
    ['5*x^2+6*x*y+5*y^2=16', [[1, -1, true], [1, 1, true], [2, 2, false]]],
    ['y=x^2', [[0, 0.25, true], [2, 5, true], [2, 4, true], [2, 3, false]]],
    ['x=-y^2', [[-0.25, 0, true], [-5, 2, true], [-4, 2, true], [-3, 2, false]]],
    ['(x+y)^2=x-y', [[0.125, -0.125, true], [0, 0, true], [-1, 0, false]]],
    ['x^2-y^2=1', [[2, 0, true], [-2, 0, true], [1, 0, true], [0, 0, false], [0, 2, false]]],
    ['x*y=1', [[2, 2, true], [-2, -2, true], [1, 1, true], [0, 0, false], [2, -2, false]]],
  ]) {
    const [left, right] = equation.split('=')
    for (const scale of [1, -7, 1e-20, 1e20]) {
      for (const [x, y, expected] of samples) {
        const expression = `IsContained((${x},${y}),Graph("${scale}*(${left})=${scale}*(${right})"))`
        const result = runProgram(expression)
        assert.deepEqual(result.errors, [], expression)
        assert.equal(formatValue(result.lineValues.get(1)), String(expected), expression)
        assert.deepEqual(result.graphs, [])
      }
    }
  }
})

test('conic interiors differ from IsOn and propagate through curve and point aliases, lists, and negation', () => {
  const result = runProgram([
    'c=Circle((0,0),2)', 'alias=c', 'items=[alias]', 'P=(0,1)', 'Q=P',
    'IsContained(Q,items[0])', 'IsOn(Q,items[0])', '!IsContained(Q,alias)',
    'IsContained((2,0),c) && IsOn((2,0),c)',
    'IsContained((0,0),Translate(c,(1,0)))',
  ].join('\n'))
  assert.deepEqual(result.errors, [])
  for (const [row, expected] of [[6, 'true'], [7, 'false'], [8, 'false'], [9, 'true'], [10, 'true']]) {
    assert.equal(formatValue(result.lineValues.get(row)), expected)
  }
})

test('conic containment restricts dragging to interiors and projects outside targets onto either hyperbola branch', () => {
  for (const [curve, initial, samples] of [
    ['Circle((0,0),2)', '(0,0)', [[1, 1, 1, 1], [3, 0, 2, 0]]],
    ['Graph("y=x^2")', '(0,1)', [[1, 2, 1, 2], [0, -1, 0, 0]]],
    ['Graph("x^2-y^2=1")', '(2,0)', [[3, 0, 3, 0], [0.5, 0, 1, 0], [-3, 0, -3, 0]]],
  ]) {
    const document = createDocument(`c=${curve}\nP=${initial}\nRestrict(P,IsContained(P,c))\nflag=IsContained(P,c)`)
    assert.deepEqual(document.result.errors, [], curve)
    const before = document.snapshot()
    const drag = document.beginPointMove(2)
    assert.ok(drag?.constrained)
    for (const [x, y, expectedX, expectedY] of samples) {
      assert.ok(drag.move({ x, y }))
      assert.deepEqual(document.result.errors, [], curve)
      const actual = document.result.variables.get('P').point
      assert.ok(Math.hypot(actual.x - expectedX, actual.y - expectedY) < 1e-6,
        JSON.stringify({ curve, x, y, actual, expectedX, expectedY }))
      assert.equal(formatValue(document.result.variables.get('flag')), 'true')
    }
    drag.cancel()
    assert.deepEqual(document.snapshot(), before)
  }
})

test('prepared dragging of a conic updates containment and restores it on cancellation', () => {
  const document = createDocument('A=(0,0)\nc=Circle(A,2)\nP=(1,0)\nflag=IsContained(P,c)\non=IsOn(P,c)')
  const before = document.snapshot()
  const flag = name => formatValue(document.result.variables.get(name))
  assert.equal(flag('flag'), 'true')
  assert.equal(flag('on'), 'false')
  const drag = document.beginPointMove(1)
  drag.move({ x: -1, y: 0 })
  assert.equal(flag('flag'), 'true')
  assert.equal(flag('on'), 'true')
  drag.move({ x: -2, y: 0 })
  assert.equal(flag('flag'), 'false')
  assert.equal(flag('on'), 'false')
  drag.cancel()
  assert.deepEqual(document.snapshot(), before)
  assert.equal(flag('flag'), 'true')
})
