/* Attribute UI, validation, grouping, history, and saving for equality marks. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { attributeApp, emit } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'

test('segments and angles edit marks with undo, validation, hiding, and saved-workspace recovery', t => {
  const entries = new Map()
  const storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) }
  const source = 's=Segment((0,0),(3,0))\na=Angle((1,0),(0,0),(0,1))\nLine((0,0),(1,0))'
  let app = attributeApp(t, source, storage)
  app.open(1)
  assert.equal(app.field('marker-controls').hidden, false)
  assert.equal(app.field('marker-count').disabled, true)
  for (const field of ['marker-count-row', 'marker-size-row']) assert.equal(app.field(field).hidden, true)
  assert.equal(app.field('marker-arcs').disabled, true)
  app.set('marker-style', 'crosses')
  for (const field of ['marker-count-row', 'marker-size-row']) assert.equal(app.field(field).hidden, false)
  app.set('marker-count', '3')
  app.set('marker-size', '16')
  for (const [field, invalid] of [['marker-count', '2.5'], ['marker-count', '5'], ['marker-size', '0'], ['marker-size', '25']]) {
    app.set(field, invalid)
    assert.equal(app.field(field).value, field === 'marker-count' ? '3' : '16')
  }
  app.set('marker-style', 'arcs')
  assert.equal(app.field('marker-style').value, 'crosses')
  app.undo()
  app.open(1)
  assert.equal(app.field('marker-size').value, '10')
  app.undo(true)
  app.open(1)
  assert.equal(app.field('marker-size').value, '16')
  app.set('marker-style', 'none')
  for (const field of ['marker-count-row', 'marker-size-row']) assert.equal(app.field(field).hidden, true)
  app.set('marker-style', 'crosses')
  assert.equal(app.field('marker-count').value, '3')
  assert.equal(app.field('marker-size').value, '16')
  app.set('visible', false)
  assert.equal(app.field('marker-style').disabled, true)
  app.set('visible', true)
  app.open(2)
  assert.equal(app.field('marker-arcs').disabled, false)
  app.set('marker-style', 'arcs')
  app.set('marker-count', '2')
  app.open(3)
  assert.equal(app.field('marker-controls').hidden, true)
  app.flush()
  app.dispose()
  app = attributeApp(t, '', storage)
  for (const [row, style, count, size] of [[1, 'crosses', '3', '16'], [2, 'arcs', '2', '10']]) {
    app.open(row)
    assert.equal(app.field('marker-style').value, style)
    assert.equal(app.field('marker-count').value, count)
    assert.equal(app.field('marker-size').value, size)
  }
  assertEditorSource(app.input, source)
  app.dispose()
})

test('mixed selections scope mark controls to segments and angles and dispose grouped listeners', t => {
  const app = attributeApp(t, 'P=(0,0)\ns=Segment(P,(3,0))\na=Angle((1,0),P,(0,1))')
  const select = rows => rows.forEach((row, i) => emit(app.elements['.editor-line-numbers'].children[row - 1], 'click', { metaKey: i > 0 }))
  select([1, 2, 3])
  app.open(1)
  assert.equal(app.field('marker-controls').hidden, true)
  for (const type of ['Segment', 'Angle']) for (const field of ['marker-count-row', 'marker-size-row']) {
    assert.equal(app.field(field, type).hidden, true)
  }
  app.set('marker-style', 'slashes', 'change', 'Segment')
  for (const field of ['marker-count-row', 'marker-size-row']) assert.equal(app.field(field, 'Segment').hidden, false)
  app.set('marker-style', 'arcs', 'change', 'Angle')
  app.set('marker-count', '3', 'change', 'Angle')
  const detached = app.field('marker-style', 'Segment')
  select([2, 3])
  app.open(2)
  assert.equal(app.field('marker-controls').hidden, false)
  assert.equal(app.field('marker-arcs').disabled, true)
  detached.value = 'crosses'
  emit(detached, 'change')
  assert.equal(app.field('marker-style').value, 'slashes')
  app.set('marker-style', 'ticks')
  app.undo()
  for (const [row, style] of [[2, 'slashes'], [3, 'arcs']]) {
    select([row])
    app.open(row)
    assert.equal(app.field('marker-style').value, style)
  }
})
