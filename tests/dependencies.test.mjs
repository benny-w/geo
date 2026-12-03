/*
 * Tests source references, dependency links, failure cases, cycles, and fresh graphs.
 * sorted() converts row sets to sorted arrays; test callbacks assert links and
 * transitive dependents for numeric values, points, curves, and aliases.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram, parseProgram, evaluateProgram } = await import(moduleUrl('src/language/program.ts'))
const { getDependentRows } = await import(moduleUrl('src/language/dependencies.ts'))
const sorted = values => [...values].sort((a, b) => a - b)

test('dependencies connect numeric values, points, graph equations, aliases, and standalone rows', () => {
  const result = runProgram('r=2\nP=(r,4)\nQ=P\ng=Graph("(x-Q.x)^2+(y-P.y)^2=r^2")\nh=g\nQ.x+r\n\nindependent=7')
  assert.deepEqual(result.errors, [])
  const graph = result.dependencyGraph
  assert.deepEqual(graph.references.get(4), new Set(['Q', 'P', 'r']))
  assert.deepEqual(graph.dependencies.get(4), new Set([3, 2, 1]))
  assert.deepEqual(graph.dependents.get(1), new Set([2, 4, 6]))
  assert.deepEqual(graph.definitions.get('g'), new Set([4]))
  assert.deepEqual(graph.dependencies.get(5), new Set([4]))
  assert.deepEqual(graph.dependencies.get(6), new Set([3, 1]))
  assert.deepEqual(sorted(getDependentRows(graph, [1])), [2, 3, 4, 5, 6])
  assert.deepEqual(sorted(getDependentRows(graph, [2, 3])), [4, 5, 6])
  assert.deepEqual(getDependentRows(graph, [8]), new Set())
  assert.ok(!graph.references.has(7))
})

test('references traverse arithmetic and calls without treating function or coordinate names as variables', () => {
  const result = runProgram('a=2\nb=3\nP=(a,b)\n-sqrt(a^2+b^2)\nGraph("xy+2x*y+sqrt(a)+P.x+P.y=a²+b")\nPoint()\n"ignored"')
  const graph = result.dependencyGraph
  assert.deepEqual(graph.references.get(4), new Set(['a', 'b']))
  assert.deepEqual(graph.references.get(5), new Set(['a', 'P', 'b']))
  assert.deepEqual(graph.dependencies.get(5), new Set([1, 3, 2]))
  assert.deepEqual(graph.references.get(6), new Set())
  assert.deepEqual(graph.references.get(7), new Set())
})

test('failed and missing definitions retain references even after evaluation short-circuits', () => {
  const result = runProgram('a=1/0\nb=a+missing\nP=(a,b)\nGraph("x=a+missing+P.x")\nvalid=9')
  assert.deepEqual(result.errors.map(error => error.row), [1, 2, 3, 4])
  const graph = result.dependencyGraph
  assert.deepEqual(graph.references.get(2), new Set(['a', 'missing']))
  assert.deepEqual(graph.references.get(4), new Set(['a', 'missing', 'P']))
  assert.ok(!graph.definitions.has('missing'))
  assert.deepEqual(sorted(getDependentRows(graph, [1])), [2, 3, 4])
  assert.equal(result.variables.get('valid').value, 9)
})

test('forward references, self references, and cycles are recorded without changing evaluation order', () => {
  const result = runProgram('a=b\nb=a\nc=c\nd=4')
  assert.deepEqual(result.errors.map(error => error.row), [1, 2, 3])
  assert.match(result.errors[0].message, /Undefined variable 'b'/)
  const graph = result.dependencyGraph
  assert.deepEqual(graph.dependencies.get(1), new Set([2]))
  assert.deepEqual(graph.dependencies.get(2), new Set([1]))
  assert.deepEqual(graph.dependencies.get(3), new Set([3]))
  assert.deepEqual(getDependentRows(graph, [1]), new Set([2]))
  assert.deepEqual(getDependentRows(graph, [3]), new Set())
  assert.deepEqual(getDependentRows(graph, [999]), new Set())
  assert.equal(result.variables.get('d').value, 4)
})

test('duplicate and malformed definitions remain represented without hiding row errors', () => {
  const result = runProgram('a=\na=2\nb=a\nc=Graph("x=")\nd=c\nGraph("y=0")')
  assert.deepEqual(result.errors.map(error => error.row), [1, 2, 3, 4, 5])
  const graph = result.dependencyGraph
  assert.deepEqual(graph.definitions.get('a'), new Set([1, 2]))
  assert.deepEqual(graph.dependencies.get(3), new Set([1, 2]))
  assert.deepEqual(graph.references.get(1), new Set())
  assert.deepEqual(graph.references.get(4), new Set())
  assert.deepEqual(getDependentRows(graph, [4]), new Set([5]))
  assert.deepEqual(result.graphs.map(graph => graph.row), [6])
})

test('each evaluation has a fresh graph and edits remove obsolete edges', () => {
  const parsed = parseProgram('a=2\nb=a+1')
  const first = evaluateProgram(parsed).dependencyGraph
  const second = evaluateProgram(parsed).dependencyGraph
  first.dependents.get(1).clear()
  assert.deepEqual(second.dependents.get(1), new Set([2]))
  const edited = runProgram('a=2\nb=3').dependencyGraph
  assert.deepEqual(edited.dependencies.get(2), new Set())
  assert.deepEqual(edited.dependents.get(1), new Set())
  const empty = runProgram('').dependencyGraph
  assert.equal(empty.references.size, 0)
  assert.equal(empty.definitions.size, 0)
})
