/* Arc selection, closed endpoints, bounded operations, and retained point inputs. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram, parseProgram, evaluateProgram } = await import(moduleUrl('src/language/program.ts'))
const { closestPoint } = await import(moduleUrl('src/geometry/projection.ts'))
const { pointAt } = await import(moduleUrl('src/geometry/parameterization.ts'))
const { curvePaths } = await import(moduleUrl('src/geometry/curves.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { conditionsHold } = await import(moduleUrl('src/geometry/conditions.ts'))
const names = ['Arc', 'ComplementArc', 'MinorArc', 'MajorArc']
const bounds = { left: -10, right: 10, bottom: -10, top: 10 }
const at = t => ({ x: Math.cos(t), y: Math.sin(t) })
const literal = p => `(${p.x},${p.y})`

function near(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) <= tolerance,
    `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}

function program(source) {
  const result = runProgram(source)
  assert.deepEqual(result.errors, [], source)
  return result
}

test('all arc commands choose the requested side in either orientation and across angle wraparound', () => {
  for (const start of [0, 2.9, -2.9]) for (const sweep of [Math.PI / 2, -Math.PI / 2, 3 * Math.PI / 2, -3 * Math.PI / 2]) {
    const a = at(start), b = at(start + sweep / 2), c = at(start + sweep)
    const complement = sweep - Math.sign(sweep) * 2 * Math.PI
    const expected = [sweep, complement, Math.abs(sweep) < Math.PI ? sweep : complement,
      Math.abs(sweep) > Math.PI ? sweep : complement]
    names.forEach((name, index) => {
      const result = program(`a=${name}(${[a, b, c].map(literal).join(',')})\nalias=a\nCenter(a)\nRadius(a)`)
      const value = result.variables.get('a')
      const [path] = curvePaths(value.equation, bounds, 0.01)
      assert.equal(path.kind, 'arc')
      assert.ok(Math.abs(path.sweep - expected[index]) < 1e-12)
      near(at(path.start + path.sweep / 2), at(start + expected[index] / 2))
      near(closestPoint(value.equation, a), a)
      near(closestPoint(value.equation, c), c)
      assert.strictEqual(result.variables.get('alias'), value)
      assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 3])
      assert.ok(Math.abs(result.lineValues.get(4).value - 1) < 1e-12)
      assert.equal(result.editablePoints.size, 0)
    })
  }
})

test('both selectors choose the complementary semicircle, including rotated and reversed inputs', () => {
  for (const start of [0, 0.8, -2.5]) for (const sign of [-1, 1]) {
    const points = [at(start), at(start + sign * Math.PI / 2), at(start + sign * Math.PI)]
    const result = program(names.map(name => `${name}(${points.map(literal).join(',')})`).join('\n'))
    const sweeps = result.graphs.map(graph => graph.equation.arc.sweep)
    assert.ok(Math.abs(sweeps[0] - sign * Math.PI) < 1e-12)
    for (const sweep of sweeps.slice(1)) assert.ok(Math.abs(sweep + sign * Math.PI) < 1e-12)
  }
})

test('arcs preserve circle frames at small scales and after world offsets', () => {
  for (const [x, y, radius] of [[0, 0, 1e-100], [5, -8, 3], [1e6, -1e6, 100]]) {
    const points = [{ x: x + radius, y }, { x, y: y + radius }, { x: x - radius, y }]
    const value = program(`Arc(${points.map(literal).join(',')})`).lineValues.get(1)
    near(value.equation.arc.center, { x, y }, radius * 1e-10)
    assert.ok(Math.abs(value.equation.arc.radius / radius - 1) < 1e-10)
    near(closestPoint(value.equation, { x, y: y - radius }), points[0], radius * 1e-10)
  }
})

test('arc projection, distances, conditions, and line intersections include endpoints and exclude the missing arc', () => {
  const result = program('A=(1,0)\nB=(0,1)\nC=(-1,0)\na=Arc(A,B,C)\nb=ComplementArc(A,B,C)\n' +
    'ends=IntersectList(a,Line(A,C))\nother=IntersectList(b,Line(A,B))\n' +
    'Distance((0,-2),a)\nIsOn(A,b)\nIsOn(C,b)\nIsOn(B,b)\nIsOn(B,a)')
  const a = result.variables.get('a').equation, b = result.variables.get('b').equation
  near(closestPoint(a, { x: 0.2, y: 2 }), { x: 0.2 / Math.hypot(0.2, 2), y: 2 / Math.hypot(0.2, 2) })
  near(closestPoint(a, { x: 2, y: -2 }), { x: 1, y: 0 })
  near(closestPoint(b, { x: -2, y: 2 }), { x: -1, y: 0 })
  assert.deepEqual(result.variables.get('ends').items, [result.variables.get('A'), result.variables.get('C')])
  assert.deepEqual(result.variables.get('other').items, [result.variables.get('A')])
  assert.ok(Math.abs(result.lineValues.get(8).value - Math.sqrt(5)) < 1e-12)
  assert.deepEqual([9, 10, 11, 12].map(row => conditionsHold(result.lineValues.get(row).residuals)), [true, true, false, true])
  assert.equal(result.isPointOnCurve(result.variables.get('B'), a), true)
  assert.equal(result.isPointOnCurve(result.variables.get('B'), b), false)
})

test('coincident-circle arcs have finite endpoint intersections, disjoint sets, or infinite overlaps', () => {
  const result = program('a=Arc((1,0),(0,1),(-1,0))\nb=ComplementArc((1,0),(0,1),(-1,0))\n' +
    'ends=IntersectList(a,b)\nnone=IntersectList(Arc((1,0),(0.8,0.6),(0,1)),Arc((-1,0),(-0.8,-0.6),(0,-1)))\n' +
    'single=IntersectList(Arc((1,0),(0.8,0.6),(0,1)),Arc((0,1),(-0.8,0.6),(-1,0)))')
  const ends = result.variables.get('ends').items.map(value => value.point)
  assert.equal(ends.length, 2)
  near(ends[0], { x: 1, y: 0 })
  near(ends[1], { x: -1, y: 0 })
  assert.deepEqual(result.variables.get('none').items, [])
  assert.equal(result.variables.get('single').items.length, 1)
  near(result.variables.get('single').items[0].point, { x: 0, y: 1 })
  for (const expression of ['IntersectList(a,a)', 'IntersectList(a,Circle((0,0),1))', 'IntersectList(a,Arc((0,1),(-1,0),(0,-1)))']) {
    const failed = runProgram(`a=Arc((1,0),(0,1),(-1,0))\n${expression}\n(2,3)`)
    assert.deepEqual(failed.errors.map(error => error.row), [2])
    assert.match(failed.errors[0].message, /infinitely many/)
    assert.equal(failed.graphs.at(-1).row, 3)
  }
  for (const circle of ['Circle((0,0),1)', 'Circle((0,1),(0.8,0.6),(1,0))']) {
    const failed = runProgram(`a=Arc((1,0),(0.8,0.6),(0,1))\nb=${circle}\nIntersectList(a,b)\nIntersectList(b,a)\nTangentList(a,b)`)
    assert.deepEqual(failed.errors.map(error => error.row), [3, 4, 5])
    assert.ok(failed.errors.every(error => /infinitely many/.test(error.message)))
  }
})

test('transforms and reflections preserve arc bounds and frame parameters through aliases and lists', () => {
  const result = program('a=Arc((1,0),(0,1),(-1,0))\nb=Translate(Rotate(a,90,(0,0)),(3,4))\n' +
    'c=Reflect(b,Line((0,0),(1,0)))\nd=Reflect(a,(0,0))\nitems=[a,b,c,d]\nitems[2]')
  const expected = [{ x: 0, y: 1 }, { x: 2, y: 4 }, { x: 2, y: -4 }, { x: 0, y: -1 }]
  for (const [index, name] of ['a', 'b', 'c', 'd'].entries()) {
    const curve = result.variables.get(name), arc = curve.equation.arc
    near(closestPoint(curve.equation, expected[index]), expected[index])
    near(pointAt(curve.parameterization, { value: Math.PI / 2 }), expected[index])
    const [path] = curvePaths(curve.equation, bounds, 0.01)
    near({ x: path.center.x + path.radius * Math.cos(path.start + path.sweep / 2),
      y: path.center.y + path.radius * Math.sin(path.start + path.sweep / 2) }, expected[index])
    assert.equal(Math.sign(arc.sweep), name === 'c' ? -1 : 1)
  }
  assert.strictEqual(result.lineValues.get(6), result.variables.get('c'))
})

test('tangents retain only contacts on the arc, including endpoints and complementary common contacts', () => {
  const result = program('a=Arc((1,0),(0,1),(-1,0))\nb=ComplementArc((1,0),(0,1),(-1,0))\n' +
    'upper=TangentList((0,2),a)\nlower=TangentList((0,2),b)\nendpoint=TangentList((1,0),b)\n' +
    'excluded=TangentList((0,-1),a)\ncommon=TangentList(a,b)\n' +
    'separate=TangentList(Arc((1,0),(0.8,0.6),(0,1)),Arc((-1,0),(-0.8,-0.6),(0,-1)))\n' +
    'other=TangentList(a,Circle((4,0),1))')
  for (const [name, count] of [['upper', 2], ['lower', 0], ['endpoint', 1], ['excluded', 0], ['common', 2], ['separate', 0], ['other', 2]]) {
    assert.equal(result.variables.get(name).items.length, count, name)
  }
})

test('arc-constrained dragging clamps to endpoints, retains angles through input changes, and rolls back', () => {
  const source = 'A=(1,0)\nB=(0,1)\nC=(-1,0)\na=Arc(A,B,C)\nP=Point(a)\nQ=P'
  const document = createDocument(source)
  const move = document.beginPointMove(6)
  assert.equal(move.constrained, true)
  assert.equal(move.move({ x: 2, y: -2 }), true)
  near(document.result.variables.get('P').point, { x: 1, y: 0 })
  assert.equal(move.move({ x: 0, y: 3 }), true)
  near(document.result.variables.get('P').point, { x: 0, y: 1 })
  const parameters = document.snapshot().named.get('P').parameters
  const dependencies = document.result.dependencyGraph
  const change = document.beginPointMove(2)
  assert.ok(change.move({ x: 0, y: -1 }))
  near(document.result.variables.get('P').point, { x: 1, y: 0 })
  assert.strictEqual(document.snapshot().named.get('P').parameters, parameters)
  assert.strictEqual(document.result.dependencyGraph, dependencies)
  change.cancel()
  near(document.result.variables.get('P').point, { x: 0, y: 1 })
  const before = document.snapshot(), cancel = document.beginPointMove(5)
  cancel.move({ x: -3, y: -2 })
  cancel.cancel()
  assert.deepEqual(document.snapshot(), before)
  document.restore(before)
  assert.deepEqual(document.result.errors, [])
  near(document.result.variables.get('P').point, { x: 0, y: 1 })
})

test('invalid arc arguments are row-local and prepared calls recover when points move', () => {
  for (const name of names) {
    for (const args of ['', '(0,0),(1,0)', '(0,0),(1,0),(0,1),(1,1)', '(0,0),2,(0,1)', 'Circle((0,0),1),(1,0),(0,1)']) {
      const result = runProgram(`a=${name}(${args})\nb=a\n(2,3)`)
      assert.deepEqual(result.errors.map(error => error.row), [1, 2])
      assert.equal(result.errors[0].message, `${name}() expects three point arguments.`)
      assert.deepEqual(result.graphs.map(graph => graph.row), [3])
    }
    assert.match(runProgram(`${name}=2`).errors[0].message, /reserved/)
    const lines = parseProgram(`A=(1,0)\nB=Point()\nC=(-1,0)\na=${name}(A,B,C)\nb=a\n(2,3)`)
    for (const point of [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }]) {
      const result = evaluateProgram(lines, new Map([[2, point]]))
      if (!point.y) {
        assert.deepEqual(result.errors.map(error => error.row), [4, 5])
        assert.equal(result.errors[0].message, `${name}() requires three distinct noncollinear points.`)
      } else {
        assert.deepEqual(result.errors, [])
        assert.strictEqual(result.variables.get('a'), result.variables.get('b'))
      }
      assert.equal(result.graphs.at(-1).row, 6)
    }
  }
})
