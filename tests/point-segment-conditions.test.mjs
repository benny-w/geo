/* Point comparisons and segment predicates retain continuous solving residuals. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { formatValue } = await import(moduleUrl('src/utils/format-value.ts'))
const truth = source => {
  const result = runProgram(`flag=${source}`)
  assert.deepEqual(result.errors, [], source)
  return formatValue(result.variables.get('flag')) === 'true'
}

test('point equality and IsCoincident agree near coincidence without accepting distant large-coordinate points', () => {
  for (const [a,b,expected] of [
    ['(1,2)','(1,2)',true], ['(1,2)','(1.000000001,2)',true], ['(1,2)','(1,2.001)',false], ['(0,0)','(1.5e-8,1.5e-8)',false],
    ['(1e10,0)','(1e10+1,0)',false], ['(-1,-2)','(-1,-2)',true],
  ]) {
    assert.equal(truth(`${a}==${b}`), expected)
    assert.equal(truth(`IsCoincident(${a},${b})`), expected)
    assert.equal(truth(`${a}!=${b}`), !expected)
  }
  for (const expression of ['(1,2)==2','(1,2)<(1,2)','IsCoincident((1,2),2)']) {
    assert.deepEqual(runProgram(`${expression}\nZ=(3,4)`).errors.map(e => e.row), [1])
  }
})

test('chained equalities and inequalities enforce adjacent pairs for points and numbers', () => {
  for (const [source,expected] of [
    ['1==1==1',true], ['1==1==2',false], ['1<2<=2<3',true], ['1!=2!=3',true],
    ['(1,2)==(1,2)==(1,3)',false], ['(1,2)==(1,2)==(1,2)',true],
  ]) assert.equal(truth(source),expected,source)
  for (const condition of ['P==(2,3)==Q', '"P==(2,3)==Q"']) {
    const result = runProgram(`P=Point()\nQ=(2,3)\nRestrict(P,${condition})`)
    assert.deepEqual(result.errors, [])
    const p = result.variables.get('P').point
    assert.ok(Math.hypot(p.x-2,p.y-3)<1e-10)
  }
})

test('closed-segment intersection includes crossings, endpoint touches and collinear overlap', () => {
  for (const [a,b,c,d,expected] of [
    ['(0,0)','(2,2)','(0,2)','(2,0)',true],
    ['(0,0)','(1,0)','(1,0)','(2,1)',true],
    ['(0,0)','(3,0)','(1,0)','(4,0)',true],
    ['(0,0)','(1,0)','(2,0)','(3,0)',false],
    ['(0,0)','(1,1)','(2,0)','(2,3)',false],
    ['(0,0)','(2,0)','(0,1)','(2,1)',false],
  ]) {
    assert.equal(truth(`IsIntersecting(Segment(${a},${b}),Segment(${c},${d}))`),expected)
    assert.equal(truth(`IsIntersecting(Segment(${d},${c}),Segment(${b},${a}))`),expected)
  }
  for (const expression of ['IsIntersecting(Line((0,0),(1,0)),Segment((0,0),(1,0)))', 'IsIntersecting((0,0),(1,1))']) {
    assert.deepEqual(runProgram(`${expression}\nZ=(1,2)`).errors.map(e=>e.row),[1])
  }
})

test('point coincidence and segment intersection constrain moving points and survive rollback', () => {
  for (const condition of ['P==Q', 'IsCoincident(P,Q)']) {
    const document = createDocument(`P=Point()\nQ=(3,4)\nRestrict(P,${condition})`)
    assert.deepEqual(document.result.errors, [])
    assert.ok(Math.hypot(document.result.variables.get('P').point.x-3,document.result.variables.get('P').point.y-4)<1e-10)
  }
  const document = createDocument('P=(3,2)\ns=Segment(P,P+(0,1))\nt=Segment((0,0),(1,0))\nRestrict(P,IsIntersecting(s,t))')
  assert.deepEqual(document.result.errors, [])
  const p = document.result.variables.get('P').point
  assert.ok(p.x>=-1e-8 && p.x<=1+1e-8 && p.y<=1e-8 && p.y>=-1-1e-8)
  const before=document.snapshot(), drag=document.beginPointMove(1)
  drag.move({x:-2,y:3})
  assert.deepEqual(document.result.errors, [])
  drag.cancel()
  assert.deepEqual(document.snapshot(), before)
})
