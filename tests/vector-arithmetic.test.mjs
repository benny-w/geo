/* Points double as vectors without changing literal syntax or numeric graph arithmetic. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))

function run(source) {
  const result = runProgram(source)
  assert.deepEqual(result.errors, [], source)
  return result
}

test('the requested point/vector example evaluates and displays C=(9,14)', () => {
  const result = run('A = (2,3)\nB = (3,5)\nC = 3A+B')
  assert.deepEqual(result.variables.get('C').point, { x: 9, y: 14 })
  assert.deepEqual(result.graphs.map(graph => [graph.name, graph.row]), [['A', 1], ['B', 2], ['C', 3]])
  assert.deepEqual([...result.editablePoints], [[1, 1], [2, 2]])
})

test('point arithmetic supports subtraction, both scalar orders, division, signs, and ordinary precedence', () => {
  for (const [expression, expected] of [
    ['A+B', [5, 8]], ['A-B', [-1, -2]], ['B-A', [1, 2]],
    ['3A', [6, 9]], ['A*3', [6, 9]], ['-0.5A', [-1, -1.5]],
    ['A/2', [1, 1.5]], ['-A', [-2, -3]], ['+A', [2, 3]],
    ['3A+B/2', [7.5, 11.5]], ['-2(A-B)', [2, 4]], ['(A+B)/sqrt(4)', [2.5, 4]],
    ['(0,0)-A', [-2, -3]], ['2^3*A', [16, 24]], ['A+(-B)', [-1, -2]],
    ['[(1,2),A][1] + (0.5,1)', [2.5, 4]],
    ['(1e-320,2e-320)/1e-320', [1, 2]],
  ]) {
    const result = run(`A=(2,3)\nB=(3,5)\nC=${expression}\nD=C`)
    assert.deepEqual(result.variables.get('C').point, { x: expected[0], y: expected[1] }, expression)
    assert.strictEqual(result.variables.get('C'), result.variables.get('D'))
    assert.deepEqual([...result.editablePoints], [[1, 1], [2, 2]])
  }
})

test('computed vectors work as points, coordinates, list elements, and constants in graph equations', () => {
  const result = run('A=(2,3)\nB=(3,5)\nC=3A+B\ng=Line(A,C)\nCircle(C,(B-A).x)\nvalues=[C,-C]\nvalues[1]\nGraph("x=(A+B).x")\nC.x+C.y')
  assert.equal(result.lineValues.get(9).value, 23)
  assert.deepEqual(result.lineValues.get(7).point, { x: -9, y: -14 })
  const line = result.lineValues.get(8).equation.line
  assert.equal(line.c / line.a, 5)
  assert.deepEqual(result.dependencyGraph.references.get(3), new Set(['A', 'B']))
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 3, 4, 5, 7, 8])
})

test('unsupported products, mixed sums, invalid scaling, and overflow fail only their dependent rows', () => {
  for (const expression of [
    '(1,2)*(3,4)', '(1,2)/(3,4)', '(1,2)^2', '2/(1,2)', '2^(1,2)',
    '(1,2)+3', '3-(1,2)', '[1,2]*(1,2)', '(1,2)/0', '(1e308,0)*2',
    '(1e308,0)+(1e308,0)', '(1,0)/1e-320',
  ]) {
    const result = runProgram(`bad=${expression}\ndependent=bad\n(7,8)`)
    assert.deepEqual(result.errors.map(error => [error.row, error.kind]), [[1, 'value'], [2, 'value']], expression)
    assert.deepEqual(result.graphs.map(graph => graph.row), [3])
  }
})

test('prepared vector expressions update from free points, recover after value errors, and stay fixed', () => {
  const document = createDocument('A=Point()\nB=(3,5)\nC=3A+B\nD=C\nE=C/ A.x')
  assert.deepEqual(document.result.errors.map(error => error.row), [5])
  assert.equal(document.beginPointMove(3), undefined)
  assert.equal(document.beginPointMove(4), undefined)
  const before = document.snapshot(), dependencies = document.result.dependencyGraph
  const move = document.beginPointMove(1)
  assert.ok(move.move({ x: 2, y: 3 }))
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.result.variables.get('C').point, { x: 9, y: 14 })
  assert.deepEqual(document.result.variables.get('E').point, { x: 4.5, y: 7 })
  assert.strictEqual(document.result.dependencyGraph, dependencies)
  move.cancel()
  assert.deepEqual(document.snapshot(), before)
  assert.deepEqual(document.result.errors.map(error => error.row), [5])
})
