/* Selected geometry must retain its meaning when nested in generated commands. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { parseStatement } = await import(moduleUrl('src/language/parser.ts'))

for (const [source, closedSource, reference, kind] of [
  ['Region((0,0),(2,0),(0,2', 'Region((0,0),(2,0),(0,2))', 'Region((0,0),(2,0),(0,2))', 'region'],
  ['Polygon((0,0),(2,0),(0,2', 'Polygon((0,0),(2,0),(0,2))', 'Polygon((0,0),(2,0),(0,2))', 'region'],
  ['Angle((1,0),(0,0),(0,1', 'Angle((1,0),(0,0),(0,1))', 'Angle((1,0),(0,0),(0,1))', 'angle'],
  ['[Region((0,0),(2,0),(0,2))][0', '[Region((0,0),(2,0),(0,2))][0]', '[Region((0,0),(2,0),(0,2))][0]', 'region'],
  ['r=Region((0,0),(2,0),(0,2', 'r=Region((0,0),(2,0),(0,2))', 'r', 'region'],
  ['a,b,c,r=Polygon((0,0),(2,0),(0,2', 'a,b,c,r=Polygon((0,0),(2,0),(0,2))', 'r', 'region'],
  ['Region((0,0),(2,0),(0,2)) // keep note', 'Region((0,0),(2,0),(0,2))', 'Region((0,0),(2,0),(0,2))', 'region'],
  ['Line((0,0),(1,1', 'Line((0,0),(1,1))', 'Line((0,0),(1,1))', 'line'],
  ['Graph("y=(x+1)"', 'Graph("y=(x+1)")', 'Graph("y=(x+1)")', 'line'],
  ['Circle((0,0),1', 'Circle((0,0),1)', 'Circle((0,0),1)', 'conic'],
]) test(`selected ${source} has the same meaning in previews and completed commands`, () => {
  const document = createDocument(source)
  assert.deepEqual(document.result.errors, [])
  const graph = document.result.graphs.find(graph => graph.equation.kind === kind)
  assert.ok(graph)
  const before = document.snapshot()
  const previewReference = document.previewReference(graph.row, graph.equation, graph.name)
  const actualReference = document.objectReference(graph.row, graph.equation, graph.name)
  assert.equal(actualReference, reference)
  assert.equal(actualReference, previewReference)
  assert.equal(parseStatement(actualReference).name, undefined)
  const preview = document.previewCommand('Translate', [previewReference, '(2,3)'])
  assert.ok(preview.length)
  assert.deepEqual(document.snapshot(), before)

  const row = document.appendCommand('Translate', `${actualReference}, (2,3)`)
  assert.deepEqual(document.result.errors, [])
  const expected = runProgram(`${closedSource}\nexpected=Translate(${reference},(2,3))`)
  assert.deepEqual(expected.errors, [])
  assert.deepEqual(document.result.lineValues.get(row), expected.variables.get('expected'))
  document.restore(before)
  assert.equal(document.source, source)
  assert.deepEqual(document.result.errors, [])
})

test('naming a previewed standalone Point() retains its stored position and dynamic dependency', () => {
  const document = createDocument('Point(')
  const position = { x: 1.123456789, y: 2.987654321 }
  document.beginPointMove(1).move(position)
  const point = document.result.graphs[0].equation
  const before = document.snapshot()
  assert.equal(document.previewCommand('Translate', [document.previewReference(1, point), '(2,3)']).length, 1)
  assert.deepEqual(document.snapshot(), before)
  const reference = document.objectReference(1, point)
  assert.equal(reference, 'A')
  assert.equal(document.source, 'A = Point(')
  assert.deepEqual(document.getPoint('A'), position)
  const row = document.appendCommand('Translate', `${reference}, (2,3)`)
  document.beginPointMove(1).move({ x: -1, y: 4 })
  assert.deepEqual(document.result.lineValues.get(row).point, { x: 1, y: 7 })
  assert.deepEqual(document.result.errors, [])
  document.restore(before)
  assert.equal(document.source, 'Point(')
  assert.deepEqual(document.result.lineValues.get(1).point, position)
})
