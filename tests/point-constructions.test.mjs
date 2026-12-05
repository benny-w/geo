/* Tests midpoint/reflection geometry, diagnostics, dependencies, and fixed outputs. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))

function point(expression) {
  const result = runProgram(expression)
  assert.deepEqual(result.errors, [], expression)
  const value = result.lineValues.get(1)
  assert.equal(value.kind, 'point')
  return value.point
}

function near(actual, expected) {
  assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) < 1e-12,
    `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}

test('Midpoint accepts coincident, reversed, large, and small point coordinates', () => {
  for (const [a, b, expected] of [
    [[1, 2], [5, 8], { x: 3, y: 5 }],
    [[-4, 6], [2, -8], { x: -1, y: -1 }],
    [[3, -2], [3, -2], { x: 3, y: -2 }],
    [[1e308, -1e308], [1e308, -1e308], { x: 1e308, y: -1e308 }],
    [[1e308, 1e308], [-1e308, -1e308], { x: 0, y: 0 }],
    [[5e-324, 5e-324], [5e-324, 5e-324], { x: 5e-324, y: 5e-324 }],
  ]) {
    assert.deepEqual(point(`Midpoint((${a}),(${b}))`), expected)
    assert.deepEqual(point(`Midpoint((${b}),(${a}))`), expected)
  }
})

test('Reflect uses the containing line, regardless of segment endpoints or order', () => {
  for (const [a, b, p, expected] of [
    [[0, 0], [1, 0], [4, 3], { x: 4, y: -3 }],
    [[2, -1], [2, 1], [-7, 4], { x: 11, y: 4 }],
    [[0, 0], [1, 1], [3, 1], { x: 1, y: 3 }],
    [[1, 2], [4, 6], [6, 2], { x: -0.4, y: 6.8 }],
    [[1, 2], [4, 6], [2.5, 4], { x: 2.5, y: 4 }],
  ]) for (const name of ['Line', 'Segment', 'Ray']) for (const [first, second] of [[a, b], [b, a]]) {
    const curve = `${name}((${first}),(${second}))`
    const reflected = point(`Reflect((${p}),${curve})`)
    near(reflected, expected)
    near(point(`Reflect(Reflect((${p}),${curve}),${curve})`), { x: p[0], y: p[1] })
    const middle = point(`Midpoint((${p}),Reflect((${p}),${curve}))`)
    near(middle, point(`Foot((${p}),${curve})`))
  }
  near(point('Reflect((0,0),Graph("x+y=2"))'), { x: 2, y: 2 })
  // Doubling the projection first would overflow despite a finite reflection.
  assert.deepEqual(point('Reflect((1e308,3),Graph("x=1e308"))'), { x: 1e308, y: 3 })
  assert.deepEqual(point('Reflect((9e307,3),Graph("x=1e308"))'), { x: 1.1e308, y: 3 })
})

test('point constructions accept aliases, list elements, and nested calls without displaying intermediates', () => {
  const result = runProgram('A=(1,2)\nB=A\nitems=[B,(5,8),Segment((0,0),(1,0))]\nM=Midpoint(items[0],items[1])\nR=Reflect(M,items[2])\nS=R\nMidpoint(Reflect((0,2),items[2]),(2,0))\nGraph("x=R.x+M.y")')
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.variables.get('M').point, { x: 3, y: 5 })
  assert.deepEqual(result.variables.get('R').point, { x: 3, y: -5 })
  assert.strictEqual(result.variables.get('R'), result.variables.get('S'))
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 4, 5, 6, 7, 8])
  assert.deepEqual([...result.editablePoints.keys()], [1, 2])
  assert.deepEqual(result.dependencyGraph.references.get(5), new Set(['M', 'items']))
  assert.deepEqual(result.lineValues.get(7).point, { x: 1, y: -1 })
})

test('invalid argument counts and types fail locally and the new function names are reserved', () => {
  for (const [name, args, message] of [
    ['Midpoint', ['', '(0,0)', '(0,0),(1,1),(2,2)', '1,(0,0)', '(0,0),[1]',
      '(0,0),Graph("x=0")'], 'Midpoint() expects two points or one arc.'],
    ['Reflect', ['', '(0,0)', '(0,0),Graph("x=0"),1', '1,Graph("x=0")',
      '(0,0),[Graph("x=0")]'],
    'Reflect() expects a point or curve and a point, line, ray, or segment.'],
  ]) {
    for (const arguments_ of args) {
      const result = runProgram(`P=${name}(${arguments_})\nQ=P\n7`)
      assert.deepEqual(result.errors.map(error => error.row), [1, 2], arguments_)
      assert.equal(result.errors[0].message, message)
      assert.equal(result.errors[0].kind, 'value')
      assert.equal(result.lineValues.get(3).value, 7)
      assert.deepEqual(result.graphs, [])
    }
    assert.equal(runProgram(`${name}=1`).errors[0].kind, 'syntax')
  }
  const result = runProgram('Reflect((1e308,0),Graph("x=-1e308"))\n2')
  assert.deepEqual(result.errors.map(error => error.row), [1])
  assert.equal(result.lineValues.get(2).value, 2)
})

test('dragged inputs update fixed construction aliases, recover from invalid axes, and roll back', () => {
  const document = createDocument('A=Point()\nB=(2,0)\nP=(4,3)\ns=Segment(A,B)\nM=Midpoint(A,B)\nR=Reflect(P,s)\nS=R\nN=M\nR.x+M.y')
  assert.deepEqual(document.result.errors, [])
  for (const row of [5, 6, 7, 8]) assert.equal(document.beginPointMove(row), undefined)
  const before = document.snapshot()
  const dependencies = document.result.dependencyGraph
  const movement = document.beginPointMove(1)
  assert.equal(movement.move({ x: 0, y: 2 }), true)
  assert.equal(document.result.dependencyGraph, dependencies)
  near(document.result.variables.get('M').point, { x: 1, y: 1 })
  near(document.result.variables.get('R').point, { x: -1, y: -2 })
  assert.strictEqual(document.result.variables.get('R'), document.result.variables.get('S'))
  assert.equal(movement.move({ x: 2, y: 0 }), true)
  assert.deepEqual(document.result.errors.map(error => error.row), [4, 6, 7, 9])
  near(document.result.variables.get('M').point, { x: 2, y: 0 })
  assert.equal(movement.move({ x: 0, y: 0 }), true)
  assert.deepEqual(document.result.errors, [])
  near(document.result.variables.get('R').point, { x: 4, y: -3 })
  movement.cancel()
  assert.deepEqual(document.snapshot(), before)
  assert.deepEqual(document.result.errors, [])
})
