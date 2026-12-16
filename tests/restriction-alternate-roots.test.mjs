import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))

const source = `A = (7.236,27.41)
B = (2, -7.474)
C = (31.7,-8.429)
c, a, b, t = Polygon(A, B, C)
X_B=Point(Line(A,B))
Y_B=Point(Line(A,B))
X_C=Intersect(Line(X_B,(B C)),(A C))
Y_C=Intersect(Line(Y_B,(B C)),(A C))
w=Circle(A,B,C)
w_X=Circle(Midpoint(X_B,X_C),X_B)
w_Y=Circle(Midpoint(Y_B,Y_C),Y_B)
Restrict(X_B,IsDistinct(X_B,A))
Restrict(X_B,IsTangent(w_X,w))
Restrict(Y_B,IsDistinct(X_B,Y_B))
Restrict(Y_B,IsDistinct(Y_B,A))
Restrict(Y_B,IsTangent(w_Y,w))
Restrict(X_B,(A X_B) < (A Y_B))
d = Line(A, B)
e = Line(A, C)
P = Intersect(w, w_X, 1)
Q = Intersect(w, w_Y, 1)
IsParallel(PQ,(B C))
M=Intersect(Y_CQ,X_BP)
N=Intersect(PX_C,Y_BQ)`

function check(document, expected) {
  assert.deepEqual(document.result.errors, [])
  for (const [i, row] of [5, 6].entries()) {
    const [parameter] = document.result.pointInputs.get(row).parameters
    assert.equal(parameter.kind, 'line')
    assert.ok(Math.abs(parameter.value - expected[i]) < 1e-8, `${parameter.value} vs ${expected[i]}`)
  }
  assert.ok([...document.result.restrictionSatisfaction.values()].every(score => score > 99))
}

test('independently tangent diameter circles choose distinct ordered roots from a cold start', () => {
  check(createDocument(source), [0.8149576023044287, 1.9719516508121069])
})

test('text edits recover alternate and clustered tangent roots without moving the anchors', () => {
  for (const [before, after, expected] of [
    ['31.7,-8.429', '50,60', [2.0974274804622293, -5.136251745686269]],
    ['2, -7.474', '50,60', [1.0281285925958485, -40.21712878841809]],
    ['31.7,-8.429', '2.001,-7.474', [0.9999856671825177, 1.000014333619864]],
  ]) {
    const document = createDocument(source)
    const saved = document.snapshot()
    const update = source.replace(before, after)
    document.updateSource(update)
    check(document, expected)
    assert.equal(document.source, update)
    document.restore(saved)
    assert.deepEqual(document.snapshot(), saved)
  }
})

test('restoring the earlier triangle coordinates recovers both tangent branches in the same edit', () => {
  const document = createDocument(source)
  document.updateSource(source.replace('7.236,27.41', '9.487,26.28').replace('31.7,-8.429', '50,60'))
  check(document, [2.5088857490450467, -5.265537508158334])

  document.updateSource(source)
  check(document, [0.8149576023044287, 1.9719516508121069])
})
