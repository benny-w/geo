import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { pointApp, emit } from './helpers/app-fixture.mjs'
const { runProgram, parseProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { functionSuggestions } = await import(moduleUrl('src/language/suggestions.ts'))
const { functionSignatureHelp } = await import(moduleUrl('src/language/signatures.ts'))
const { renameReferences } = await import(moduleUrl('src/language/rename.ts'))
const { tokenize } = await import(moduleUrl('src/language/tokens.ts'))

test('comments ignore arbitrary text and definitions while preserving source row errors', () => {
  const result = runProgram('// A = nonsense "\nA=(1,2) // point\n// B=A\nB=A+(2,3)\nC=missing // bad\nD=4/2')
  assert.deepEqual(result.graphs.map(graph => graph.row), [2, 4])
  assert.deepEqual(result.variables.get('B').point, { x: 3, y: 5 })
  assert.deepEqual(result.errors.map(error => error.row), [5])
  assert.equal(result.variables.get('D').value, 2)
  assert.equal(tokenize('"https://example.com" // note')[0].text, 'https://example.com')
  assert.equal(parseProgram('// Circle(' , true).length, 0)
  assert.equal(parseProgram('Circle( // disabled completion', true)[0].completion, undefined)
})

test('comments do not offer function completion or rename their prose', () => {
  assert.equal(functionSuggestions('A=Point() // Cir', 16), undefined)
  assert.equal(functionSignatureHelp('Circle( // note', 15), undefined)
  assert.equal(renameReferences('A=(0,0)\nB=A // A\n// A', 'A', 'P'), 'A=(0,0)\nB=P // A\n// A')
})

test('dragging commented literals preserves notes and standalone curve references omit comments', () => {
  const doc = createDocument('A=(1,2) // keep\nGraph("x=1") // curve')
  doc.beginPointMove(1).move({ x: 3, y: 4 })
  assert.equal(doc.source.split('\n')[0], 'A=(3,4) // keep')
  assert.equal(doc.placementCurves[0].reference, 'Graph("x=1")')
})

test('comment shortcut toggles selected lines with undo and redo', t => {
  const app = pointApp(t, 'A=(1,2)\nB=(3,4)')
  app.input.selectionStart = 0
  app.input.selectionEnd = app.input.value.length
  emit(app.input, 'keydown', { key: '/', ctrlKey: true })
  assert.equal(app.input.value, '// A=(1,2)\n// B=(3,4)\n')
  assert.deepEqual(app.dots(), [])
  app.undo()
  assert.equal(app.input.value, 'A=(1,2)\nB=(3,4)\n')
  app.undo(true)
  app.input.selectionStart = 0
  app.input.selectionEnd = app.input.value.length
  emit(app.input, 'keydown', { key: '/', metaKey: true })
  assert.equal(app.input.value, 'A=(1,2)\nB=(3,4)\n')
})

test('toggling multiple comments retains standalone Point() positions', () => {
  const doc = createDocument('Point()\nPoint()\nPoint()')
  for (let row = 1; row <= 3; row++) doc.beginPointMove(row).move({ x: row, y: row + 1 })
  doc.updateSource('// Point()\n// Point()\n// Point()')
  assert.equal(doc.result.graphs.length, 0)
  doc.updateSource('Point()\nPoint()\nPoint()')
  assert.deepEqual(doc.result.graphs.map(graph => graph.equation.point), [{ x: 1, y: 2 }, { x: 2, y: 3 }, { x: 3, y: 4 }])
})
