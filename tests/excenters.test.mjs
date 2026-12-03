/* Vertex-selected excenters/excircles, tangencies, validation, and retained evaluation. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { excenter } = await import(moduleUrl('src/geometry/triangle-centers.ts'))
const { pointAt } = await import(moduleUrl('src/geometry/parameterization.ts'))
const { functionSignatures } = await import(moduleUrl('src/language/signatures.ts'))

const source = 'A=(0,0)\nB=(4,0)\nC=(0,3)\nt=Polygon(A,B,C)'
const vertices = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 3 }]

function near(actual, expected, tolerance = 1e-9) {
  assert.ok(actual && Math.hypot(actual.x - expected.x, actual.y - expected.y) <= tolerance,
    `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}

function expectedExcenter([a, b, c]) {
  const opposite = Math.hypot(b.x - c.x, b.y - c.y)
  const ac = Math.hypot(a.x - c.x, a.y - c.y), ab = Math.hypot(a.x - b.x, a.y - b.y)
  return {
    x: (-opposite * a.x + ac * b.x + ab * c.x) / (-opposite + ac + ab),
    y: (-opposite * a.y + ac * b.y + ab * c.y) / (-opposite + ac + ab),
  }
}

test('each first vertex selects its excenter, independent of winding and world scale', () => {
  for (const triangle of [vertices,
    [{ x: 1, y: 2 }, { x: 5, y: 3 }, { x: -1, y: 2.5 }],
    [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: Math.sqrt(3) }],
  ]) for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
    const ordered = order.map(i => triangle[i]), expected = expectedExcenter(ordered)
    for (const [scale, offset] of [[1, 0], [1e-100, 0], [1e100, 0], [1, 1e6]]) {
      const points = ordered.map(p => ({ x: p.x * scale + offset, y: p.y * scale - offset }))
      const actual = excenter(points)
      near({ x: (actual.x - offset) / scale, y: (actual.y + offset) / scale }, expected)
      const args = points.map(p => `(${p.x},${p.y})`).join(',')
      const result = runProgram(`I=Excenter(${args})\nc=Excircle(${args})`)
      assert.deepEqual(result.errors, [])
      near(result.variables.get('I').point, actual, Math.abs(scale) * 1e-9)
      const circle = result.variables.get('c'), frame = circle.parameterization
      assert.equal(circle.equation.kind, 'conic')
      assert.equal(frame.kind, 'conic')
      assert.equal(frame.eccentricity, 0)
      near(frame.focus, actual, Math.abs(scale) * 1e-9)
      const radius = frame.l / scale
      assert.ok(radius > 0)
      ordered.forEach((p, i) => {
        const q = ordered[(i + 1) % 3]
        const distance = Math.abs((q.x - p.x) * (expected.y - p.y) - (q.y - p.y) * (expected.x - p.x)) /
          Math.hypot(q.x - p.x, q.y - p.y)
        assert.ok(Math.abs(distance - radius) < 1e-9)
      })
      for (const angle of [0, 0.7, Math.PI]) {
        const point = pointAt(frame, { value: angle })
        near({ x: (point.x - offset) / scale, y: (point.y + offset) / scale },
          { x: expected.x + radius * Math.cos(angle), y: expected.y + radius * Math.sin(angle) }, 2e-9)
      }
    }
  }
})

test('polygon and region overloads select every vertex through aliases, lists, and multiple assignment', () => {
  for (const triangle of ['t', 'copy', 'items[0]', 'Region(A,B,C)', 'Polygon(A,B,C)']) {
    for (const [a, b, c, expected] of [['A', 'B', 'C', { x: 6, y: 6 }],
      ['B', 'C', 'A', { x: -2, y: 2 }], ['C', 'A', 'B', { x: 3, y: -3 }]]) {
      const result = runProgram(`${source}\nc,a,b,r=Polygon(A,B,C)\ncopy=r\nitems=[copy,${a}]\nP=items[1]\nI=Excenter(${triangle},P)\nJ=Excenter(${a},${b},${c})\nw=Excircle(${triangle},P)\nv=Excircle(${a},${b},${c})\nK=Excenter(${triangle},Center(${a},${a}))\nalias=I`)
      assert.deepEqual(result.errors, [])
      for (const name of ['I', 'J', 'K']) near(result.variables.get(name).point, expected)
      near(result.variables.get('w').parameterization.focus, expected)
      assert.deepEqual(result.variables.get('w'), result.variables.get('v'))
      assert.equal(result.variables.get('alias'), result.variables.get('I'))
      assert.deepEqual([...result.editablePoints.keys()], [1, 2, 3])
      for (const row of [9, 10, 11, 12, 13, 14]) assert.equal(result.graphs.filter(graph => graph.row === row).length, 1)
    }
  }
})

test('excircles touch the opposite segment and the other two supporting lines only once', () => {
  const result = runProgram(`${source}\nw=Excircle(t,A)\nI=Excenter(t,A)\nhits=[IntersectList(w,Line(A,B)),IntersectList(w,Line(A,C)),IntersectList(w,Segment(B,C))]\nfeet=[Foot(I,Line(A,B)),Foot(I,Line(A,C)),Foot(I,Line(B,C))]\nempty=[IntersectList(w,Segment(A,B)),IntersectList(w,Segment(A,C))]\nr=Radius(w)`)
  assert.deepEqual(result.errors, [])
  const feet = result.variables.get('feet').items
  result.variables.get('hits').items.forEach((list, i) => {
    assert.equal(list.items.length, 1)
    near(list.items[0].point, feet[i].point)
  })
  assert.ok(result.variables.get('empty').items.every(list => list.items.length === 0))
  assert.ok(Math.abs(result.variables.get('r').value - 6) < 1e-10)
})

test('bad overloads, nonvertex selectors, and degenerate triangles fail only dependent rows', () => {
  for (const name of ['Excenter', 'Excircle']) {
    for (const args of ['', 'A', 't', 'A,B', 'A,B,C,A', 't,1', 'A,B,1', '[A,B,C],A',
      'Region(A,B,(4,3),C),A', 'Polygon(A,B,(4,3),C),A', 'A,t', 't,(1,1)', 't,(0.000000000001,0)',
      'A,A,C', 'A,B,(2,0)', 'Region(A,B,(2,0)),A', 'Region(A,A,C),A']) {
      const result = runProgram(`${source}\nw=${name}(${args})\ncopy=w\n42`)
      assert.deepEqual(result.errors.map(error => error.row), [5, 6], `${name}(${args})`)
      assert.ok(result.errors.every(error => error.kind === 'value'))
      assert.ok(result.errors[0].message.startsWith(`${name}()`))
      assert.equal(result.lineValues.get(7).value, 42)
    }
    assert.match(runProgram(`${source}\n${name}(t,(1,1))`).errors[0].message, /vertex/)
    assert.equal(runProgram(`${name}=1`).errors[0].kind, 'syntax')
    assert.deepEqual(functionSignatures(name), [`${name}(<Point>, <Point>, <Point>)`,
      `${name}(<Region>, <Point>)`, `${name}(<Polygon>, <Point>)`])
  }
})

test('excenters and constrained excircle points follow drags, recover, and roll back', () => {
  const document = createDocument(`${source}\nI=Excenter(t,A)\nw=Excircle(t,A)\nJ=Excenter(A,B,C)\nv=Excircle(A,B,C)\ncopy=I\nP=Point(w)`)
  assert.deepEqual(document.result.errors, [])
  for (const row of [5, 6, 7, 8, 9]) assert.equal(document.beginPointMove(row), undefined)
  document.beginPointMove(10).move({ x: 20, y: 6 })
  const before = document.snapshot(), dependencies = document.result.dependencyGraph
  const movement = document.beginPointMove(3)
  movement.move({ x: 0, y: 4 })
  assert.deepEqual(document.result.errors, [])
  assert.equal(document.result.dependencyGraph, dependencies)
  const value = document.result.variables.get('I'), circle = document.result.variables.get('w')
  near(value.point, { x: 4 + 2 * Math.sqrt(2), y: 4 + 2 * Math.sqrt(2) })
  assert.deepEqual(value, document.result.variables.get('J'))
  assert.equal(value, document.result.variables.get('copy'))
  assert.deepEqual(circle, document.result.variables.get('v'))
  near(document.result.variables.get('P').point, { x: 2 * value.point.x, y: value.point.y })
  movement.move({ x: 2, y: 0 })
  assert.deepEqual(document.result.errors.map(error => error.row), [5, 6, 7, 8, 9, 10])
  movement.move({ x: -1, y: 2 })
  assert.deepEqual(document.result.errors, [])
  movement.cancel()
  assert.deepEqual(document.snapshot(), before)
})
