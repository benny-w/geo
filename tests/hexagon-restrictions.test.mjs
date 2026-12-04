/* The reported hexagon exercises excluded solution families and local dragging. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { angleDegrees } = await import(moduleUrl('src/geometry/angles.ts'))
const { jointProjection, jointEvaluationLimit } = await import(moduleUrl('src/geometry/joint-projection.ts'))
const { idleProjection, idleEvaluationLimit } = await import(moduleUrl('src/geometry/idle-projection.ts'))

const source = `A = (-5.784,1.477)
B = (-1.477,1.648)
C = (0.4245,-1.386)
D = (-1.532,-2.891)
E = (-5.84,-3.017)
F = (-7.978,-0.8444)
a1, a2, a3, a4, a5, a6, ap = Polygon(A, B, C, D, E, F)
a=Angle(F,A,B)
b=Angle(A,B,C)
c=Angle(B,C,D)
d=Angle(C,D,E)
e=Angle(D,E,F)
f=Angle(E,F,A)
Restrict(B,AB==DE)
Restrict(F,BC==EF)
Restrict(D,CD==FA)
Restrict(B,a-d==c-f==e-b)
G = Reflect(A,Midpoint(B,F))
H = Reflect(C,Midpoint(B,D))
I = Reflect(E,Midpoint(D,F))
g1, g2, g3, g4, g = Polygon(A, F, G, B)
h1, h2, h3, h4, h = Polygon(B, H, D, C)
i1, i2, i3, i4, i = Polygon(F, I, D, E)
Restrict(B, IsDistinct(G,H))`
const point = (document, name) => document.result.variables.get(name).point
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

function check(document) {
  assert.deepEqual(document.result.errors, [])
  const p = name => point(document, name)
  for (const [a, b, c, d] of [['A', 'B', 'D', 'E'], ['B', 'C', 'E', 'F'], ['C', 'D', 'F', 'A']]) {
    const first = distance(p(a), p(b)), second = distance(p(c), p(d))
    assert.ok(Math.abs(first - second) < 1e-9 * Math.max(1, first, second))
  }
  const [a, b, c, d, e, f] = ['a', 'b', 'c', 'd', 'e', 'f'].map(name => angleDegrees(document.result.variables.get(name)))
  assert.ok(Math.abs((a - d) - (c - f)) < 1e-8)
  assert.ok(Math.abs((c - f) - (e - b)) < 1e-8)
  assert.ok(distance(p('G'), p('H')) > 2e-8)
}

test('the reported hexagon finds a nontrivial solution without moving the unmentioned vertices', () => {
  const document = createDocument(source)
  check(document)
  for (const [name, expected] of [['A', { x: -5.784, y: 1.477 }], ['C', { x: 0.4245, y: -1.386 }], ['E', { x: -5.84, y: -3.017 }]]) {
    assert.deepEqual(point(document, name), expected)
  }
  assert.ok(distance(point(document, 'G'), point(document, 'H')) > 0.01)
  const before = document.snapshot()
  for (const step of document.prepareRestrictions()) void step
  assert.deepEqual(document.snapshot(), before)
  const restored = createDocument(); restored.restore(before); check(restored)
  assert.deepEqual(restored.snapshot(), before)
})

test('the hexagon preserves its conditions through sustained vertex and restricted-point drags', () => {
  const document = createDocument(source), before = document.snapshot()
  for (const [row, name] of [[1, 'A'], [3, 'C'], [5, 'E'], [2, 'B']]) {
    const original = { ...point(document, name) }, drag = document.beginPointMove(row)
    let moved = 0
    for (let i = 0; i < 120; i++) {
      assert.ok(drag.move({ x: original.x + 0.15 * Math.sin(i / 17), y: original.y + 0.15 * Math.sin(i / 23) }))
      check(document)
      if (distance(point(document, name), original) > 0.01) moved++
    }
    assert.ok(moved > 60, `${name} stayed stuck`)
  }
  const restored = createDocument(); restored.restore(document.snapshot()); check(restored)
  document.restore(before); check(document)
  const drag = document.beginPointMove(2)
  drag.move({ x: -1.6, y: 1.1 }); drag.cancel()
  assert.deepEqual(document.snapshot(), before)
})

test('coupled drags can pass close to and through unrelated points without hidden separation constraints', () => {
  for (const exclusion of ['', '\nRestrict(P,IsDistinct(P,R))']) {
    const document = createDocument(`R=(0,0)\nP=(1,0)\nQ=(2,0)\nRestrict(P,P.y==Q.y+0*R.x)\nRestrict(Q,Q.x==P.x+1)${exclusion}`)
    const drag = document.beginPointMove(2)
    for (const x of [1e-4, 1e-6, 1e-7, ...(exclusion ? [] : [0]), -1e-7, -1e-6]) {
      assert.ok(drag.move({ x, y: 0 }))
      assert.deepEqual(document.result.errors, [])
      assert.ok(distance(point(document, 'P'), { x, y: 0 }) < 1e-10)
    }
    if (exclusion) {
      drag.move({ x: 0, y: 0 })
      assert.ok(distance(point(document, 'P'), point(document, 'R')) > 2e-8)
    }
  }
})

test('a dependent circle may shrink to zero when the restrictions permit it', () => {
  const document = createDocument('P=(0,1)\nQ=(1,1)\nc=Circle((0,0),P)\nRestrict(P,P.y==Q.y)\nRestrict(Q,Q.x==P.x+1)')
  const drag = document.beginPointMove(1)
  for (const y of [1e-4, 1e-6, 1e-8, 0, -1e-8, -1e-6]) {
    assert.ok(drag.move({ x: 0, y }))
    assert.deepEqual(document.result.errors, [])
    assert.ok(distance(point(document, 'P'), { x: 0, y }) < 1e-10)
  }
})

test('Boolean exclusions filter numerical roots without acting as derivative walls', () => {
  for (const idle of [false, true]) {
    let calls = 0
    const evaluate = ([x, y]) => {
      calls++
      return { residuals: [
        { value: (x + 1) * (x - 2), relation: 'equal' },
        { value: 1000 * (y - x), relation: 'equal' },
        { value: x > 0 ? 0 : 1, relation: 'equal', strict: true, discrete: true },
      ], value: [x, y] }
    }
    let found
    if (idle) {
      const task = idleProjection(2, evaluate, [])
      let step; do { step = task.next() } while (!step.done)
      found = step.value
    } else found = jointProjection(2, evaluate, [0, 0])
    assert.ok(found)
    assert.ok(Math.abs(found[0] - 2) < 1e-9 && Math.abs(found[1] - 2) < 1e-9)
    assert.ok(calls <= (idle ? idleEvaluationLimit : jointEvaluationLimit))
  }
})
