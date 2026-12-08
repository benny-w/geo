/* Triangle is a distinct command with Polygon output and interaction semantics. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { canonicalFunctionNames } = await import(moduleUrl('src/language/builtins.ts'))
const { canonicalBuiltinFunction } = await import(moduleUrl('src/language/function-aliases.ts'))
const { functionSignatures } = await import(moduleUrl('src/language/signatures.ts'))
const { toolbarButton } = await import(moduleUrl('src/settings/toolbar.ts'))
const { commandPlans, validCommandNumber } = await import(moduleUrl('src/construction-tools.ts'))

const source = 'A=(0,0)\nB=(4,0)\nC=(0,3)'

test('Triangle is canonical with its own exact signature, tool, and outputs equivalent to Polygon', () => {
  for (const name of ['Triangle', 'BrocardPoint']) {
    assert.ok(canonicalFunctionNames.includes(name))
    assert.equal(canonicalBuiltinFunction(name), name)
    assert.equal(toolbarButton(`command:${name}`).command, name)
    assert.equal(runProgram(`${name}=1`).errors[0].kind, 'syntax')
  }
  assert.deepEqual(functionSignatures('Triangle'), ['Triangle(<Point>, <Point>, <Point>)'])
  assert.equal(functionSignatures('BrocardPoint').length, 6)
  const index = commandPlans('BrocardPoint').find(plan => plan.fields.at(-1).type === 'Integer').fields.at(-1)
  for (const value of ['0', '3', '1.5']) assert.equal(validCommandNumber(index, value), false)
  for (const value of ['1', '2']) assert.equal(validCommandNumber(index, value), true)
  const result = runProgram(`${source}\nt=Triangle(A,B,C)\np=Polygon(A,B,C)\na,b,c,r=triangle(A,B,C)\ns=t[0]\nfill=t[3]\narea=Area(t)\nI=Incenter(t)`)
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.variables.get('t'), result.variables.get('p'))
  const t = result.variables.get('t')
  for (const [i, name] of ['a', 'b', 'c'].entries()) assert.deepEqual(result.variables.get(name), t.edges[i])
  assert.deepEqual(result.variables.get('r'), t.region)
  assert.equal(result.variables.get('s'), t.edges[0])
  assert.equal(result.variables.get('fill'), t.region)
  assert.equal(result.variables.get('area').value, 6)
  assert.deepEqual(result.variables.get('I').point, { x: 1, y: 1 })
  assert.equal(result.graphs.filter(graph => graph.row === 4).length, 4)
  for (const [name, edges] of [['A', [0, 2]], ['B', [0, 1]], ['C', [1, 2]]]) {
    for (const i of edges) assert.ok(result.isPointOnCurve(result.variables.get(name), t.edges[i].equation))
  }
})

test('Triangle enforces three points and preserves row-local polygon validation', () => {
  for (const expression of ['Triangle()', 'Triangle(A,B)', 'Triangle(A,B,C,(1,1))',
    'Triangle(A,1,C)', 'Triangle(Polygon(A,B,C))', 'Triangle(A,A,C)', 'Triangle(A,B,A)']) {
    const result = runProgram(`${source}\nt=${expression}\ncopy=t\nindependent=42`)
    assert.deepEqual(result.errors.map(error => error.row), [4, 5], expression)
    assert.match(result.errors[0].message, /^Triangle\(\)/)
    assert.equal(result.variables.get('independent').value, 42)
  }
  assert.deepEqual(runProgram(`${source}\nTriangle(A,B,(2,0))`).errors, [])
})

test('Triangle and its multiple outputs and aliases translate their original free vertices once', () => {
  const document = createDocument(`${source}\nt=Triangle(A,B,C)\ncopy=t\na,b,c,r=Triangle(A,B,C)\nedge=a\nfixed=Triangle(A,B,Midpoint(A,C))`)
  for (const row of [4, 5, 6, 7]) assert.deepEqual(document.translationTargets.get(row), [1, 2, 3])
  assert.equal(document.translationTargets.has(8), false)
  const before = document.snapshot()
  const move = document.beginTranslation([1, 4, 5, 6, 7])
  move.move({ x: 2, y: -1 })
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(['A', 'B', 'C'].map(name => document.getPoint(name)), [
    { x: 2, y: -1 }, { x: 6, y: -1 }, { x: 2, y: 2 },
  ])
  move.cancel()
  assert.deepEqual(document.snapshot(), before)
})
