/* Prepared derivatives save real condition evaluations without changing document state. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { prepareJointDerivatives } = await import(moduleUrl('src/geometry/joint-derivatives.ts'))
const { jointProjection } = await import(moduleUrl('src/geometry/joint-projection.ts'))
const { conditionFunctions } = await import(moduleUrl('src/language/builtins/conditions.ts'))

function finish(task) {
  let step = task.next(), count = 0
  while (!step.done) { assert.ok(count++ < 160); step = task.next() }
  return step.value
}
const source = `A=(-3.282,5.41)
B=(-6.244,-3.36)
C=(7.076,-3.179)
c,a,b,t=Polygon(A,B,C)
K=Point(Segment(B,C))
L=Point(Segment(B,C))
w_1=Incircle(A,B,K)
w_2=Incircle(A,B,L)
w_3=Incircle(A,K,C)
w_4=Incircle(A,L,C)
Restrict(K,IsTangent(w_1,w_2))
Restrict(L,IsTangent(w_3,w_4)&&IsDistinct(K,L))`

test('preparing the reported incircle system leaves its state untouched and reduces the next drag work', t => {
  const cold = createDocument(source), warm = createDocument(source)
  let calls = 0
  const evaluate = conditionFunctions.IsTangent.evaluate
  t.mock.method(conditionFunctions.IsTangent, 'evaluate', function (...args) { calls++; return evaluate.apply(this, args) })
  const before = warm.snapshot(), result = warm.result
  finish(warm.prepareRestrictions())
  assert.equal(calls, 10)
  assert.deepEqual(warm.snapshot(), before)
  assert.equal(warm.result, result)
  calls = 0
  cold.beginPointMove(1).move({ x: -3.27, y: 5.43 })
  const coldCalls = calls
  calls = 0
  const drag = warm.beginPointMove(1)
  drag.move({ x: -3.27, y: 5.43 })
  assert.deepEqual(warm.result.errors, [])
  assert.ok(calls < coldCalls, `${calls} warmed evaluations vs ${coldCalls} cold`)
  for (const name of ['K', 'L']) {
    const a = cold.result.variables.get(name).point, b = warm.result.variables.get(name).point
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-7)
  }
  drag.cancel()
  assert.deepEqual(warm.snapshot(), before)
})

test('cancelled and stale preparation cannot evaluate or publish after a source edit, move, or restore', t => {
  const document = createDocument(source)
  let calls = 0
  const evaluate = conditionFunctions.IsTangent.evaluate
  t.mock.method(conditionFunctions.IsTangent, 'evaluate', function (...args) { calls++; return evaluate.apply(this, args) })
  for (const change of [() => document.updateSource(document.source + '\nn=42'),
    () => document.beginPointMove(1).move({ x: -3.27, y: 5.43 }), () => document.restore(document.snapshot())]) {
    const task = document.prepareRestrictions()
    task.next(); task.next()
    change()
    const previous = calls, before = document.snapshot()
    finish(task)
    assert.equal(calls, previous)
    assert.deepEqual(document.snapshot(), before)
  }
  const task = document.prepareRestrictions()
  task.next(); task.next(); task.return()
  const previous = calls
  assert.equal(task.next().done, true)
  assert.equal(calls, previous)
})

test('derivative preparation respects bounds and yields between each of its bounded trials', () => {
  let calls = 0
  const bounds = [{ min: 0, max: 1 }, { min: -1, max: 0 }]
  const task = prepareJointDerivatives(2, x => {
    calls++
    assert.ok(x[0] >= 0 && x[0] <= 1 && x[1] >= -1 && x[1] <= 0)
    return [{ value: x[0] + x[1], relation: 'equal' }]
  }, bounds)
  let step = task.next(), previous = 0
  while (!step.done) {
    step = task.next()
    assert.ok(calls - previous <= 1)
    previous = calls
  }
  assert.equal(calls, 5)
  assert.deepEqual(step.value.columns, [[1], [1]])
})

test('preparation isolates tracked intersection histories and preserves curve parameters through dragging', () => {
  const document = createDocument('P=Point()\nQ=Point()\ng=Line(P,(3,0))\nc=Circle((0,0),1)\nX=Intersect(g,c,1)\nRestrict(P,P.x==Q.x && P.y==Q.y)\nRestrict(Q,X.y==0)')
  assert.deepEqual(document.result.errors, [])
  const before = document.snapshot(), history = structuredClone(before.intersections)
  finish(document.prepareRestrictions())
  assert.deepEqual(document.snapshot(), before)
  assert.deepEqual(before.intersections, history)
  const moving = createDocument('A=(0,0)\nP=Point(Circle(A,2))\nQ=Point()\nRestrict(P,P.x==Q.x && P.y==Q.y)\nRestrict(Q,Q.x==P.x && Q.y==0)')
  finish(moving.prepareRestrictions())
  const drag = moving.beginPointMove(1)
  assert.ok(drag.move({ x: 0.01, y: 0.01 }))
  assert.deepEqual(moving.result.errors, [])
  const p = moving.result.variables.get('P').point, q = moving.result.variables.get('Q').point
  assert.ok(Math.hypot(p.x - q.x, p.y - q.y) < 1e-8)
  assert.ok(Math.abs(Math.hypot(p.x - 0.01, p.y - 0.01) - 2) < 1e-8)
})

test('wrong or singular cached derivatives fall back to fresh corrections', () => {
  for (const columns of [[[-1], [-1]], [[0], [0]]]) {
    const value = jointProjection(2, x => ({ residuals: [{ value: x[0] + x[1] - 1, relation: 'equal' }], value: x }),
      [0, 0], [], [], { references: [1], columns })
    assert.ok(value)
    assert.ok(Math.abs(value[0] + value[1] - 1) < 1e-10)
  }
})
