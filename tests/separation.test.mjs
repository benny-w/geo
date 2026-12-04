/* Separation means different connected components, including degenerate conics. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { formatValue } = await import(moduleUrl('src/utils/format-value.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { functionSignatures } = await import(moduleUrl('src/language/signatures.ts'))

function check(a, b, curve, expected) {
 for (const name of ['IsSeparated', 'LieOnOppositeSidesOf']) {
  for (const [p, q] of [[a, b], [b, a]]) {
   const expression = `${name}(${p},${q},${curve})`
   const result = runProgram(`flag=${expression}`)
   assert.deepEqual(result.errors, [], expression)
   assert.equal(formatValue(result.variables.get('flag')), String(expected), expression)
  }
 }
}

test('lines, segments and rays use supporting lines and exclude points on their extensions', () => {
 for (const constructor of ['Line','Segment','Ray']) {
  const curve = `${constructor}((0,0),(1,0))`
  check('(2,1)', '(2,-1)', curve, true)
  check('(2,1)', '(2,3)', curve, false)
  check('(2,0)', '(2,-1)', curve, false)
  check('(2,1)', '(2,1)', curve, false)
 }
 check('(3,1)', '(-2,0)', 'Line((1,2),(4,-1))', true)
})

test('proper conics distinguish regions and reject boundary points', () => {
 for (const equation of ['x^2+y^2=1', 'x^2/4+y^2=1']) {
  check('(0,0)', '(3,0)', `Graph("${equation}")`, true)
  check('(3,0)', '(-3,0)', `Graph("${equation}")`, false)
  check('(0,1)', '(0,0)', `Graph("${equation}")`, false)
 }
 check('(0,1)', '(0,-1)', 'Graph("y=x^2")', true)
 check('(0,1)', '(1,2)', 'Graph("y=x^2")', false)
 check('(1,1)', '(0,-1)', 'Graph("y=x^2")', false)
 for (const equation of ['x^2-y^2=1', '-x^2+y^2=-1']) {
  const curve = `Graph("${equation}")`
  check('(2,0)', '(-2,0)', curve, true)
  check('(2,0)', '(0,0)', curve, true)
  check('(2,0)', '(3,0)', curve, false)
  check('(0,2)', '(0,-2)', curve, false)
  check('(1,0)', '(-2,0)', curve, false)
 }
 check('(0,2)', '(0,-2)', 'Graph("y^2-x^2=1")', true)
 check('(0,0)', '(1,0)', 'Invert(Circle((0,0),2),(0,0),1)', true)
 check('(0,1)', '(1,0)', 'Invert(Circle((0,0),2),(0,0),1)', false)
 check('(3,2)', '(-1,2)', 'Graph("(x-1)^2-(y-2)^2=1")', true)
})

test('degenerate line pairs separate all components, while empty and singleton curves do not', () => {
 for (const [curve, a, b, expected] of [
  ['x^2=1','(2,0)','(-2,0)',true], ['x^2=1','(2,0)','(0,0)',true],
  ['x^2=1','(0,0)','(0,2)',false], ['x^2=1','(1,0)','(-2,0)',false],
  ['x*y=0','(1,1)','(-1,-1)',true], ['x*y=0','(1,1)','(1,-1)',true],
  ['x*y=0','(1,1)','(2,2)',false], ['x*y=0','(1,0)','(-1,-1)',false],
  ['x^2=0','(1,0)','(-1,0)',true], ['x^2+y^2=0','(1,0)','(-1,0)',false],
  ['x^2+y^2=-1','(1,0)','(-1,0)',false],
 ]) check(a,b,`Graph("${curve}")`,expected)
 check('(0,0)','(3,0)','MinorArc((0,0),(1,0),(0,1))',false)
})

test('separation validates inputs locally, shares alias help, and reevaluates with prepared drags', () => {
 const result = runProgram('a=IsSeparated((0,0),3,Line((0,0),(1,0)))\nb=a\nC=(4,5)')
 assert.deepEqual(result.errors.map(error=>error.row),[1,2])
 assert.deepEqual(result.variables.get('C').point,{x:4,y:5})
 assert.deepEqual(functionSignatures('LieOnOppositeSidesOf'), ['LieOnOppositeSidesOf(<Point>, <Point>, <Curve>)'])
 const document = createDocument('A=(0,1)\nB=(0,-1)\ng=Line((0,0),(1,0))\nflag=IsSeparated(A,B,g)')
 const move = document.beginPointMove(1)
 assert.equal(formatValue(document.result.variables.get('flag')),'true')
 move.move({x:0,y:-2})
 assert.equal(formatValue(document.result.variables.get('flag')),'false')
 move.cancel()
 assert.equal(formatValue(document.result.variables.get('flag')),'true')
 const restricted = runProgram('P=(0,1)\nQ=(0,2)\ng=Line((0,0),(1,0))\nRestrict(P,IsSeparated(P,Q,g))')
 assert.deepEqual(restricted.errors,[])
 assert.ok(restricted.variables.get('P').point.y<0)
})
