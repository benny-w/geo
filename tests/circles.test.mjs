/* Tests Circle construction, collinear fallback, row errors, and point reevaluation. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram, parseProgram, evaluateProgram } = await import(moduleUrl('src/language/program.ts'))
const { conicPaths } = await import(moduleUrl('src/geometry/conics.ts'))
const { clipLine } = await import(moduleUrl('src/geometry/lines.ts'))
const bounds = { left: -30, right: 30, bottom: -30, top: 30 }

test('Circle accepts a center and numeric radius or a point on the circumference', () => {
  const result = runProgram('P=(2,-3)\nQ=(5,1)\nr=sqrt(9+16)\ng=Circle(P,r)\nh=g\nCircle(P,Q)\nCircle((2,-3),2+3)')
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 4, 5, 6, 7])
  assert.strictEqual(result.variables.get('h'), result.variables.get('g'))
  assert.deepEqual(result.dependencyGraph.references.get(4), new Set(['P', 'r']))
  assert.deepEqual(result.dependencyGraph.references.get(6), new Set(['P', 'Q']))
  for (const row of [4, 5, 6, 7]) {
    const value = result.lineValues.get(row)
    assert.equal(value.kind, 'curve')
    assert.equal(value.equation.kind, 'conic')
    const path = conicPaths(value.equation.conic, bounds, 0.01)[0]
    assert.equal(path.kind, 'ellipse')
    assert.deepEqual(path.center, { x: 2, y: -3 })
    assert.equal(path.rx, 5)
    assert.equal(path.ry, 5)
  }
})

test('zero-radius Circle results are curves rendered as a point', () => {
  for (const source of ['Circle((2,3),0)', 'Circle((2,3),(2,3))', 'Circle(Point(),Point())']) {
    const result = runProgram(source)
    assert.deepEqual(result.errors, [])
    assert.equal(result.lineValues.get(1).kind, 'curve')
    const paths = conicPaths(result.graphs[0].equation.conic, bounds, 0.01)
    assert.deepEqual(paths, [{ kind: 'point', point: source.includes('Point()') ? { x: 0, y: 0 } : { x: 2, y: 3 } }])
    assert.equal(result.editablePoints.size, 0)
  }
})

test('two-argument Circle calls reevaluate centers, circumference points, and radius errors', () => {
  const lines = parseProgram('P=Point()\nQ=(3,4)\ng=Circle(P,Q)\nh=Circle(Q,P.x)\na=h\nGraph("x=0")')
  for (const point of [{ x: 1, y: 2 }, { x: -1, y: 0 }, { x: 3, y: 4 }, { x: 2, y: 1 }]) {
    const result = evaluateProgram(lines, new Map([[1, point]]))
    const path = conicPaths(result.variables.get('g').equation.conic, bounds, 0.01)[0]
    if (point.x === 3 && point.y === 4) {
      assert.deepEqual(path, { kind: 'point', point })
    } else {
      assert.deepEqual(path.center, point)
      assert.ok(Math.abs(path.rx - Math.hypot(3 - point.x, 4 - point.y)) < 1e-12)
    }
    if (point.x < 0) {
      assert.deepEqual(result.errors.map(error => error.row), [4, 5])
      assert.equal(result.errors[0].message, 'Circle() requires a nonnegative radius.')
      assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 3, 6])
    } else {
      assert.deepEqual(result.errors, [])
      const radiusPath = conicPaths(result.variables.get('h').equation.conic, bounds, 0.01)[0]
      assert.deepEqual(radiusPath.center, { x: 3, y: 4 })
      assert.equal(radiusPath.rx, point.x)
      assert.strictEqual(result.variables.get('a'), result.variables.get('h'))
    }
  }
})

test('Circle draws the circumcircle through inline points regardless of order and scale', () => {
  for (const [x, y, radius] of [[0, 0, 1], [3, -4, 5], [0, 0, 1e-100], [1e6, -1e6, 100]]) {
    const points = [`(${x + radius},${y})`, `(${x},${y + radius})`, `(${x - radius},${y})`]
    for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
      const source = `Circle(${order.map(index => points[index]).join(',')})`
      const result = runProgram(source)
      assert.deepEqual(result.errors, [], source)
      assert.deepEqual(result.graphs.map(graph => graph.row), [1])
      const equation = result.graphs[0].equation
      assert.equal(equation.kind, 'conic')
      const path = conicPaths(equation.conic, bounds, 0.01)[0]
      assert.equal(path.kind, 'ellipse')
      assert.ok(Math.abs(path.center.x - x) <= 1e-9 * Math.max(1, Math.abs(x)))
      assert.ok(Math.abs(path.center.y - y) <= 1e-9 * Math.max(1, Math.abs(y)))
      assert.ok(Math.abs(path.rx / radius - 1) < 1e-7, source)
      assert.ok(Math.abs(path.ry / radius - 1) < 1e-7, source)
    }
  }
  assert.equal(runProgram('Circle((0,0),(1,0),(2,1e-12))').graphs[0].equation.kind, 'conic')
})

test('Circle returns an infinite line for distinct horizontal, vertical, and oblique collinear points', () => {
  for (const points of [
    [[1, 4], [3, 4], [-2, 4]],
    [[2, 1], [2, -3], [2, 5]],
    [[1, 3], [2, 5], [4, 9]],
  ]) {
    const result = runProgram(`Circle(${points.map(([x, y]) => `(${x},${y})`).join(',')})`)
    assert.deepEqual(result.errors, [])
    const equation = result.graphs[0].equation
    assert.equal(equation.kind, 'line')
    const { a, b, c } = equation.line
    for (const [x, y] of points) assert.ok(Math.abs(a * x + b * y - c) < 1e-12)
    const endpoints = clipLine(equation.line, bounds)
    assert.equal(endpoints.length, 2)
    for (const point of endpoints) assert.ok(Math.abs(point.x) === 30 || Math.abs(point.y) === 30)
  }
})

test('Circle validates arguments and rejects every coincident pair with a dedicated row error', () => {
  const argumentError = 'Circle() expects a point and a radius, two points, or three points.'
  const coincidenceError = 'Circle() requires three distinct points.'
  for (const [expression, message] of [
    ['Circle()', argumentError], ['Circle((0,0))', argumentError],
    ['Circle(2,3)', argumentError], ['Circle((0,0),Graph("x=0"))', argumentError],
    ['Circle((0,0),-1)', 'Circle() requires a nonnegative radius.'],
    ['Circle((0,0),(1,0),(0,1),(1,1))', argumentError],
    ['Circle(1,(1,0),(0,1))', argumentError],
    ['Circle((0,0),Graph("x=0"),(0,1))', argumentError],
    ['Circle((0,0),(1,0),2)', argumentError],
    ['Circle((0,0),(0,0),(1,0))', coincidenceError],
    ['Circle((0,0),(1,0),(0,0))', coincidenceError],
    ['Circle((1,0),(0,0),(0,0))', coincidenceError],
    ['Circle(Point(),Point(),Point())', coincidenceError],
    ['Circle((0,0),(1,0),missing)', "Undefined variable 'missing'."],
  ]) {
    const result = runProgram(`g=${expression}\nh=g\nGraph("y=0")`)
    assert.deepEqual(result.errors, [
      { row: 1, kind: 'value', message },
      { row: 2, kind: 'value', message: "Variable 'g' is unavailable because its definition failed." },
    ], expression)
    assert.deepEqual(result.graphs.map(graph => graph.row), [3], expression)
  }
  assert.deepEqual(runProgram('Circle=2').errors, [{ row: 1, kind: 'syntax', message: "'Circle' is reserved." }])
})

test('prepared Circle calls and aliases update between circles, lines, and errors as points move', () => {
  const lines = parseProgram('A=(0,0)\nB=(2,0)\nC=Point()\nD=C\ng=Circle(A,B,D)\nh=g\nGraph("y=1")')
  for (const [point, kind] of [
    [{ x: 0, y: 2 }, 'conic'], [{ x: 3, y: 0 }, 'line'],
    [{ x: 2, y: 0 }, 'error'], [{ x: 0, y: -2 }, 'conic'],
  ]) {
    const result = evaluateProgram(lines, new Map([[3, point]]))
    assert.deepEqual(result.dependencyGraph.references.get(5), new Set(['A', 'B', 'D']))
    assert.deepEqual(result.dependencyGraph.dependencies.get(5), new Set([1, 2, 4]))
    if (kind === 'error') {
      assert.deepEqual(result.errors.map(error => error.row), [5, 6])
      assert.equal(result.errors[0].message, 'Circle() requires three distinct points.')
      assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 3, 4, 7])
    } else {
      assert.deepEqual(result.errors, [])
      const equation = result.variables.get('g').equation
      assert.equal(equation.kind, kind)
      assert.strictEqual(result.variables.get('h'), result.variables.get('g'))
      assert.strictEqual(result.graphs.find(graph => graph.row === 5).equation, equation)
      if (kind === 'conic') {
        const path = conicPaths(equation.conic, bounds, 0.01)[0]
        for (const p of [{ x: 0, y: 0 }, { x: 2, y: 0 }, point]) {
          assert.ok(Math.abs(Math.hypot(p.x - path.center.x, p.y - path.center.y) - path.rx) < 1e-12)
        }
      }
    }
  }
})

test('Circumcircle matches three-point Circle, including collinear fallback and prepared reevaluation', () => {
  const lines = parseProgram('A=(0,0)\nB=(4,0)\nC=Point()\nc=Circumcircle(A,B,C)\nd=Circle(A,B,C)\nP=Point(c)')
  for (const point of [{ x: 0, y: 3 }, { x: 2, y: 0 }, { x: 1, y: 4 }]) {
    const result = evaluateProgram(lines, new Map([[3, point]]))
    assert.deepEqual(result.errors, [])
    assert.deepEqual(result.variables.get('c'), result.variables.get('d'))
    assert.deepEqual(result.variables.get('C').point, point)
    assert.equal(result.variables.get('P').kind, 'point')
    assert.deepEqual(result.dependencyGraph.references.get(4), new Set(['A', 'B', 'C']))
  }
  const lowercase = runProgram('circumcircle((0,0),(4,0),(0,3))')
  assert.deepEqual(lowercase.errors, [])
  assert.deepEqual(lowercase.graphs[0].equation, runProgram('Circle((0,0),(4,0),(0,3))').graphs[0].equation)
})

test('Circumcircle requires exactly three points and recovers errors by source row', () => {
  for (const call of ['Circumcircle()', 'Circumcircle((0,0),(1,0))', 'Circumcircle((0,0),(1,0),2)',
    'Circumcircle((0,0),(1,0),(0,1),(2,2))', 'Circumcircle((0,0),(0,0),(0,1))']) {
    const result = runProgram(`c=${call}\nP=Point(c)\nQ=(3,4)`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2], call)
    assert.deepEqual(result.variables.get('Q').point, { x: 3, y: 4 })
  }
})
