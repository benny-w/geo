/* Predicates preserve Boolean truth while providing numerical correction guidance. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { conditionsHold } = await import(moduleUrl('src/geometry/conditions.ts'))
const { formatValue } = await import(moduleUrl('src/utils/format-value.ts'))
const point = (document, name) => document.result.variables.get(name).point
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

const source = `A = (-5.388, -1.184)
B = (-3.753, 4.349)
C = (3.122, -1.282)
c, a, b, t = Polygon(A, B, C)
M = Center(b)
P = Point(c)
Q = Point(a)
Restrict(Q, IsCyclic(B, P, M, Q))
Restrict(P, IsCyclic(B, P, M, Q))`

function checkCyclic(document) {
  assert.deepEqual(document.result.errors, [])
  const [b, p, m, q] = ['B', 'P', 'M', 'Q'].map(name => point(document, name))
  const points = [b, p, m, q], scale = Math.max(...points.map(v => distance(v, b)))
  for (const [i, a] of points.entries()) for (const c of points.slice(i + 1)) assert.ok(distance(a, c) > 2e-8 * scale)
  // Recover the actual finite circle through B,P,M and independently check Q.
  const u = { x: p.x - b.x, y: p.y - b.y }, v = { x: m.x - b.x, y: m.y - b.y }
  const cross = u.x * v.y - u.y * v.x
  assert.ok(Math.abs(cross) > 1e-12 * scale * scale)
  const a = u.x * u.x + u.y * u.y, c = v.x * v.x + v.y * v.y
  const center = { x: b.x + (a * v.y - c * u.y) / (2 * cross), y: b.y + (c * u.x - a * v.x) / (2 * cross) }
  assert.ok(Math.abs(distance(q, center) - distance(b, center)) < 1e-8 * Math.max(1, scale))
}

test('the cyclic triangle avoids repeated vertex roots and recovers through endpoint gestures and restore', () => {
  const document = createDocument(source)
  checkCyclic(document)
  const original = document.snapshot()
  for (const row of [6, 7]) {
    const drag = document.beginPointMove(row), start = { ...point(document, row === 6 ? 'P' : 'Q') }
    for (let i = 0; i < 120; i++) {
      const b = point(document, 'B'), fraction = i < 60 ? i / 59 : (119 - i) / 59
      assert.ok(drag.move({ x: start.x + fraction * (b.x - start.x), y: start.y + fraction * (b.y - start.y) }))
      checkCyclic(document)
    }
    assert.ok(distance(point(document, row === 6 ? 'P' : 'Q'), point(document, 'B')) > 0.1)
    drag.cancel()
    assert.deepEqual(document.snapshot(), original)
  }
  const atVertex = { x: -3.753, y: 4.349, parameters: [{ kind: 'line', value: 1 }] }
  const atOtherVertex = { ...atVertex, parameters: [{ kind: 'line', value: 0 }] }
  document.restore({ ...original, named: new Map([...original.named, ['P', atVertex], ['Q', atOtherVertex]]),
    byLine: new Map([...original.byLine, [6, atVertex], [7, atOtherVertex]]) })
  for (const step of document.prepareRestrictions()) void step
  checkCyclic(document)
  for (const name of ['A', 'B', 'C']) assert.deepEqual(point(document, name), point(createDocument(source), name))
})

test('cyclicity excludes repeated and collinear inputs, supports tiny circles, and permits ordinary coincidences', () => {
  for (const [expression, expected] of [
    ['IsCyclic((1,0),(0,1),(-1,0),(1,0))', false],
    ['IsCyclic((0,0),(1,0),(2,0),(3,0))', false],
    ['IsCyclic((0,0),(0,0),(0,0),(0,0))', false],
    ['IsCyclic((1e-20,0),(0,1e-20),(-1e-20,0),(0,-1e-20))', true],
  ]) {
    const result = runProgram(expression)
    assert.deepEqual(result.errors, [])
    assert.equal(conditionsHold(result.lineValues.get(1).residuals), expected)
    assert.equal(formatValue(result.lineValues.get(1)), String(expected))
  }
  const document = createDocument('A=(0,0)\nB=(1,0)')
  document.beginPointMove(2).move({ x: 0, y: 0 })
  assert.deepEqual(point(document, 'A'), point(document, 'B'))
})

test('cyclicity remains accurate near coincidence in every input order', () => {
  const points = [[1, 0], [Math.cos(1e-7), Math.sin(1e-7)], [0, 1], [-1, 0]]
  const permutations = values => values.length ? values.flatMap((v, i) =>
    permutations(values.filter((_, j) => j !== i)).map(tail => [v, ...tail])) : [[]]
  for (const permutation of permutations(points)) {
    const args = permutation.map(([x, y]) => `(${x},${y})`).join(',')
    const result = runProgram(`IsCyclic(${args})`)
    assert.deepEqual(result.errors, [])
    assert.equal(formatValue(result.lineValues.get(1)), 'true')
  }
  assert.equal(formatValue(runProgram('IsCyclic((1,0),(1.00000001,0.0000001),(0,1),(-1,0))').lineValues.get(1)), 'false')
})

const predicates = [
  ['IsSeparated(P,(0,2),Graph("y=0"))', '(0,1)'],
  ['IsCoincident(P,(2,0))', '(0,0)'],
  ['IsIntersecting(Segment(P,P+(1,0)),Segment((3,-1),(3,1)))', '(0,0)'],
  ['IsPerpendicular(Line((0,0),P+(1,1)),Graph("y=0"))', '(0,0)'],
  ['IsTangent(Circle(P,1),Circle((3,0),1))', '(0,0)'],
  ['IsDistinct(P,(0,0))', '(0,0)'],
  ['IsContained(P,Circle((0,0),1))', '(2,0)'],
  ['IsParallel(Line((0,0),P+(1,1)),Graph("y=0"))', '(0,0)'],
  ['IsCollinear((0,0),P,(0,1))', '(1,1)'],
  ['IsCyclic((0,0),(2,0),(0,2),P)', '(3,3)'],
  ['IsOn(P,Graph("y=x^2"))', '(1,0)'],
  ['IsConcurrent(Graph("x=0"),Graph("y=0"),Line(P,P+(1,1)))', '(1,0)'],
  ['IsConvex((0,0),(4,0),P,(0,4))', '(1,1)'],
  ['!IsConvex((0,0),(4,0),P,(0,4))', '(3,3)'],
  ['P.x!=0', '(0,0)'],
]
for (const [expression, initial] of predicates) test(`${expression} supplies changing numerical feedback`, () => {
  const document = createDocument(`P=${initial}\nflag=${expression}`)
  assert.deepEqual(document.result.errors, [])
  const before = document.result.variables.get('flag').residuals.map(r => r.value)
  const p = point(document, 'P')
  document.beginPointMove(1).move({ x: p.x + 0.1, y: p.y + 0.037 })
  assert.deepEqual(document.result.errors, [])
  const after = document.result.variables.get('flag').residuals.map(r => r.value)
  assert.ok(after.every(Number.isFinite))
  assert.ok(after.some((value, i) => Math.abs(value - before[i]) > 1e-8))
})

test('convexity, its complement, distinctness, and its complement solve from false starting conditions', () => {
  for (const [condition, start] of [
    ['IsConvex((0,0),(4,0),P,(0,4))', '(1,1)'],
    ['!IsConvex((0,0),(4,0),P,(0,4))', '(3,3)'],
    ['IsDistinct(P,(0,0))', '(0,0)'],
    ['!IsDistinct(P,(0,0))', '(0.1,0.2)'],
    ['P.x!=0', '(0,0)'],
    ['!(P.x>=0 && P.y>=0)', '(1,1)'],
    ['IsConcurrent(Graph("y=0"),Graph("2y=0"),Line(P,P+(1,0)))', '(0,3)'],
  ]) {
    const document = createDocument(`P=${start}\nRestrict(P,${condition})\nflag=${condition}`)
    assert.deepEqual(document.result.errors, [], condition)
    assert.equal(formatValue(document.result.variables.get('flag')), 'true', condition)
    const before = document.snapshot(), drag = document.beginPointMove(1)
    drag.move({ x: -2, y: 3 })
    assert.deepEqual(document.result.errors, [], condition)
    assert.equal(formatValue(document.result.variables.get('flag')), 'true', condition)
    drag.cancel(); assert.deepEqual(document.snapshot(), before)
  }
})

test('general conic tangency has a changing guide before finite contacts exist, retaining the exact gate', () => {
  const document = createDocument('P=(0,3)\na=Graph("x^2/4+y^2=1")\nb=Circle(P,1)\nflag=IsTangent(a,b)')
  const before = document.result.variables.get('flag').residuals[0].value
  assert.equal(formatValue(document.result.variables.get('flag')), 'false')
  document.beginPointMove(1).move({ x: 0, y: 2.8 })
  assert.notEqual(document.result.variables.get('flag').residuals[0].value, before)
  assert.equal(formatValue(document.result.variables.get('flag')), 'false')
  document.updateSource(document.source.replace('flag=IsTangent(a,b)', 'Restrict(P,IsTangent(a,b))\nflag=IsTangent(a,b)'))
  for (const step of document.prepareRestrictions()) void step
  assert.deepEqual(document.result.errors, [])
  assert.equal(formatValue(document.result.variables.get('flag')), 'true')
  assert.ok(Math.abs(point(document, 'P').y - 2) < 1e-5)
  const coincident = runProgram('a=Graph("x^2/4+y^2=1")\nIsTangent(a,a)')
  assert.equal(formatValue(coincident.lineValues.get(2)), 'false')
})
