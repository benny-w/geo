/* Boolean tangency, finite bounded contacts, and prepared condition updates. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { formatValue } = await import(moduleUrl('src/utils/format-value.ts'))

function check(first, second, expected) {
  for (const [a, b] of [[first, second], [second, first]]) {
    const expression = `IsTangent(${a},${b})`
    const result = runProgram(`flag=${expression}`)
    assert.deepEqual(result.errors, [], expression)
    assert.equal(formatValue(result.variables.get('flag')), String(expected), expression)
    assert.deepEqual(result.graphs, [])
  }
}

test('IsTangent distinguishes finite tangents from secants, disjoint curves, and asymptotes', () => {
  for (const [line, conic, expected] of [
    ['Graph("y=1")', 'Circle((0,0),1)', true],
    ['Graph("y=0")', 'Circle((0,0),1)', false],
    ['Graph("y=2")', 'Circle((0,0),1)', false],
    ['Graph("2x+y=1")', 'Circle((0,0),1)', false],
    ['Graph("x=2")', 'Graph("x^2/4+y^2=1")', true],
    ['Graph("y=4x-4")', 'Graph("y=x^2")', true],
    ['Graph("x=0")', 'Graph("y=x^2")', false],
    ['Graph("x=1")', 'Graph("x^2-y^2=1")', true],
    ['Graph("x=y")', 'Graph("x^2-y^2=1")', false],
  ]) check(line, conic, expected)
})

test('circle tangency includes internal and external contact at small and large scales', () => {
  for (const scale of [1e-10, 1, 1e10]) {
    const circle = (x, r) => `Circle((${x * scale},0),${r * scale})`
    for (const [x, r, expected] of [[3, 1, true], [1, 1, true], [2, 1, false], [4, 1, false],
      [0, 1, false], [0, 2, false], [2, 0, false]]) {
      check(circle(0, 2), circle(x, r), expected)
    }
    check(`Graph("y=${scale}")`, circle(0, 1), true)
    check(`Graph("y=${1.1 * scale}")`, circle(0, 1), false)
  }
  check('Graph("x^2+y^2=1")', 'Graph("(x-2)^2+y^2=1")', true)
})

test('nearly coincident circles do not become tangent merely as their centers approach', () => {
  for (const scale of [1e-10, 1, 1e10]) {
    const first = `Circle((0,0),${scale})`
    check(first, `Circle((${1e-10 * scale},0),${scale})`, false)
    check(first, `Circle((${1e-10 * scale},0),${(1 - 5e-11) * scale})`, false)
    check(first, `Circle((${1e-5 * scale},0),${(1 - 1e-5) * scale})`, true)
  }
})

test('a small secant circle cannot become tangent merely by shrinking onto a larger circle', () => {
  for (const scale of [1e-10, 1, 1e10]) for (const ratio of [1e-5, 1e-9]) {
    check(`Circle((0,0),${scale})`, `Circle((0,${scale * (1 - 0.3 * ratio)}),${scale * ratio})`, false)
  }
})

test('general conics can touch even when they also have transverse intersections', () => {
  check('Graph("x^2/4+y^2=1")', 'Circle((3,0),1)', true)
  check('Graph("x^2/4+y^2=1")', 'Circle((1,0),1)', true)
  check('Graph("y=x^2")', 'Graph("y=2x^2")', true)
  check('Graph("y=x^2")', 'Graph("(y-1)^2+x^2=1")', true)
  check('Graph("x^2-y^2=1")', 'Graph("x^2/4+y^2=1")', false)
  check('Graph("x^2/4+y^2=1")', 'Circle((5,0),1)', false)
  check('Graph("x^2/4+y^2=1")', 'Graph("4x^2+16y^2=16")', false)
})

test('contact must lie within both curves, including segment, ray, and arc endpoints', () => {
  const circle = 'Circle((0,0),1)', arc = 'Arc((1,0),(0,1),(-1,0))'
  check('Segment((-2,1),(0,1))', circle, true)
  check('Segment((1,1),(2,1))', circle, false)
  check('Ray((1,1),(0,1))', circle, true)
  check('Ray((1,1),(2,1))', circle, false)
  check('Graph("y=1")', arc, true)
  check('Graph("y=-1")', arc, false)
  check('Graph("x=1")', arc, true)
  check(arc, 'Circle((0,2),1)', true)
  check(arc, 'Circle((0,-2),1)', false)
  check(arc, 'Arc((1,2),(2,1),(3,2))', false)
  check(arc, 'Arc((1,0),(0,-1),(-1,0))', true)
  check(arc, arc, false)
})

test('degenerate curves only contribute real line components with finite conic contacts', () => {
  check('Graph("x^2=1")', 'Circle((0,0),1)', true)
  check('Graph("x*y=0")', 'Circle((1,1),1)', true)
  check('Graph("x^2=1")', 'Circle((0,0),2)', false)
  for (const curve of ['Circle((0,0),0)', 'Graph("x^2+y^2=-1")']) {
    check(curve, 'Graph("y=0")', false)
    check(curve, 'Circle((1,0),1)', false)
  }
  check('Graph("y=0")', 'Graph("x=0")', false)
  check('Graph("y=0")', 'Graph("2y=0")', false)
  check('Graph("x^2=1")', 'Graph("x^2=1")', false)
})

test('IsTangent validates arguments, reserves its name, and keeps errors row-local', () => {
  for (const args of ['', 'Circle((0,0),1)', '(0,0),Circle((0,0),1)',
    'Graph("y=0"),1', 'Graph("y=0"),Graph("y=1"),Graph("y=2")']) {
    const result = runProgram(`bad=IsTangent(${args})\ndependent=bad\n42`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2])
    assert.equal(result.errors[0].message, 'IsTangent() expects two curves.')
    assert.equal(result.lineValues.get(3).value, 42)
  }
  assert.equal(runProgram('IsTangent=1').errors[0].kind, 'syntax')
})

test('prepared point drags update aliases and conjunctions, with cancellation and snapshot recovery', () => {
  const document = createDocument('P=(2,0)\nc=Circle(P,1)\nalias=c\nitems=[alias]\nflag=IsTangent(items[0],Circle((0,0),1)) && IsDistinct(P,(0,0))')
  const before = document.snapshot()
  const drag = document.beginPointMove(1)
  assert.equal(formatValue(document.result.variables.get('flag')), 'true')
  drag.move({ x: 3, y: 0 })
  assert.equal(formatValue(document.result.variables.get('flag')), 'false')
  drag.cancel()
  assert.deepEqual(document.snapshot(), before)
  assert.equal(formatValue(document.result.variables.get('flag')), 'true')
  document.restore(before)
  assert.equal(formatValue(document.result.variables.get('flag')), 'true')
})

test('IsTangent supplies moving residuals for line and circle restrictions', () => {
  for (const [source, row, expected] of [
    ['P=Point(Line((0,0),(0,1)))\nRestrict(P,IsTangent(ParallelLine(P,Graph("y=0")),Circle((0,0),1)))', 1, 1],
    ['P=(3,0)\nRestrict(P,IsTangent(Circle(P,1),Circle((0,0),1)))', 1, 2],
  ]) {
    const document = createDocument(source)
    assert.deepEqual(document.result.errors, [])
    const drag = document.beginPointMove(row)
    assert.ok(drag.move({ x: 0, y: 4 }))
    assert.deepEqual(document.result.errors, [])
    const point = document.result.variables.get('P').point
    assert.ok(Math.abs(point.x) < 1e-7)
    assert.ok(Math.abs(point.y - expected) < 1e-7)
  }
})
