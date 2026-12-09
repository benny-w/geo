/* Regression coverage for line constructions, fixed feet, and prepared reevaluation. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram, parseProgram, evaluateProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))

function value(source) {
  const result = runProgram(source)
  assert.deepEqual(result.errors, [], source)
  return result.lineValues.get(1)
}

function near(actual, expected, tolerance = 1e-12) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`)
}

function onLine(line, point) {
  near(line.a * point.x + line.b * point.y, line.c,
    1e-12 * Math.max(1, Math.abs(line.c), Math.abs(point.x), Math.abs(point.y)))
}

test('parallel and perpendicular constructions accept lines and segments and return infinite lines', () => {
  for (const [first, second] of [
    [[1, 2], [4, 6]], [[2, -3], [2, 5]], [[-2, 3], [5, 3]],
    [[0, 0], [1e-100, 2e-100]],
  ]) for (const constructor of ['Line', 'Segment', 'Ray']) {
    const curve = `${constructor}((${first}),(${second}))`
    const original = value(curve).equation.line
    for (const name of ['ParallelLine', 'Line', 'PerpendicularLine']) {
      const equation = value(`${name}((8,-5),${curve})`).equation
      assert.equal(equation.kind, 'line')
      assert.equal(equation.inequality, undefined)
      onLine(equation.line, { x: 8, y: -5 })
      const { a, b } = equation.line
      if (name === 'PerpendicularLine') near(a * original.a + b * original.b, 0)
      else near(a * original.b - b * original.a, 0)
    }
  }
  const result = runProgram('s=[Segment((0,0),(1,0))]\na=s[0]\np=ParallelLine((0,2),a)\nq=p\nIntersectList(q,Graph("x=8"))')
  assert.deepEqual(result.errors, [])
  assert.strictEqual(result.variables.get('p'), result.variables.get('q'))
  assert.deepEqual(result.lineValues.get(5).items[0].point, { x: 8, y: 2 })
  assert.deepEqual(value('Line((3,4),Graph("2x+3y=1"))').equation,
    value('ParallelLine((3,4),Graph("2x+3y=1"))').equation)
})

test('Foot projects onto the containing infinite line, including outside segment bounds', () => {
  for (const [curve, point, expected] of [
    ['Segment((0,0),(1,0))', [4, 3], [4, 0]],
    ['Segment((2,-1),(2,1))', [-7, 4], [2, 4]],
    ['Line((1,2),(4,6))', [6, 2], [2.8, 4.4]],
    ['Graph("2x+3y=6")', [0, 0], [12 / 13, 18 / 13]],
    ['Graph("x+y=2")', [1, 1], [1, 1]],
  ]) {
    const foot = value(`Foot((${point}),${curve})`)
    assert.equal(foot.kind, 'point')
    near(foot.point.x, expected[0])
    near(foot.point.y, expected[1])
    const line = value(curve).equation.line
    onLine(line, foot.point)
    near((point[0] - foot.point.x) * line.b - (point[1] - foot.point.y) * line.a, 0)
  }
  const result = runProgram('F=Foot((4,3),Segment((0,0),(1,0)))\nG=F\nF.x+G.y\nGraph("x=F.x")')
  assert.deepEqual(result.errors, [])
  assert.deepEqual([...result.editablePoints], [])
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 4])
  assert.equal(result.variables.get('G'), result.variables.get('F'))
  assert.equal(result.lineValues.get(3).value, 4)
})

test('three-point Foot agrees with an explicit line, follows inputs, and recovers from coincident endpoints', () => {
  for (const [p, a, b] of [
    [[4,3], [0,0], [1,0]], [[-7,4], [2,-1], [2,1]],
    [[6,2], [1,2], [4,6]], [[1,1], [0,0], [2,2]],
    [[1,2], [0,0], [1e-100,2e-100]],
  ]) for (const [first, second] of [[a,b], [b,a]]) {
    assert.deepEqual(value(`Foot((${p}),(${first}),(${second}))`),
      value(`Foot((${p}),Line((${first}),(${second})))`))
  }
  const source = 'P=(4,3)\nA=(0,0)\nB=(1,0)\nF=Foot(P,A,B)\nG=F\nE=Foot(P,Line(A,B))'
  const document = createDocument(source)
  const snapshot = document.snapshot()
  assert.equal(document.beginPointMove(4), undefined)
  assert.equal(document.beginPointMove(5), undefined)
  assert.deepEqual(document.result.dependencyGraph.references.get(4), new Set(['P','A','B']))
  for (const [row, position] of [[1,{x:6,y:4}], [2,{x:0,y:2}], [3,{x:2,y:3}]]) {
    const movement = document.beginPointMove(row)
    movement.move(position)
    assert.deepEqual(document.result.errors, [])
    assert.deepEqual(document.result.variables.get('F'), document.result.variables.get('E'))
    assert.equal(document.result.variables.get('G'), document.result.variables.get('F'))
    movement.cancel()
    assert.deepEqual(document.snapshot(), snapshot)
  }
  const movement = document.beginPointMove(3)
  movement.move({x:0,y:0})
  assert.deepEqual(document.result.errors.map(error => error.row), [4,5,6])
  movement.move({x:0,y:1})
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.result.variables.get('F').point, {x:0,y:3})
  movement.cancel()
  assert.deepEqual(document.snapshot(), snapshot)
})

test('perpendicular bisectors pass through the midpoint and give equal distances', () => {
  for (const [a, b] of [
    [[1, 2], [5, 6]], [[-4, 2], [6, 2]], [[2, -4], [2, 6]],
    [[0, 0], [2e-100, 0]], [[1e100, 2e100], [3e100, 4e100]],
  ]) for (const [first, second] of [[a, b], [b, a]]) {
    const line = value(`PerpendicularBisector((${first}),(${second}))`).equation.line
    const midpoint = { x: first[0] / 2 + second[0] / 2, y: first[1] / 2 + second[1] / 2 }
    onLine(line, midpoint)
    const direction = { x: -line.b, y: line.a }
    const dx = second[0] - first[0], dy = second[1] - first[1]
    near((direction.x * dx + direction.y * dy) / Math.hypot(dx, dy), 0)
    const point = { x: midpoint.x + direction.x, y: midpoint.y + direction.y }
    const d1 = Math.hypot(point.x - first[0], point.y - first[1])
    const d2 = Math.hypot(point.x - second[0], point.y - second[1])
    near(d1 / d2, 1)
  }
})

test('perpendicular bisectors retain tiny midpoint coordinates in their construction frame', () => {
  const bisector = value('PerpendicularBisector((0,5e-324),(2,5e-324))')
  assert.deepEqual(bisector.parameterization.origin, { x: 1, y: 5e-324 })
  assert.deepEqual(bisector.parameterization.direction, { x: -0, y: 2 })
})

test('AngleBisector uses normalized rays and the internal bisector through the middle point', () => {
  for (const [a, b, c, direction] of [
    [[8, 0], [0, 0], [0, 1], [1, 1]],
    [[-8, 0], [0, 0], [0, 1], [-1, 1]],
    [[2, 8], [2, 3], [7, 3], [1, 1]],
    [[1, 1], [0, 0], [-1, 1], [0, 1]],
    [[1, 0], [0, 0], [-1, 0], [0, 1]],
    [[1, 0], [0, 0], [2, 0], [1, 0]],
    [[1, 0], [0, 0], [1, 0], [1, 0]],
    [[1e-100, 0], [0, 0], [0, 1e-100], [1, 1]],
    [[1e308, 1e308], [0, 0], [-1e308, 1e308], [0, 1]],
    [[1, 0], [0, 0], [-1, 1e-20], [5e-21, 1]],
  ]) for (const [first, third] of [[a, c], [c, a]]) {
    const line = value(`AngleBisector((${first}),(${b}),(${third}))`).equation.line
    onLine(line, { x: b[0], y: b[1] })
    near(line.a * direction[0] + line.b * direction[1], 0)
  }
  // Unequal arm lengths must not bias the bisector toward either endpoint.
  const line = value('AngleBisector((100,0),(0,0),(-3,4))').equation.line
  near(line.a + 2 * line.b, 0)
})

test('construction argument and degeneracy errors are row-local with dependent failures', () => {
  const cases = [
    ['PerpendicularBisector((1,2),(1,2))', 'Line() requires two distinct points.'],
    ['AngleBisector((0,0),(0,0),(1,1))', 'AngleBisector() requires A and C to differ from B.'],
    ['AngleBisector((1,1),(0,0),(0,0))', 'AngleBisector() requires A and C to differ from B.'],
    ['Line((0,0),Circle((0,0),1))', 'Line() expects two points or a point and a line, ray, or segment.'],
    ['Foot((1,2),(0,0),(0,0))', 'Line() requires two distinct points.'],
  ]
  for (const name of ['ParallelLine', 'PerpendicularLine', 'Foot']) {
    const message = name === 'Foot' ? 'Foot() expects a point and a line, ray, or segment, or three points.' :
      `${name}() expects a point and a line, ray, or segment.`
    for (const args of ['', '(0,0)', '(0,0),Graph("x=0"),1', '1,Graph("x=0")',
      '(0,0),(1,1)', '(0,0),Circle((0,0),1)', 'Graph("x=0"),(0,0)']) cases.push([`${name}(${args})`, message])
  }
  for (const args of ['1,(0,0),(1,0)', '(0,0),1,(1,0)', '(0,0),(1,0),1', '(0,0),(1,0),(2,0),(3,0)']) {
    cases.push([`Foot(${args})`, 'Foot() expects a point and a line, ray, or segment, or three points.'])
  }
  for (const [name, count] of [['PerpendicularBisector', 'two'], ['AngleBisector', 'three'], ['ExternalAngleBisector', 'three']]) {
    for (const args of ['', '(0,0)', '(0,0),1', '(0,0),(1,1),1', '(0,0),(1,1),(2,2),(3,3)']) {
      cases.push([`${name}(${args})`, `${name}() expects ${count} point arguments.`])
    }
  }
  for (const [call, message] of cases) {
    const result = runProgram(`g=${call}\nh=g\nGraph("y=0")`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2], call)
    assert.equal(result.errors[0].kind, 'value')
    assert.equal(result.errors[0].message, message, call)
    assert.deepEqual(result.graphs.map(graph => graph.row), [3])
  }
  for (const name of ['PerpendicularLine', 'ParallelLine', 'Foot', 'PerpendicularBisector', 'AngleBisector', 'ExternalAngleBisector']) {
    assert.equal(runProgram(`${name}=1`).errors[0].kind, 'syntax')
  }
  for (const name of ['parallelLine', 'PARALLELLINE', 'pArAlLeLlInE']) {
    assert.equal(runProgram(`${name}()`).errors[0].message, 'ParallelLine() expects a point and a line, ray, or segment.')
  }
  for (const name of ['constructor', '__proto__', 'toString', 'unknownLine']) {
    assert.equal(runProgram(`${name}()`).errors[0].message, `Unknown function '${name}'.`)
  }
})

test('prepared constructions follow point moves, recover from degeneracy, and keep Foot aliases fixed', () => {
  const source = 'A=Point()\nB=(2,0)\ns=Segment(A,B)\nPerpendicularLine(B,s)\nParallelLine(B,s)\nLine(B,s)\nF=Foot((4,3),s)\nG=F\nPerpendicularBisector(A,B)\nAngleBisector(A,B,(2,2))\nF.x'
  const prepared = parseProgram(source)
  const expressions = prepared.map(line => line.statement.expression)
  for (const point of [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 2 }]) {
    const result = evaluateProgram(prepared, new Map([[1, point]]))
    if (point.x === 2) assert.deepEqual(result.errors.map(error => error.row), [3, 4, 5, 6, 7, 8, 9, 10, 11])
    else {
      assert.deepEqual(result.errors, [])
      near(result.variables.get('F').point.y, point.y === 0 ? 0 : 0.5)
      near(result.variables.get('F').point.x, point.y === 0 ? 4 : 1.5)
      onLine(result.lineValues.get(9).equation.line, { x: (point.x + 2) / 2, y: point.y / 2 })
    }
    assert.deepEqual([...result.editablePoints.keys()], [1, 2])
    assert.deepEqual(prepared.map(line => line.statement.expression), expressions)
  }
  const document = createDocument(source)
  assert.equal(document.beginPointMove(7), undefined)
  assert.equal(document.beginPointMove(8), undefined)
  const dependencies = document.result.dependencyGraph
  assert.deepEqual(dependencies.references.get(10), new Set(['A', 'B']))
  const movement = document.beginPointMove(1)
  assert.equal(movement.move({ x: 0, y: 2 }), true)
  assert.equal(document.result.dependencyGraph, dependencies)
  near(document.result.variables.get('F').point.x, 1.5)
  movement.cancel()
  near(document.result.variables.get('F').point.x, 4)
})

test('external angle bisectors use normalized arms, include the vertex, and stay perpendicular to internal bisectors', () => {
  for (const [a, b, c, direction] of [
    [[8,0], [0,0], [0,1], [-1,1]],
    [[2,8], [2,3], [7,3], [-1,1]],
    [[1,0], [0,0], [-3,4], [-2,1]],
    [[1,0], [0,0], [-1,0], [1,0]],
    [[1,0], [0,0], [2,0], [0,1]],
    [[1,0], [0,0], [-1,1e-20], [1,-5e-21]],
    [[1e308,1e308], [0,0], [-1e308,1e308], [1,0]],
    [[1e-100,0], [0,0], [0,1e-100], [-1,1]],
  ]) for (const [first, third] of [[a,c], [c,a]]) {
    const args = `(${first}),(${b}),(${third})`
    const external = value(`ExternalAngleBisector(${args})`), internal = value(`AngleBisector(${args})`)
    onLine(external.equation.line, { x: b[0], y: b[1] })
    near(external.equation.line.a * direction[0] + external.equation.line.b * direction[1], 0)
    const u = external.parameterization.direction, v = internal.parameterization.direction
    near(u.x * v.x + u.y * v.y, 0)
    near(Math.hypot(u.x, u.y), 1)
    assert.deepEqual(external.parameterization.origin, { x: b[0], y: b[1] })
  }
})

test('external bisectors retain vertex incidence through aliases and recover after a degenerate drag', () => {
  const document = createDocument('A=(2,0)\nB=(0,0)\nC=(0,2)\ng=ExternalAngleBisector(A,B,C)\nh=g\nP=Point(h)\nIntersectList(h,Line(B,A))')
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.result.lineValues.get(7).items.map(item => item.point), [{ x: 0, y: 0 }])
  const incident = runProgram('A=(2,0)\nB=(0,0)\nC=(0,2)\ng=ExternalAngleBisector(A,B,C)\nh=g\nk=Line(B,A)')
  assert.equal(incident.intersections(incident.variables.get('h'), incident.variables.get('k')).trivialCount, 1)
  const initial = document.result.variables.get('g').parameterization.direction
  document.beginPointMove(1).move({ x: 0, y: 0 })
  assert.deepEqual(document.result.errors.map(error => error.row), [4,5,6,7])
  assert.equal(document.result.errors[0].message, 'ExternalAngleBisector() requires A and C to differ from B.')
  document.beginPointMove(1).move({ x: -2, y: 0 })
  assert.deepEqual(document.result.errors, [])
  const next = document.result.variables.get('g').parameterization.direction
  near(initial.x * next.x + initial.y * next.y, 0)
})
