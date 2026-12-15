import assert from 'node:assert/strict'
import { test } from 'node:test'
import { attributeApp, emit } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'

const field = (app, caption, name) => app.renamingForm.querySelector(`[aria-label="${caption} for ${name}"]`)
const name = (app, from, to) => { field(app, 'Variable name', from).value = to }
const submit = app => emit(app.renamingForm, 'submit')

test('the shortcut opens a batch editor for labels and names, and swaps undo together', t => {
  const source = 'A=(0,0)\nB=(2,0)\nF=(40,0)\nM=Midpoint(A,B)\nPoint()\ns=Slider(0,5)'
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
  assert.equal(field(app, 'Label', 'B'), null)
  assert.equal(field(app, 'Label', 'Line 5'), null)
  assert.equal(field(app, 'Label', 's').placeholder, 's')

  name(app, 'A', 'B')
  field(app, 'Label', 'A').value = 'New origin'
  submit(app)
  assert.equal(app.renamingFields.status.textContent, 'Cannot rename “A” to “B”. That name is already in use on line 2.')
  assert.equal(app.canvas.ownerDocument.activeElement, field(app, 'Variable name', 'B'))
  assertEditorSource(app.input, source)
  name(app, 'B', 'A')
  name(app, 'Line 5', 'P')
  field(app, 'Label', 's').value = 'Radius'
  submit(app)
  assert.equal(app.renamingForm.hidden, true)
  assert.equal(app.canvas.ownerDocument.activeElement, app.canvas)
  const renamed = 'B=(0,0)\nA=(2,0)\nF=(40,0)\nM=Midpoint(B,A)\nP = Point()\ns=Slider(0,5)'
  assertEditorSource(app.input, renamed)
  app.open(1)
  assert.equal(app.field('label').value, 'New origin')
  assert.equal(app.button(1).style['--object-color'], '#ab12cd')
  assert.equal(app.sliderLayer.children[0].children[1].dataset.tooltip, 'Radius=0')
  app.undo()
  assertEditorSource(app.input, source)
  app.open(1)
  assert.equal(app.field('label').value, 'Origin')
  assert.equal(app.sliderLayer.children[0].children[1].dataset.tooltip, 's=0')
  app.undo(true)
  assertEditorSource(app.input, renamed)
  app.open(1)
  assert.equal(app.field('label').value, 'New origin')
})

test('matching labels use one field and follow the variable name, including custom measurement captions', t => {
  const app = attributeApp(t, 'A=(0,0)\nB=(2,0)\nd=Distance(A,B)')
  app.open(1)
  app.set('label', 'A', 'input')
  app.open(3)
  app.set('label-visible', true)
  app.set('label', 'd', 'input')
  emit(app.renamingToggle, 'click')
  assert.equal(field(app, 'Label', 'A'), null)
  assert.equal(field(app, 'Label', 'd'), null)
  name(app, 'A', 'P')
  name(app, 'd', 'length')
  submit(app)
  assertEditorSource(app.input, 'P=(0,0)\nB=(2,0)\nlength=Distance(P,B)')
  app.open(1)
  assert.equal(app.field('label').value, 'P')
  app.open(3)
  assert.equal(app.field('label').value, 'length')
})

test('a duplicate draft names both objects and leaves their source unchanged', t => {
  const source = 'A=(0,0)\nPoint()'
  const app = attributeApp(t, source)
  emit(app.renamingToggle, 'click')
  name(app, 'A', 'P')
  name(app, 'Line 2', 'P')
  submit(app)
  assert.equal(app.renamingFields.status.textContent, 'Cannot rename “A” to “P”. That name was also requested for the object on line 2.')
  assert.equal(app.canvas.ownerDocument.activeElement, field(app, 'Variable name', 'Line 2'))
  assertEditorSource(app.input, source)
  assert.equal(app.renamingForm.hidden, false)
})

test('a conflict selects the occupied name and reveals its field after layout', t => {
  const app = attributeApp(t, 'X=(0,0)\nY=(40,0)')
  app.renamingFields.header.offsetHeight = 40
  app.renamingFields.objects.offsetHeight = 30
  emit(app.renamingToggle, 'click')
  const target = field(app, 'Variable name', 'Y')
  let revealed = 0
  target.scrollIntoView = () => { revealed++ }
  name(app, 'X', 'Y')
  submit(app)
  assert.equal(app.canvas.ownerDocument.activeElement, target)
  assert.equal(target.selectionStart, 0)
  assert.equal(target.selectionEnd, 1)
  app.browser.flush()
  assert.equal(revealed, 1)
  name(app, 'Y', 'X')
  submit(app)
  assertEditorSource(app.input, 'Y=(0,0)\nX=(40,0)')
})

test('conflicts focus the exact polygon side, or the draft when the name has no wizard field', t => {
  const app = attributeApp(t, 'A=(0,0)\nB=(2,0)\nC=(0,2)\na,b,c,shape=Polygon(A,B,C)\nn=7')
  emit(app.renamingToggle, 'click')
  name(app, 'A', 'a')
  submit(app)
  assert.equal(app.canvas.ownerDocument.activeElement, field(app, 'Variable name', 'a'))
  name(app, 'A', 'n')
  submit(app)
  assert.equal(app.canvas.ownerDocument.activeElement, field(app, 'Variable name', 'A'))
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
