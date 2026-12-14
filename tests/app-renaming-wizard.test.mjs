import assert from 'node:assert/strict'
import { test } from 'node:test'
import { attributeApp, emit } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'

const field = (app, caption, name) => app.renamingForm.querySelector(`[aria-label="${caption} for ${name}"]`)
const name = (app, from, to) => { field(app, 'Variable name', from).value = to }
const submit = app => emit(app.renamingForm, 'submit')

test('the shortcut opens a batch editor for labels and names, and swaps undo together', t => {
  const source = 'A=(0,0)\nB=(2,0)\nF=(40,0)\nM=Midpoint(A,B)\nPoint()'
  const app = attributeApp(t, source)
  app.open(1)
  app.set('label', 'Origin', 'input')
  app.set('custom-color', '#ab12cd')
  app.open(3)
  emit(app.button(3), 'click')
  app.canvas.focus()
  emit(app.canvas.ownerDocument, 'keydown', { key: 'J', code: 'KeyJ', shiftKey: true })
  assert.equal(app.renamingForm.hidden, false)
  assert.equal(app.canvas.ownerDocument.activeElement, field(app, 'Variable name', 'A'))
  assert.ok(field(app, 'Variable name', 'F'))
  assert.equal(field(app, 'Label', 'A').value, 'Origin')

  name(app, 'A', 'B')
  field(app, 'Label', 'A').value = 'New origin'
  submit(app)
  assert.match(app.renamingFields.status.textContent, /already in use/)
  assertEditorSource(app.input, source)
  name(app, 'B', 'A')
  name(app, 'Line 5', 'P')
  submit(app)
  assert.equal(app.renamingForm.hidden, true)
  assert.equal(app.canvas.ownerDocument.activeElement, app.canvas)
  const renamed = 'B=(0,0)\nA=(2,0)\nF=(40,0)\nM=Midpoint(B,A)\nP = Point()'
  assertEditorSource(app.input, renamed)
  app.open(1)
  assert.equal(app.field('label').value, 'New origin')
  assert.equal(app.button(1).style['--object-color'], '#ab12cd')
  app.undo()
  assertEditorSource(app.input, source)
  app.open(1)
  assert.equal(app.field('label').value, 'Origin')
  app.undo(true)
  assertEditorSource(app.input, renamed)
  app.open(1)
  assert.equal(app.field('label').value, 'New origin')
})

test('Escape discards drafts, and source edits dismiss a stale renaming wizard', t => {
  const app = attributeApp(t, 'A=(0,0)\nB=(2,0)')
  emit(app.renamingToggle, 'click')
  name(app, 'A', 'P')
  emit(app.canvas.ownerDocument, 'keydown', { key: 'Escape' })
  assert.equal(app.renamingForm.hidden, true)
  assertEditorSource(app.input, 'A=(0,0)\nB=(2,0)')
  emit(app.renamingToggle, 'click')
  assert.equal(field(app, 'Variable name', 'A').value, 'A')
  app.edit('B=(2,0)')
  assert.equal(app.renamingForm.hidden, true)
  submit(app)
  assertEditorSource(app.input, 'B=(2,0)')
  app.dispose()
  emit(app.renamingToggle, 'click')
  assert.equal(app.renamingForm.hidden, true)
})
