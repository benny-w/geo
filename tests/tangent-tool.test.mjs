/* Tangent GUI outputs use indexed selectors; list functions remain language values. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { parseStatement } = await import(moduleUrl('src/language/parser.ts'))
const { evaluateInProgram } = await import(moduleUrl('src/language/program.ts'))
const { toolbarButtons, toolbarButton } = await import(moduleUrl('src/settings/toolbar.ts'))
const { defaultSettings, getSettings, updateSettings } = await import(moduleUrl('src/settings/model.ts'))

test('two tangent inputs create independently named indexed Tangent calls with shared incidence and branch order', () => {
 const source = 'P=(3,0)\nc=Circle((0,0),1)', document = createDocument(source)
 document.appendConstruction('Tangent', ['P', 'c'])
 assert.equal(document.source, `${source}\na = Tangent(P, c, 1)\nb = Tangent(P, c, 2)`)
 assert.deepEqual(document.result.errors, [])
 const move = document.beginPointMove(1)
 for (const point of [{ x: 3, y: 1 }, { x: 2, y: -1 }, { x: 4, y: 2 }]) {
  move.move(point)
  const list = evaluateInProgram(parseStatement('TangentList(P,c)').expression, document.result, 'verify-tangents')
  for (const [index, name] of ['a', 'b'].entries()) {
   const tangent = document.result.variables.get(name)
   assert.deepEqual(tangent.equation, list.items[index].equation)
   assert.equal(document.result.isPointOnCurve(document.result.variables.get('P'), tangent.equation), true)
  }
 }
 assert.equal(document.beginTranslation([3]), undefined)
})

for (const [command, count] of [['Tangent', 4], ['ExternalTangent', 2], ['InternalTangent', 2]]) {
 test(`${command} creates every common tangent using one-based selector calls`, () => {
  const source = 'c=Circle((0,0),1)\nd=Circle((4,0),1)', document = createDocument(source)
  const last = document.appendCommand(command, 'c, d')
  const rows = document.source.split('\n').slice(2)
  assert.equal(rows.length, count)
  rows.forEach((row, index) => assert.ok(row.endsWith(`${command}(c, d, ${index + 1})`), row))
  assert.equal(last, count + 2)
  assert.deepEqual(document.result.errors, [])
  assert.equal(document.result.graphs.length, count + 2)
  assert.doesNotMatch(document.source, /TangentList|\[\d\]/)
 })
}

test('explicit tangent indices select one result, and empty or infinite tangents retain transactional errors', () => {
 const source = 'P=(3,0)\nc=Circle((0,0),1)', document = createDocument(source)
 document.appendCommand('Tangent', 'P,c,2')
 assert.equal(document.source.split('\n').length, 3)
 assert.match(document.source, /Tangent\(P,c,2\)$/)
 const empty = createDocument('c=Circle((0,0),1)\nd=Circle((0,0),2)')
 const before = empty.snapshot()
 assert.throws(() => empty.appendCommand('InternalTangent', 'c,d'))
 assert.deepEqual(empty.snapshot(), before)
 assert.throws(() => empty.appendCommand('Tangent', 'c,c'))
 assert.deepEqual(empty.snapshot(), before)
})

test('a single tangent on the conic is still emitted as a direct indexed selector', () => {
 const document = createDocument('P=(1,0)\nc=Circle((0,0),1)')
 document.appendConstruction('Tangent', ['P','c'])
 assert.equal(document.source.split('\n').length, 3)
 assert.match(document.source, /a = Tangent\(P, c, 1\)$/)
 assert.deepEqual(document.result.errors, [])
})

test('tangent list commands are absent from the GUI catalog and saved layouts migrate to selectors', () => {
 const previous = getSettings()
 try {
  for (const command of ['TangentList', 'ExternalTangentList', 'InternalTangentList']) {
   assert.equal(toolbarButtons.some(button => button.command === command), false)
  }
  const settings = defaultSettings()
  settings.toolbar = [{ name: 'Tangents', buttons: ['command:TangentList', 'command:Tangent', 'command:ExternalTangentList',
   'command:ExternalTangent', 'command:InternalTangentList', 'command:InternalTangent'] }]
  assert.equal(updateSettings(settings), true)
  assert.deepEqual(getSettings().toolbar[0].buttons, ['tangent', 'command:ExternalTangent', 'command:InternalTangent'])
  assert.equal(toolbarButton('command:TangentList'), toolbarButton('tangent'))
  const document = createDocument('P=(3,0)\nc=Circle((0,0),1)\nt=TangentList(P,c)')
  assert.equal(document.result.variables.get('t').kind, 'list')
  assert.equal(document.result.variables.get('t').items.length, 2)
 } finally { updateSettings(previous) }
})
