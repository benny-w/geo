/* Tolerant acceptance, precise corrections, helper inputs, and actual search work. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { conditionSatisfaction, conditionTolerance, conditionsHold } = await import(moduleUrl('src/geometry/conditions.ts'))
const { jointProjection } = await import(moduleUrl('src/geometry/joint-projection.ts'))
const { geometryFunctions } = await import(moduleUrl('src/language/builtins/geometry.ts'))
const point = (document,name) => document.result.variables.get(name).point

test('satisfaction uses the worst residual, reserves 100 for exact matches, and rejects nonfinite residuals', () => {
  const row = value => ({ value, relation: 'equal' })
  assert.equal(conditionSatisfaction([row(0)]),100)
  assert.equal(conditionSatisfaction([row(conditionTolerance)]),0)
  assert.equal(conditionSatisfaction([row(conditionTolerance/4),row(-conditionTolerance/2)]),50)
  assert.equal(conditionSatisfaction([{value:-100,relation:'lessEqual'}]),100)
  assert.equal(conditionSatisfaction([row(NaN)]),0)
  assert.equal(conditionSatisfaction([row(Infinity)]),0)
  assert.equal(conditionSatisfaction([{value:-Infinity,relation:'lessEqual'}]),0)
  assert.equal(conditionSatisfaction([]),0)
  assert.ok(conditionSatisfaction([row(Number.EPSILON)])<100)
})

test('tiny inconsistent equalities are accepted without accepting materially contradictory constraints', () => {
  for (const condition of ['P.x==0 && P.x==1e-9', 'P.x==0==1e-9', 'P==(0,0) && P==(1e-9,0)']) {
    const result = runProgram(`P=Point()\nRestrict(P,${condition})`)
    assert.deepEqual(result.errors, [], condition)
    assert.ok(Math.abs(result.variables.get('P').point.x)<=conditionTolerance)
    assert.ok(result.restrictionSatisfaction.get(2)>90)
  }
  const impossible = runProgram('P=Point()\nRestrict(P,P.x==0 && P.x==1e-5)')
  assert.ok(impossible.errors.length)
  assert.equal(impossible.restrictionSatisfaction.get(2),0)
  const exact = runProgram('P=(2,3)\nRestrict(P,P==(2,3))')
  assert.equal(exact.restrictionSatisfaction.get(2),100)
})

test('corrections aim beyond the acceptance threshold and tiny normal matrices retain usable directions', () => {
  const document = createDocument('P=(5,6)\nRestrict(P,P.x==sqrt(2) && P.y==sqrt(3))')
  assert.deepEqual(document.result.errors,[])
  assert.ok(Math.abs(point(document,'P').x-Math.SQRT2)<1e-12)
  assert.ok(Math.abs(point(document,'P').y-Math.sqrt(3))<1e-12)
  const found = jointProjection(2, ([x,y]) => ({
    residuals:[{ value:(x-3)*1e-6,relation:'equal' }], value:{x,y},
  }), [0,0])
  assert.ok(Math.abs(found.x-3)<1e-8)
})

test('free helpers move only after target-only solving fails, preserving unrelated points and every restriction', () => {
  for (const b of ['B=(0,0)', 'B=Point()', 'B=(0,0)\nAlias=B']) {
    const document=createDocument(`A=Point(Circle((0,0),1))\n${b}\nZ=(8,9)\nRestrict(A,B.x==2 && A.x==1)`)
    assert.deepEqual(document.result.errors,[])
    assert.ok(Math.abs(point(document,'B').x-2)<1e-9)
    assert.deepEqual(point(document,'Z'),{x:8,y:9})
    const before=document.snapshot()
    document.updateSource(document.source+'\nn=42')
    assert.deepEqual(point(document,'B'),before.named.get('B') && {x:before.named.get('B').x,y:before.named.get('B').y})
    const restored=createDocument();restored.restore(document.snapshot())
    assert.deepEqual(restored.snapshot(),document.snapshot())
  }
  const fixed = createDocument('A=Point()\nB=(2,0)\nRestrict(A,A.x==B.x)')
  assert.deepEqual(point(fixed,'B'),{x:2,y:0})
  const protectedPoint=createDocument('A=Point()\nB=(0,0)\nC=Point()\nRestrict(A,B.x==2)\nRestrict(C,B.x==3)')
  assert.ok(protectedPoint.result.errors.length)
  const computed=createDocument('A=Point()\nB=(0+0,0)\nRestrict(A,B.x==2)')
  assert.ok(computed.result.errors.length)
})

test('helper movements roll back with a slider gesture and remain hidden until an atomic solution exists', () => {
  const document=createDocument('r=Slider(0,5,2)\nP=Point()\nQ=(0,0)\nRestrict(P,Q.x==r && P.y==r)')
  assert.deepEqual(document.result.errors,[])
  const before=document.snapshot(), drag=document.beginSliderMove(1)
  assert.ok(drag.move(4))
  assert.deepEqual(document.result.errors,[])
  assert.ok(Math.abs(point(document,'Q').x-4)<1e-9)
  drag.cancel()
  assert.deepEqual(document.snapshot(),before)
})

test('joint correction does not evaluate duplicate candidates', () => {
  const visited = new Set()
  const found=jointProjection(2, x => {
    const key=x.join(',')
    assert.ok(!visited.has(key),key)
    visited.add(key)
    return {residuals:[{value:x[0]+x[1]-1,relation:'equal'}],value:x}
  },[0,0])
  assert.ok(conditionsHold([{value:found[0]+found[1]-1,relation:'equal'}]))
})

test('independent restriction groups share the final document evaluation', t => {
  let calls=0
  const original=geometryFunctions.Midpoint.evaluate
  t.mock.method(geometryFunctions.Midpoint,'evaluate',function(...args) {calls++;return original.apply(this,args)})
  const result=runProgram('P=Point()\nQ=Point()\nR=Point()\nM=Midpoint((1,2),(3,4))\nRestrict(P,P.x==1)\nRestrict(Q,Q.x==2)\nRestrict(R,R.x==3)')
  assert.deepEqual(result.errors,[])
  assert.equal(calls,2,'independent groups repeated a whole-document evaluation')
})


test('satisfaction resolves distance shorthand and point aliases with the final solved coordinates', () => {
  const result=runProgram('A=(0,0)\nB=(2,0)\nP=(3,1)\nQ=P\nRestrict(P,AQ==BQ)')
  assert.deepEqual(result.errors,[])
  assert.ok(result.restrictionSatisfaction.get(5)>99)
})
