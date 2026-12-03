/* Equal-power geometry, circle inputs, diagnostics, and prepared drag behavior. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { pointAt } = await import(moduleUrl('src/geometry/parameterization.ts'))

function near(a, b, tolerance = 1e-10) {
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) <= tolerance, JSON.stringify({ a, b }))
}

function power(point, center, radius) {
  return (point.x - center.x) ** 2 + (point.y - center.y) ** 2 - radius ** 2
}

test('radical axes cover intersecting, disjoint, tangent, nested, and point circles', () => {
  for (const [x, r1, r2, axisX] of [[4, 1, 1, 2], [4, 1, 3, 1], [2, 1, 1, 1],
    [2, 1, 3, -1], [1, 1, 4, -7], [4, 0, 0, 2], [2, 0, 1, 0.75]]) {
    for (const reverse of [false, true]) {
      const circles = [`Circle((0,0),${r1})`, `Circle((${x},0),${r2})`]
      if (reverse) circles.reverse()
      const result = runProgram(`RadicalAxis(${circles.join(',')})`)
      assert.deepEqual(result.errors, [])
      assert.deepEqual(result.graphs.map(graph => graph.row), [1])
      const axis = result.lineValues.get(1)
      assert.equal(axis.equation.kind, 'line')
      assert.equal(axis.equation.inequality, undefined)
      assert.equal(axis.parameterization.kind, 'line')
      for (const value of [-2, 0, 3]) {
        const point = pointAt(axis.parameterization, { value })
        assert.ok(Math.abs(point.x - axisX) < 1e-10)
        assert.ok(Math.abs(power(point, { x: 0, y: 0 }, r1) - power(point, { x, y: 0 }, r2)) < 1e-10)
        const { a, b, c } = axis.equation.line
        assert.ok(Math.abs(a * point.x + b * point.y - c) < 1e-10)
      }
    }
  }
})

test('radical centers lie on all three radical axes for every circle order', () => {
  const circles = ['Circle((0,0),1)', 'Circle((4,0),3)', 'Circle((0,3),2)']
  for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
    const result = runProgram(`a=${circles[0]}\nb=${circles[1]}\nc=${circles[2]}\nR=RadicalCenter(${order.map(i => ['a', 'b', 'c'][i])})\naxes=[RadicalAxis(a,b),RadicalAxis(b,c),RadicalAxis(c,a)]\ncopy=R`)
    assert.deepEqual(result.errors, [])
    const point = result.variables.get('R').point
    near(point, { x: 1, y: 1 })
    for (const axis of result.variables.get('axes').items) {
      const { a, b, c } = axis.equation.line
      assert.ok(Math.abs(a * point.x + b * point.y - c) < 1e-10)
    }
    assert.equal(result.variables.get('R'), result.variables.get('copy'))
    assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 3, 4, 6])
    assert.equal(result.editablePoints.size, 0)
  }
  const result = runProgram('RadicalCenter(Circle((0,0),0),Circle((4,0),0),Circle((0,3),0))')
  assert.deepEqual(result.errors, [])
  near(result.lineValues.get(1).point, { x: 2, y: 1.5 })
})

test('every mixture of point and circle inputs agrees with explicit zero-radius circles', () => {
  const points = ['(0,0)', '(4,0)', '(0,3)']
  const circles = ['Circle((0,0),1)', 'Circle((4,0),3)', 'Circle((0,3),2)']
  for (const [name, count] of [['RadicalAxis', 2], ['RadicalCenter', 3]]) {
    for (let mask = 0; mask < 2 ** count; mask++) {
      const args = points.slice(0, count).map((point, i) => mask & (1 << i) ? point : circles[i])
      const explicit = points.slice(0, count).map((point, i) => mask & (1 << i) ? `Circle(${point},0)` : circles[i])
      const result = runProgram(`actual=${name}(${args})\nexpected=${name}(${explicit})`)
      assert.deepEqual(result.errors, [], `${name}(${args})`)
      assert.deepEqual(result.variables.get('actual'), result.variables.get('expected'))
      assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2])
      assert.equal(result.editablePoints.size, 0)
    }
  }
})

test('point inputs produce perpendicular bisectors and circumcenters, including computed points', () => {
  const result = runProgram('A=(0,0)\nB=(4,0)\nC=(0,3)\ncopy=A\nitems=[copy,B,C]\ng=RadicalAxis(items[0],items[1])\nR=RadicalCenter(items[0],items[1],items[2])\nO=Circumcenter(A,B,C)\nh=RadicalAxis(Midpoint(A,B),C)')
  assert.deepEqual(result.errors, [])
  near(result.variables.get('R').point, { x: 2, y: 1.5 })
  near(result.variables.get('R').point, result.variables.get('O').point)
  for (const value of [-2, 0, 3]) {
    const point = pointAt(result.variables.get('g').parameterization, { value })
    assert.equal(point.x, 2)
    const computed = pointAt(result.variables.get('h').parameterization, { value })
    assert.ok(Math.abs(power(computed, { x: 2, y: 0 }, 0) - power(computed, { x: 0, y: 3 }, 0)) < 1e-10)
  }
  assert.deepEqual([...result.editablePoints.keys()], [1, 2, 3, 4])
})

test('nearly equal large radii retain the radical-axis offset without squaring cancellation', () => {
  const result = runProgram('RadicalAxis(Circle((100000000,0),100000001),Circle((100000002,0),100000000))')
  assert.deepEqual(result.errors, [])
  const axis = result.lineValues.get(1)
  near(axis.parameterization.origin, { x: 150000001.25, y: 0 })
  assert.equal(axis.equation.line.c, 150000001.25)
})

test('radical constructions preserve equal power across rotations, scales, and large translations', () => {
  for (const scale of [1e-100, 1, 1e100]) for (const offset of [0, 1e6 * scale]) {
    const result = runProgram(`a=Circle((${offset},${-offset}),${scale})\nb=Circle((${offset},${4 * scale - offset}),${3 * scale})\nc=Circle((${offset - 3 * scale},${-offset}),${2 * scale})\ng=RadicalAxis(a,b)\nR=RadicalCenter(a,b,c)`)
    assert.deepEqual(result.errors, [])
    const point = result.variables.get('R').point
    near({ x: (point.x - offset) / scale, y: (point.y + offset) / scale }, { x: -1, y: 1 }, 1e-8)
    const axis = result.variables.get('g')
    for (const value of [-scale, 0, scale]) {
      const p = pointAt(axis.parameterization, { value })
      assert.ok(Math.abs((p.y + offset) / scale - 1) < 1e-8)
    }
  }
})

test('radical commands accept graph circles, circumcircles, incircles, reflections, and list aliases', () => {
  for (const second of ['Graph("-2*((x-4)^2+y^2-9)=0")', 'Circle((7,0),(4,3),(1,0))',
    'Reflect(Circle((-4,0),3),(0,0))']) {
    const result = runProgram(`a=Incircle((0,0),(4,0),(0,3))\nb=${second}\ncopy=b\nitems=[a,copy,Circle((0,3),2)]\ng=RadicalAxis(items[0],items[1])\nR=RadicalCenter(items[0],items[1],items[2])\nexpected=Intersect(RadicalAxis(a,b),RadicalAxis(a,items[2]))`)
    assert.deepEqual(result.errors, [], second)
    near(result.variables.get('R').point, result.variables.get('expected').point)
    assert.equal(result.graphs.filter(graph => graph.row === 5).length, 1)
    assert.equal(result.graphs.filter(graph => graph.row === 7).length, 1)
  }
})

test('invalid circle inputs and nonunique radical outputs fail locally', () => {
  const circle = 'Circle((0,0),1)'
  for (const [name, arguments_, message] of [
    ['RadicalAxis', ['', circle, `${circle},${circle},${circle}`, `1,${circle}`, `${circle},Graph("x=0")`,
      `${circle},Graph("x^2/4+y^2=1")`, `${circle},Graph("x^2+y^2=-1")`, `${circle},[${circle}]`],
    'RadicalAxis() expects two circle or point arguments.'],
    ['RadicalCenter', ['', circle, `${circle},${circle}`, `${circle},${circle},${circle},${circle}`,
      `${circle},${circle},1`, `${circle},${circle},Graph("y=x^2")`],
    'RadicalCenter() expects three circle or point arguments.'],
  ]) {
    for (const args of arguments_) {
      const result = runProgram(`a=${name}(${args})\nb=a\n42`)
      assert.deepEqual(result.errors.map(error => error.row), [1, 2], args)
      assert.equal(result.errors[0].message, message)
      assert.equal(result.lineValues.get(3).value, 42)
      assert.deepEqual(result.graphs, [])
    }
    assert.equal(runProgram(`${name}=1`).errors[0].kind, 'syntax')
  }
  for (const expression of [
    `RadicalAxis(${circle},${circle})`, `RadicalAxis(${circle},Circle((0,0),2))`,
    `RadicalCenter(${circle},${circle},Circle((0,3),2))`,
    `RadicalCenter(${circle},Circle((0,0),2),Circle((0,3),2))`,
    `RadicalCenter(${circle},Circle((2,0),1),Circle((4,0),1))`,
    `RadicalCenter(${circle},Circle((2,0),sqrt(5)),Circle((4,0),sqrt(17)))`,
    'RadicalAxis((0,0),(0,0))', `RadicalAxis((0,0),${circle})`,
    'RadicalCenter((0,0),(2,0),(4,0))', 'RadicalCenter((0,0),(0,0),(0,3))',
  ]) {
    const result = runProgram(`a=${expression}\nb=a\n42`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2], expression)
    assert.match(result.errors[0].message, /no unique finite radical/)
    assert.equal(result.lineValues.get(3).value, 42)
  }
})

test('mixed point inputs follow drags and recover from coincidence without making outputs editable', () => {
  const document = createDocument('A=Point()\nB=(4,0)\nC=(0,3)\ncopy=A\nitems=[copy,B,Circle(C,2)]\ng=RadicalAxis(items[0],items[1])\nR=RadicalCenter(items[0],items[1],items[2])\nalias=R\nP=Point(g)')
  assert.deepEqual(document.result.errors, [])
  near(document.result.variables.get('R').point, { x: 2, y: 5 / 6 })
  assert.equal(document.beginPointMove(7), undefined)
  assert.equal(document.beginTranslation([6]), undefined)
  document.beginPointMove(9).move({ x: 2, y: 2 })
  const before = document.snapshot(), dependencies = document.result.dependencyGraph
  const movement = document.beginPointMove(2)
  movement.move({ x: 6, y: 0 })
  assert.equal(document.result.dependencyGraph, dependencies)
  near(document.result.variables.get('R').point, { x: 3, y: 5 / 6 })
  near(document.result.variables.get('P').point, { x: 3, y: 2 })
  assert.equal(document.result.variables.get('R'), document.result.variables.get('alias'))
  movement.move({ x: 0, y: 0 })
  assert.deepEqual(document.result.errors.map(error => error.row), [6, 7, 8, 9])
  movement.move({ x: 6, y: 0 })
  assert.deepEqual(document.result.errors, [])
  movement.cancel()
  assert.deepEqual(document.snapshot(), before)
})

test('radical axes and centers update through dragging, invalidity, and constrained point rollback', () => {
  const document = createDocument('A=(0,0)\nB=(4,0)\na=Circle(A,1)\nb=Circle(B,3)\nc=Circle((0,3),2)\ng=RadicalAxis(a,b)\nR=RadicalCenter(a,b,c)\ncopy=R\nP=Point(g)')
  assert.deepEqual(document.result.errors, [])
  near(document.result.variables.get('R').point, { x: 1, y: 1 })
  assert.equal(document.beginPointMove(7), undefined)
  assert.equal(document.beginTranslation([6]), undefined)
  document.beginPointMove(9).move({ x: 1, y: 2 })
  const before = document.snapshot(), dependencies = document.result.dependencyGraph
  const movement = document.beginPointMove(2)
  movement.move({ x: 6, y: 0 })
  assert.equal(document.result.dependencyGraph, dependencies)
  near(document.result.variables.get('R').point, { x: 7 / 3, y: 1 })
  near(document.result.variables.get('P').point, { x: 7 / 3, y: 2 })
  assert.equal(document.result.variables.get('R'), document.result.variables.get('copy'))
  movement.move({ x: 0, y: 0 })
  assert.deepEqual(document.result.errors.map(error => error.row), [6, 7, 8, 9])
  movement.move({ x: 6, y: 0 })
  assert.deepEqual(document.result.errors, [])
  movement.cancel()
  assert.deepEqual(document.snapshot(), before)
})
