/* Absolute-value notation shares normal arithmetic and retained expression paths. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { expressionSource } = await import(moduleUrl('src/language/source.ts'))
const { parseCondition } = await import(moduleUrl('src/language/parser.ts'))

test('bars and abs support precedence, nested expressions, lists, implicit multiplication and graph constants', () => {
  for (const [source, expected] of [
    ['|-3|', 3], ['abs(-3)', 3], ['2|-3|+1', 7], ['|-2|^2', 4], ['-|2-5|', -3],
    ['|1-|-3||', 2], ['|(-2)| |(-3)|', 6], ['abs(-2^2)', 4], ['[|-5|,2][0]', 5],
    ['2|3|/abs(-2)', 3], ['abs(0)', 0],
  ]) {
    const result = runProgram(`n=${source}`)
    assert.deepEqual(result.errors, [], source)
    assert.equal(result.variables.get('n').value, expected, source)
    const serialized = expressionSource(parseCondition(source))
    assert.equal(runProgram(`n=${serialized}`).variables.get('n').value, expected)
  }
  assert.deepEqual(runProgram('a=-2\nGraph("x^2+y^2=|a|")').errors, [])
  for (const source of ['|', '|2', '||', 'abs()', 'abs((1,2))', '|1==1|', 'Graph("y=|x|")']) {
    const result = runProgram(`${source}\nZ=(1,2)`)
    assert.deepEqual(result.errors.map(e => e.row), [1], source)
    assert.ok(result.variables.has('Z'))
  }
})

test('absolute values reevaluate while dragging and solve direct and quoted restrictions', () => {
  for (const condition of ['|P.x|==2 && abs(P.y)==3', '"|P.x|==2 && abs(P.y)==3"']) {
    const document = createDocument(`P=(-1,1)\nRestrict(P,${condition})\nn=|P.x-P.y|`)
    assert.deepEqual(document.result.errors, [])
    const before = document.snapshot(), drag = document.beginPointMove(1)
    drag.move({ x: 4, y: -5 })
    assert.deepEqual(document.result.errors, [])
    const p = document.result.variables.get('P').point
    assert.ok(Math.abs(Math.abs(p.x) - 2) < 1e-9)
    assert.ok(Math.abs(Math.abs(p.y) - 3) < 1e-9)
    assert.equal(document.result.variables.get('n').value, Math.abs(p.x - p.y))
    drag.cancel()
    assert.deepEqual(document.snapshot(), before)
  }
})
