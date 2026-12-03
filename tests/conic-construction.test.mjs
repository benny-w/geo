/* Tests five-point conics, both curve representations, and dependency/error recovery. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram, parseProgram, evaluateProgram } = await import(moduleUrl('src/language/program.ts'))
const { pointAt } = await import(moduleUrl('src/geometry/parameterization.ts'))
const { conicPaths } = await import(moduleUrl('src/geometry/conics.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))

const ellipse = [[5, 0], [-5, 0], [0, 3], [0, -3], [3, 2.4]]
const call = points => `Conic(${points.map(([x, y]) => `(${x},${y})`).join(',')})`

function curve(points) {
  const source = call(points)
  const result = runProgram(source)
  assert.deepEqual(result.errors, [], source)
  assert.deepEqual(result.graphs.map(graph => graph.row), [1])
  return result.lineValues.get(1)
}

function onConic(q, { x, y }) {
  const terms = [q.a * x * x, q.b * x * y, q.c * y * y, q.d * x, q.e * y, q.f]
  assert.ok(terms.every(Number.isFinite))
  assert.ok(Math.abs(terms.reduce((sum, term) => sum + term, 0)) <=
    1e-9 * Math.max(1, ...terms.map(Math.abs)), JSON.stringify({ q, x, y }))
}

function sameConic(actual, expected) {
  const values = Object.values(actual)
  const index = expected.findIndex(value => Math.abs(value) === Math.max(...expected.map(Math.abs)))
  for (let i = 0; i < 6; i++) {
    assert.ok(Math.abs(values[i] / values[index] - expected[i] / expected[index]) < 1e-9,
      JSON.stringify({ actual, expected }))
  }
}

test('Conic constructs ellipses, parabolas, hyperbolas, circles, and line pairs in any input order', () => {
  for (const [points, expected, frameKind] of [
    [ellipse, [1 / 25, 0, 1 / 9, 0, 0, -1], 'conic'],
    [[[-2, 4], [-1, 1], [0, 0], [1, 1], [2, 4]], [1, 0, 0, 0, -1, 0], 'conic'],
    [[[-2, -0.5], [-1, -1], [0.5, 2], [1, 1], [2, 0.5]], [0, 1, 0, 0, 0, -1], 'conic'],
    [[[1, 0], [-1, 0], [1.25, 0.75], [1.25, -0.75], [-1.25, 0.75]], [1, 0, -1, 0, 0, -1], 'conic'],
    [[[0, 0], [2, 0], [1, 1], [1, -1], [0.4, 0.8]], [1, 0, 1, -2, 0, 0], 'conic'],
    [[[0, 0], [1, 0], [2, 0], [0, 1], [0, 2]], [0, 1, 0, 0, 0, 0], 'crossing'],
    [[[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 1]], [1, 0, 0, 0, 0, -1], 'parallel'],
  ]) {
    for (const order of [[0, 1, 2, 3, 4], [4, 3, 2, 1, 0], [2, 4, 1, 3, 0]]) {
      const value = curve(order.map(index => points[index]))
      assert.equal(value.kind, 'curve')
      assert.equal(value.equation.kind, 'conic')
      sameConic(value.equation.conic, expected)
      assert.equal(value.parameterization.kind, frameKind)
      for (const [x, y] of points) onConic(value.equation.conic, { x, y })
      const branches = frameKind === 'conic' ? [1] : [-1, 1]
      for (const branch of branches) for (const t of [-2, -0.5, 0.75, 2]) {
        onConic(value.equation.conic, pointAt(value.parameterization, { value: t, branch }))
      }
      assert.ok(conicPaths(value.equation.conic, { left: -10, right: 10, bottom: -10, top: 10 }, 0.01).length)
    }
  }
})

test('Conic retains a rotated ellipse across coordinate scales and translations', () => {
  for (const [ox, oy, scale] of [[0, 0, 1], [3, -4, 2], [1e6, -1e6, 100], [0, 0, 1e-100], [0, 0, 1e50]]) {
    const points = ellipse.map(([x, y]) => [ox + scale * (0.6 * x - 0.8 * y), oy + scale * (0.8 * x + 0.6 * y)])
    const value = curve(points)
    const frame = value.parameterization
    assert.equal(frame.kind, 'conic')
    for (const t of [-2, -0.5, 0.75, 2]) {
      const point = pointAt(frame, { value: t })
      const dx = (point.x - ox) / scale, dy = (point.y - oy) / scale
      const x = 0.6 * dx + 0.8 * dy, y = -0.8 * dx + 0.6 * dy
      assert.ok(Math.abs(x * x / 25 + y * y / 9 - 1) < 1e-7)
    }
    const paths = conicPaths(value.equation.conic, {
      left: ox - 10 * scale, right: ox + 10 * scale, bottom: oy - 10 * scale, top: oy + 10 * scale,
    }, scale * 0.01)
    assert.equal(paths.length, 1)
    assert.equal(paths[0].kind, 'ellipse')
    assert.ok(Math.abs((paths[0].center.x - ox) / scale) < 1e-7)
    assert.ok(Math.abs((paths[0].center.y - oy) / scale) < 1e-7)
    assert.ok(Math.abs(paths[0].rx / scale - 5) < 1e-7 || Math.abs(paths[0].ry / scale - 5) < 1e-7)
  }
})

test('Conic accepts point expressions and lists, displays only results, and tracks dependencies', () => {
  const result = runProgram('A=(5,0)\nB=(-5,0)\nC=(0,3)\nD=(0,-3)\nE=(3,2.4)\n' +
    'w=[Conic(A,B,C,D,E)]\ng=w[0]\nh=g\nPoint(Conic(A,B,C,D,E))')
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 3, 4, 5, 7, 8, 9])
  assert.strictEqual(result.variables.get('h'), result.variables.get('g'))
  assert.deepEqual(result.dependencyGraph.references.get(6), new Set(['A', 'B', 'C', 'D', 'E']))
  assert.deepEqual(result.dependencyGraph.dependencies.get(6), new Set([1, 2, 3, 4, 5]))
  onConic(result.variables.get('g').equation.conic, result.lineValues.get(9).point)
  assert.deepEqual(runProgram('Conic=2').errors, [{ row: 1, kind: 'syntax', message: "'Conic' is reserved." }])
})

test('Conic rejects invalid arguments and ambiguous points with row-local errors', () => {
  const argumentError = 'Conic() expects five point arguments.'
  const ambiguityError = 'Conic() requires five points that determine a unique conic.'
  const badCalls = [
    ['Conic()', argumentError], ['Conic((0,0))', argumentError],
    ['Conic((0,0),(1,1),(2,2),(3,3))', argumentError],
    ['Conic((0,0),(1,1),(2,2),(3,3),(4,4),(5,5))', argumentError],
    ['Conic(1,(1,0),(0,1),(1,1),(2,3))', argumentError],
    ['Conic((0,0),(1,0),(0,1),(1,1),Graph("x=0"))', argumentError],
    ['Conic((0,0),(1,0),(0,1),(1,1),[])', argumentError],
    [call([[0, 0], [1, 0], [0, 1], [1, 1], [0, 0]]), ambiguityError],
    [call([[0, 0], [1, 1], [2, 2], [3, 3], [0, 1]]), ambiguityError],
    [call([[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]]), ambiguityError],
    ['Conic((0,0),(1,0),(0,1),(1,1),missing)', "Undefined variable 'missing'."],
  ]
  for (const [expression, message] of badCalls) {
    const result = runProgram(`g=${expression}\nh=g\nGraph("y=0")`)
    assert.deepEqual(result.errors, [
      { row: 1, kind: 'value', message },
      { row: 2, kind: 'value', message: "Variable 'g' is unavailable because its definition failed." },
    ], expression)
    assert.deepEqual(result.graphs.map(graph => graph.row), [3])
  }
})

test('prepared Conic calls update after input movement and recover from ambiguity', () => {
  const program = parseProgram('A=(0,0)\nB=(1,0)\nC=(0,1)\nD=(1,1)\nE=Point()\ng=Conic(A,B,C,D,E)\nh=g\nPoint(g)\nGraph("y=2")')
  for (const point of [{ x: 2, y: 3 }, { x: 0, y: 0 }, { x: 2, y: 0 }, { x: -1, y: -2 }]) {
    const result = evaluateProgram(program, new Map([[5, point]]))
    if (point.x === 0 && point.y === 0) {
      assert.deepEqual(result.errors.map(error => error.row), [6, 7, 8])
      assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 3, 4, 5, 9])
    } else {
      assert.deepEqual(result.errors, [])
      const value = result.variables.get('g')
      assert.strictEqual(result.variables.get('h'), value)
      for (const p of [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }, point]) {
        onConic(value.equation.conic, p)
      }
      onConic(value.equation.conic, result.lineValues.get(8).point)
    }
  }
})

test('points on Conic retain their parameter through input dragging, errors, and recovery', () => {
  const document = createDocument('A=(5,0)\nB=(-5,0)\nC=(0,3)\nD=(0,-3)\nE=(3,2.4)\ng=Conic(A,B,C,D,E)\nP=Point(g)\nQ=P')
  assert.ok(document.beginPointMove(8).move({ x: 4, y: 2 }))
  const original = document.result.variables.get('P').point
  const saved = document.snapshot().named.get('P').parameters
  assert.ok(document.beginPointMove(5).move({ x: 4, y: 2 }))
  assert.deepEqual(document.result.errors, [])
  assert.equal(document.snapshot().named.get('P').parameters, saved)
  onConic(document.result.variables.get('g').equation.conic, document.result.variables.get('P').point)
  assert.ok(document.beginPointMove(5).move({ x: 5, y: 0 }))
  assert.deepEqual(document.result.errors.map(error => error.row), [6, 7, 8])
  assert.ok(document.beginPointMove(5).move({ x: 3, y: 2.4 }))
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.result.variables.get('P').point, original)
  assert.equal(document.snapshot().named.get('P').parameters, saved)
})
