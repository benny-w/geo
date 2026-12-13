/* Distinct diameter circles tangent to a triangle's circumcircle. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const source = `A = (-3.115,3.584)
B = (-5.112, -2.367)
C = (2.957, -2.346)
c, a, b, t = Polygon(A, B, C)
w = Circle(A,B,C)
X_B=Point(Line(A,B))
X_C=Intersect(Line(X_B,BC),AC)

Y_B=Point(Line(A,B))
Y_C=Intersect(Line(Y_B,BC),AC)

xx=Circle(Midpoint(X_B,X_C),X_B)
yy=Circle(Midpoint(Y_B,Y_C),Y_B)

d = Line(A, B)
e = Line(A, C)
Restrict(X_B,IsDistinct(X_B,Y_B) && IsDistinct(X_B,A))
Restrict(X_B,IsTangent(xx,w))
Restrict(Y_B,IsTangent(yy,w))
Restrict(Y_B,AY_B > 0.1 && AY_B > AX_B)
P = Intersect(w, xx, 1)
Q = Intersect(w, yy, 1)
O=Circumcenter(A,B,C)

O_X=Midpoint(X_B,X_C)
O_Y=Midpoint(Y_B,Y_C)
f = Segment(X_B, X_C)
g = Segment(Y_B, Y_C)
h = Segment(A, Q)`
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

function check(document) {
  const result = document.result
  assert.deepEqual(result.errors, [])
  const point = name => result.variables.get(name).point
  assert.ok(distance(point('X_B'), point('A')) > 0.1)
  assert.ok(distance(point('Y_B'), point('A')) > distance(point('X_B'), point('A')) + 0.1)
  const w = result.variables.get('w').parameterization
  for (const [circle, contact] of [['xx', 'P'], ['yy', 'Q']]) {
    const frame = result.variables.get(circle).parameterization, p = point(contact)
    assert.ok(frame.l > 0.1)
    // Verify actual contact independently of predicate residuals and solver scores.
    const centers = distance(frame.focus, w.focus)
    assert.ok(Math.min(Math.abs(centers - frame.l - w.l), Math.abs(centers - Math.abs(frame.l - w.l))) < 1e-8)
    assert.ok(Math.abs(distance(p, frame.focus) - frame.l) < 1e-8)
    assert.ok(Math.abs(distance(p, w.focus) - w.l) < 1e-8)
  }
  for (const score of result.restrictionSatisfaction.values()) assert.ok(score > 99)
}

test('the reported diameter circles find distinct finite contacts on initial load', () => {
  const document = createDocument(source)
  check(document)
  const saved = document.snapshot()
  for (const step of document.prepareRestrictions()) void step
  assert.deepEqual(document.snapshot(), saved)
  const restored = createDocument()
  restored.restore(saved)
  check(restored)
  assert.deepEqual(restored.snapshot(), saved)
})

test('both diameter contacts survive dragging each triangle vertex and cancelled gestures', () => {
  const document = createDocument(source), before = document.snapshot()
  for (const [row, name] of [[1, 'A'], [2, 'B'], [3, 'C']]) {
    const start = document.result.variables.get(name).point
    const drag = document.beginPointMove(row)
    for (let i = 0; i < 100; i++) {
      assert.ok(drag.move({ x: start.x + 2 * Math.sin(i / 12), y: start.y + 1.6 * Math.sin(i / 15) }))
      check(document)
    }
    const after = document.snapshot()
    drag.cancel()
    assert.deepEqual(document.snapshot(), before)
    const restored = createDocument()
    restored.restore(after)
    check(restored)
    assert.deepEqual(restored.snapshot(), after)
  }
})
