/* Verifies copied construction inputs, restrictions, and tracked intersection identities. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { copyDocument, preparePaste } = await import(moduleUrl('src/document/clipboard.ts'))

test('copying an intersection preserves its tracked branch after more than half a rotation', () => {
  const document = createDocument('O=(0,0)\nM=(1,0)\na=Circle(O,1)\nb=Circle(M,1)\nhits=IntersectList(a,b)\nP=hits[0]\nQ=hits[1]')
  const move = document.beginPointMove(2)
  for (let degree = 1; degree <= 220; degree++) move.move({ x: Math.cos(degree * Math.PI / 180), y: Math.sin(degree * Math.PI / 180) })
  const expected = document.result.variables.get('P').point
  const copied = copyDocument(document.snapshot(), document.result, new Set([6]))
  assert.ok(copied.fragment.document.intersections.pairs.size > 0)
  const pasted = preparePaste(document.snapshot(), copied.fragment)
  document.restore(pasted.document)
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.result.variables.get('P_{1}').point, expected)
  assert.ok([...document.result.intersectionHistory.pairs.keys()].some(key => key.includes('name:a_{1}') && key.includes('name:b_{1}')))
})

test('restrictions and stored constrained parameters stay attached to copied point definitions', () => {
  const document = createDocument('c=Circle((0,0),2)\nP=Point(c)\nQ=Point()\nRestrict(Q,Q.x==3)')
  document.beginPointMove(2).move({ x: 0, y: 2 })
  const copied = copyDocument(document.snapshot(), document.result, new Set([2, 3]))
  assert.ok(copied.fragment.document.source.includes('Restrict(Q,Q.x==3)'))
  const pasted = preparePaste(document.snapshot(), copied.fragment)
  document.restore(pasted.document)
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.result.variables.get('P_{1}').point, document.result.variables.get('P').point)
  assert.equal(document.result.variables.get('Q_{1}').point.x, 3)
  assert.match(document.source, /Restrict\(Q_\{1\},Q_\{1\}.x==3\)/)
})

test('copied sliders keep their values but receive independent widget identities', () => {
  const document = createDocument('s=Slider(0,10)\nP=(s,0)')
  document.beginSliderMove(1).move(7)
  const copied = copyDocument(document.snapshot(), document.result, new Set([2]))
  document.restore(preparePaste(document.snapshot(), copied.fragment).document)
  assert.equal(document.result.variables.get('s_{1}').value, 7)
  assert.equal(new Set(document.sliders.map(slider => slider.id)).size, 2)
  document.beginSliderMove(3).move(5)
  assert.equal(document.result.variables.get('s').value, 7)
  assert.equal(document.result.variables.get('s_{1}').value, 5)
})
