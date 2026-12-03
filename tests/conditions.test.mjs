/* Geometric condition semantics, comparison parsing, and scale/degeneracy handling. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { formatValue } = await import(moduleUrl('src/utils/format-value.ts'))
const { parseCondition } = await import(moduleUrl('src/language/parser.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))

function check(expression, expected) {
  const result = runProgram(`flag=${expression}`)
  assert.deepEqual(result.errors, [], expression)
  assert.equal(formatValue(result.variables.get('flag')), String(expected), expression)
  assert.deepEqual(result.graphs, [])
}

test('equality conditions require == in every expression context', () => {
  for (const expression of ['1=1', '(1=1)', '2==2 && 1=1', '[1=1][0]', 'Distance((0,0),(1,0))=1']) {
    const result = runProgram(`flag=${expression}\ncopy=flag\nZ=(7,8)`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2], expression)
    assert.equal(result.errors[0].kind, 'syntax')
    assert.match(result.errors[0].message, /Expected '=='/)
    assert.deepEqual(result.variables.get('Z').point, { x: 7, y: 8 })
  }
  assert.throws(() => parseCondition('a=2'), /Expected '=='/)
  assert.equal(parseCondition('a==2').operator, '==')
  const assigned = runProgram('a=2\nflag=a==2\nGraph("x+y=3")')
  assert.deepEqual(assigned.errors, [])
  assert.equal(formatValue(assigned.variables.get('flag')), 'true')
})

test('direct and quoted restrictions require == and recover after correction', () => {
  for (const condition of ['P.x=1', '"P.x=1"', 'P.x>=0 && P.x=1']) {
    const source = `P=Point()\nRestrict(P,${condition})\nZ=(7,8)`
    const invalid = runProgram(source)
    assert.deepEqual(invalid.errors.map(error => error.row), [2], condition)
    assert.equal(invalid.errors[0].kind, 'syntax')
    assert.match(invalid.errors[0].message, /Expected '=='/)
    assert.deepEqual(invalid.variables.get('Z').point, { x: 7, y: 8 })
    const valid = runProgram(source.replace('P.x=1', 'P.x==1'))
    assert.deepEqual(valid.errors, [], condition)
    assert.ok(Math.abs(valid.variables.get('P').point.x - 1) < 1e-8)
  }
})

test('comparisons retain arithmetic precedence and treat strict inequalities as inclusive', () => {
  for (const [expression, expected] of [
    ['2+3*4 >= 7^2/7', true], ['2+3*4 == 14', true], ['2 == 3', false],
    ['2 < 2', true], ['2 > 2', true], ['2 <= 1', false], ['2 >= 3', false],
    ['2<=2', true], ['2>=2', true], ['1<=2', true], ['3>=2', true],
    ['2!=2', false], ['2!=3', true], ['0!=1e-9', false], ['0!=1e-7', true],
    ['1e308!=-1e308', true], ['2+3*4!=14', false], ['[3,4][1]!=3', true],
    ['!(2!=2)', true], ['1!=2 && 3>=3 && 4<=4', true],
    ['1e308 == -1e308', false], ['[3,4][1] == 4', true],
  ]) check(expression, expected)
  assert.equal(runProgram('a=1==2==3').errors[0].kind, 'syntax')
  assert.equal(runProgram('a=(1==1)+1').errors[0].kind, 'value')
  assert.deepEqual(runProgram('g=Graph("x^2+y^2=1")').errors, [])
  const standalone = runProgram('a=2\na==2')
  assert.deepEqual(standalone.errors, [])
  assert.equal(formatValue(standalone.lineValues.get(2)), 'true')
})

test('comparison operands must be numeric and malformed operators stay row-local', () => {
  for (const operator of ['!=', '>=', '<=']) {
    for (const operand of ['(1,2)', '(1==1)', '[1,2]']) {
      const result = runProgram(`flag=${operand}${operator}2\ncopy=flag\nZ=(7,8)`)
      assert.deepEqual(result.errors.map(error => error.row), [1, 2])
      assert.equal(result.errors[0].kind, 'value')
      assert.deepEqual(result.variables.get('Z').point, { x: 7, y: 8 })
    }
  }
  for (const expression of ['1!=', '1!==2', '1>==2', '1<==2', '1!=2!=3']) {
    assert.equal(runProgram(expression).errors[0].kind, 'syntax', expression)
  }
})

test('!=, >=, and <= work in restrictions and candidate-local intersection filters', () => {
  for (const condition of ['P.x!=0 && P.y>=0 && P.y<=0', '"P.x!=0 && P.y>=0 && P.y<=0"']) {
    const result = runProgram(`P=(2,0)\nRestrict(P,${condition})`)
    assert.deepEqual(result.errors, [], condition)
    assert.deepEqual(result.variables.get('P').point, { x: 2, y: 0 })
  }
  const result = runProgram('a=Circle((0,0),1)\nb=Graph("y=0")\nP=Intersect(a,b,1,self.x!=-1 && self.y>=0 && self.y<=0)')
  assert.deepEqual(result.errors, [])
  assert.ok(Math.abs(result.variables.get('P').point.x - 1) < 1e-8)
})

test('not-equal comparisons reevaluate through dragging and restore on cancellation', () => {
  const document = createDocument('P=(0,0)\nflag=P.x!=0\ncopy=flag')
  assert.deepEqual(document.result.errors, [])
  assert.equal(formatValue(document.result.variables.get('copy')), 'false')
  const move = document.beginPointMove(1)
  move.move({ x: 2, y: 0 })
  assert.deepEqual(document.result.errors, [])
  assert.equal(formatValue(document.result.variables.get('copy')), 'true')
  move.cancel()
  assert.equal(formatValue(document.result.variables.get('copy')), 'false')
})

test('&& combines comparisons and geometric predicates after arithmetic and comparisons', () => {
  for (const [expression, expected] of [
    ['2+3*4==14 && 2<2 && 9/3>=3', true],
    ['1==1&&2==3', false], ['1==2 && 3==3', false],
    ['(1==1 && (2==2 && 3==3))', true],
    ['IsCollinear((0,0),(1,1),(2,2)) && 3^2==9', true],
    ['IsOn((0,0),Line((0,0),(1,0))) && 2>3', false],
  ]) check(expression, expected)
  const named = runProgram('a=2==2\nb=3<4\nflag=a && b && (5==5)')
  assert.deepEqual(named.errors, [])
  assert.equal(formatValue(named.variables.get('flag')), 'true')
  assert.equal(named.variables.get('flag').residuals.length, 3)
})

test('&& requires defined condition operands and malformed conjunctions stay row-local', () => {
  for (const expression of ['(1==1) && 2', '2 && (1==1)', '(1,2) && (1==1)']) {
    const result = runProgram(`flag=${expression}\nZ=(7,8)`)
    assert.deepEqual(result.errors.map(error => error.row), [1])
    assert.match(result.errors[0].message, /expects two conditions/)
    assert.deepEqual(result.variables.get('Z').point, { x: 7, y: 8 })
  }
  // Both clauses must remain evaluable even while one is false during solving.
  assert.equal(runProgram('flag=(1==2) && (missing==0)').errors[0].kind, 'value')
  for (const expression of ['1==1 & 2==2', '1==1 &&', '&& 1==1', '1==1 &&& 2==2']) {
    assert.equal(runProgram(`flag=${expression}`).errors[0].kind, 'syntax')
  }
})

test('! negates conditions with existing tolerances, grouping, and unary precedence', () => {
  for (const [expression, expected] of [
    ['!(2==2)', false], ['!(2==3)', true],
    ['!(0==1e-9)', false], ['!(0==1e-7)', true],
    ['!IsCollinear((0,0),(1,0),(0,1))', true],
    ['!IsOn((2,0),Segment((0,0),(1,0)))', true],
    ['!!(2==2)', true], ['!!!(2==2)', false],
    ['!(1==2 && 3==3)', true], ['!(1==1 && 2==2)', false],
    ['!(1==1) && 2==3', false], ['!(1==2) && 3==3', true],
    ['![1==2][0]', true],
    // Containment display truth is exact even just outside its boundary.
    ['!IsContained((1.000000001,0),Polygon((0,0),(1,0),(0,1)))', true],
  ]) check(expression, expected)
  assert.equal(parseCondition('!flag && 2==2').left.operator, '!')
})

test('! rejects nonconditions and malformed expressions without blocking independent rows', () => {
  for (const expression of ['!0', '!1', '!(1,2)', '!Circle((0,0),1)', '![1,2]', '!(1/0)', '!missing',
    '(!1,0)', 'Graph("!x=y")']) {
    const result = runProgram(`flag=${expression}\ncopy=flag\nZ=(7,8)`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2], expression)
    assert.equal(result.errors[0].kind, 'value', expression)
    assert.deepEqual(result.variables.get('Z').point, { x: 7, y: 8 })
    assert.equal(result.editablePoints.has(1), false, expression)
  }
  assert.match(runProgram('!1').errors[0].message, /expects a condition/)
  for (const expression of ['!', '!()', '(1==1)!', '!(1==1) && !']) {
    assert.equal(runProgram(expression).errors[0].kind, 'syntax', expression)
  }
})

test('named negated conditions update during prepared dragging and rollback', () => {
  const document = createDocument('P=(0,0)\nflag=P.x==0\ninverted=!flag\ncopy=inverted\n!!flag')
  assert.deepEqual(document.result.errors, [])
  assert.equal(formatValue(document.result.variables.get('copy')), 'false')
  const move = document.beginPointMove(1)
  move.move({ x: 2, y: 0 })
  assert.deepEqual(document.result.errors, [])
  assert.equal(formatValue(document.result.variables.get('copy')), 'true')
  assert.equal(formatValue(document.result.lineValues.get(5)), 'false')
  move.cancel()
  assert.equal(formatValue(document.result.variables.get('copy')), 'false')
  assert.equal(formatValue(document.result.lineValues.get(5)), 'true')
})

test('negation works in direct and quoted restrictions and intersection filters', () => {
  for (const condition of ['!(P.x<0)', '"!(P.x<0)"']) {
    const result = runProgram(`P=(2,0)\nRestrict(P,${condition})`)
    assert.deepEqual(result.errors, [], condition)
    assert.deepEqual(result.variables.get('P').point, { x: 2, y: 0 })
  }
  const result = runProgram('a=Circle((0,0),1)\nb=Graph("y=0")\nP=Intersect(a,b,1,!(self.x<0))')
  assert.deepEqual(result.errors, [])
  assert.ok(Math.abs(result.variables.get('P').point.x - 1) < 1e-8)
})

test('IsCollinear and IsCyclic distinguish ordinary, scaled, and degenerate configurations', () => {
  check('IsCollinear((1,1),(2,3),(3,5))', true)
  check('IsCollinear((0,0),(1,0),(0,1))', false)
  check('IsCollinear((0,0),(1e-20,0),(0,1e-20))', false)
  check('IsCollinear((2,3),(2,3),(8,9))', true)
  check('IsCyclic((1,0),(0,1),(-1,0),(0,-1))', true)
  check('IsCyclic((1,0),(0,1),(-1,0),(0,-2))', false)
  check('IsCyclic((1e-10,0),(0,1e-10),(-1e-10,0),(0,-1e-10))', true)
  check('IsCyclic((1,0),(0,1),(-1,0),(1,0))', true)
  for (const expression of ['IsCyclic((0,0),(1,0),(2,0),(3,0))', 'IsCyclic((0,0),(0,0),(1,0),(1,0))']) {
    assert.equal(runProgram(expression).errors.length, 1)
  }
})

test('IsOn and IsContained preserve curve boundaries, bounds, and degeneracy handling', () => {
  for (const [point, curve, expected] of [
    ['(2,0)', 'Line((0,0),(1,0))', true],
    ['(2,0)', 'Segment((0,0),(1,0))', false],
    ['(1,0)', 'Segment((0,0),(1,0))', true],
    ['(-1,0)', 'Ray((0,0),(1,0))', false],
    ['(1,0)', 'Circle((0,0),1)', true], ['(2,0)', 'Circle((0,0),1)', false],
    ['(0,0)', 'Circle((0,0),0)', true], ['(1,0)', 'Circle((0,0),0)', false],
    ['(2,4)', 'Graph("y=x^2")', true], ['(2,3)', 'Graph("y=x^2")', false],
    ['(-2,3)', 'Graph("x^2=4")', true], ['(0,0)', 'Graph("x^2+y^2=-1")', false],
    ['(3,0)', 'Graph("x^2/9-y^2=1")', true],
    ['(0,1)', 'Arc((1,0),(0,1),(-1,0))', true],
    ['(0,-1)', 'Arc((1,0),(0,1),(-1,0))', false],
  ]) {
    for (const name of ['IsOn', 'IsContained']) check(`${name}(${point},${curve})`, expected)
  }
})

test('IsConcurrent requires a common finite point and handles coincident supporting lines', () => {
  check('IsConcurrent(Graph("x=0"),Graph("y=0"),Graph("x+y=0"))', true)
  check('IsConcurrent(Graph("x=0"),Graph("y=0"),Graph("x+y=1"))', false)
  check('IsConcurrent(Graph("y=0"),Graph("y=1"),Graph("y=2"))', false)
  check('IsConcurrent(Graph("y=0"),Graph("2y=0"),Graph("x=4"))', true)
  check('IsConcurrent(Graph("y=0"),Graph("2y=0"),Graph("3y=0"))', true)
})

test('IsParallel compares supporting directions, including coincident, reversed and tiny lines', () => {
  check('IsParallel(Graph("y=0"),Graph("y=3"))', true)
  check('IsParallel(Graph("y=0"),Graph("x=0"))', false)
  check('IsParallel(Graph("y=0"),Graph("-2y=0"))', true)
  check('IsParallel(Segment((0,0),(1,1)),Ray((5,3),(6,4)))', true)
  check('IsParallel(Line((0,0),(1e-200,2e-200)),Line((0,0),(-1,-2)))', true)
  for (const expression of ['IsParallel()', 'IsParallel((0,0),Graph("y=0"))', 'IsParallel(Circle((0,0),1),Graph("y=0"))']) {
    assert.deepEqual(runProgram(`${expression}\nZ=(0,0)`).errors.map(error => error.row), [1])
  }
  assert.equal(runProgram('IsParallel=1').errors[0].kind, 'syntax')
})

test('predicate validation and reserved names remain row-local', () => {
  for (const expression of ['IsCollinear(1,(0,0),(1,1))', 'IsCollinear((0,0))',
    'IsCyclic((0,0),(1,0),(0,1))', 'IsOn((0,0),(1,1))', 'IsConcurrent((0,0),1,2)']) {
    const result = runProgram(`${expression}\nZ=(7,8)`)
    assert.deepEqual(result.errors.map(error => error.row), [1])
    assert.deepEqual(result.variables.get('Z').point, { x: 7, y: 8 })
  }
  for (const name of ['Restrict', 'IsCollinear', 'IsCyclic', 'IsOn', 'IsConcurrent']) {
    assert.equal(runProgram(`${name}=1`).errors[0].kind, 'syntax')
  }
})
