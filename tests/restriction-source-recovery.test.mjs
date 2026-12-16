import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))

test('a restriction can find a translated derived point after an incomplete source edit', () => {
  const source = `A=(0,0)
U=A+(3,4)
x_0=U.x
P=(3,4)
Q=P
Restrict(Q,sqrt(1-(P.x-x_0)^2)==1 && P.y==U.y)`
  const document = createDocument(source)
  assert.deepEqual(document.result.errors, [])

  document.updateSource(source.replace('A=(0,0)', 'A=unknownPoint'))
  assert.equal(document.result.variables.has('P'), false)
  document.updateSource(source.replace('A=(0,0)', 'A=(1000000,1000000)'))

  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.result.variables.get('P').point, { x: 1000003, y: 1000004 })
  assert.equal(document.result.variables.get('Q'), document.result.variables.get('P'))
})

test('a source edit can seed the prior free point translated by a changed dependency', () => {
  const source = `A=(0,0)
P=(37,0)
Restrict(P,sqrt(1-(P.x-A.x-37)^2)==1 && P.y==A.y)`
  const document = createDocument(source)
  document.updateSource(source.replace('A=(0,0)', 'A=(1000000,-1000000)'))

  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.result.variables.get('P').point, { x: 1000037, y: -1000000 })
})

test('source edits can find narrow and distant curve solutions at projected anchors', () => {
  for (const [curve, condition, x] of [
    ['Line((0,0),(1,0))', 'sqrt(1-Distance(P,A)^2)==1', 1e6],
    ['Ray((0,0),(1,0))', 'P.x==A.x', 1e14],
  ]) {
    const source = `A=(0,0)\nP=Point(${curve})\nRestrict(P,${condition})`
    const document = createDocument(source)
    document.updateSource(source.replace('A=(0,0)', `A=(${x},0)`))

    assert.deepEqual(document.result.errors, [])
    assert.deepEqual(document.result.variables.get('P').point, { x, y: 0 })
    assert.deepEqual(document.result.pointInputs.get(2).parameters, [{ kind: 'line', value: x }])
  }
})

test('a coupled free and curve point can recover on a distant valid branch together', () => {
  const source = `A=(0,0)
P=Point()
Q=Point(Line((0,0),(1,0)))
Restrict(P,sqrt(1-Distance(P,A)^2)==1 && P.x==Q.x)
Restrict(Q,Q.x==P.x && Q.x==A.x)`
  const document = createDocument(source)
  document.updateSource(source.replace('A=(0,0)', 'A=(1000000,0)'))

  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.result.variables.get('P').point, { x: 1000000, y: 0 })
  assert.deepEqual(document.result.variables.get('Q').point, { x: 1000000, y: 0 })
  assert.deepEqual(document.result.pointInputs.get(3).parameters, [{ kind: 'line', value: 1000000 }])
})

test('distant coupled inputs can correct away from an anchor after a large source edit', () => {
  const source = `A=(0,0)
P=Point()
Q=Point()
Restrict(P,P.x==A.x+Q.x*0.5 && P.y==A.y)
Restrict(Q,Q.x==P.x && Q.y==P.y)`
  const document = createDocument(source)
  const target = 1e12
  document.updateSource(source.replace('A=(0,0)', `A=(${target},${target})`))

  assert.deepEqual(document.result.errors, [])
  for (const name of ['P', 'Q']) {
    const { x, y } = document.result.variables.get(name).point
    assert.ok(Math.abs(x - 2 * target) < 0.01)
    assert.ok(Math.abs(y - target) < 0.01)
  }
})
