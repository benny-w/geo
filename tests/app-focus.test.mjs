/* Native editing stays local to fields; document shortcuts belong to its surfaces. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pointApp, emit } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'

function key(doc, properties) {
  const event = Object.assign(new Event('keydown', { cancelable: true }), properties)
  doc.dispatchEvent(event)
  return event
}

for (const modifier of ['ctrlKey', 'metaKey']) {
  test(`${modifier} undo and redo leave other fields alone and work in the editor, canvas, and toolbar`, t => {
    const app = pointApp(t, 'A=(0,0)'), doc = app.input.ownerDocument
    app.edit('A=(2,0)')
    for (const focused of [doc.createElement('input'), doc.createElement('textarea'), doc.createElement('select'),
      Object.assign(doc.createElement('div'), { isContentEditable: true }), app.toolSearch.input, null]) {
      doc.activeElement = focused
      for (const letter of ['z', 'y']) {
        assert.equal(key(doc, { key: letter, [modifier]: true }).defaultPrevented, false)
        assertEditorSource(app.input, 'A=(2,0)')
        assert.equal(doc.activeElement, focused)
      }
    }
    doc.activeElement = app.input
    assert.equal(key(doc, { key: 'z', [modifier]: true }).defaultPrevented, true)
    assertEditorSource(app.input, 'A=(0,0)')
    app.canvas.focus()
    assert.equal(key(doc, { key: 'z', [modifier]: true, shiftKey: true }).defaultPrevented, true)
    assertEditorSource(app.input, 'A=(2,0)')
    app.tools.point.focus()
    assert.equal(key(doc, { key: 'z', [modifier]: true }).defaultPrevented, true)
    assertEditorSource(app.input, 'A=(0,0)')
    assert.equal(key(doc, { key: 'y', [modifier]: true }).defaultPrevented, true)
    assertEditorSource(app.input, 'A=(2,0)')
  })
}

test('typing in another field cannot select a tool or cancel a pending construction', t => {
  const app = pointApp(t, ''), doc = app.input.ownerDocument
  emit(app.tools.line, 'click')
  app.pointer('pointerdown', 500); app.pointer('pointerup', 500)
  const pending = app.input.value
  const input = doc.createElement('input')
  doc.activeElement = input
  for (const properties of [{ key: 'Backspace' }, { key: 'Delete' }, { key: 'Escape' },
    { key: 'a', ctrlKey: true }, { key: 'p', code: 'KeyP', ctrlKey: true, altKey: true },
    { key: 'k', code: 'KeyK', ctrlKey: true }]) {
    assert.equal(key(doc, properties).defaultPrevented, false)
    assert.equal(app.input.value, pending)
    assert.equal(app.commandDialog.hidden, false)
    assert.equal(doc.activeElement, input)
  }
  app.canvas.focus()
  assert.equal(key(doc, { key: 'Escape' }).defaultPrevented, true)
  assertEditorSource(app.input, '')
})

test('canvas select-all still works while a numeric construction is waiting for input', t => {
 const app = pointApp(t, 'A=(0,0)'), doc = app.input.ownerDocument
 emit(app.tools.circleRadius, 'click')
 app.pointer('pointerdown', 620); app.pointer('pointerup', 620)
 assert.equal(app.numberInput.hidden, false)
 doc.activeElement = app.numberField
 assert.equal(key(doc, { key: 'a', ctrlKey: true }).defaultPrevented, false)
 assert.equal(app.numberInput.hidden, false)
 app.canvas.focus()
 assert.equal(key(doc, { key: 'a', ctrlKey: true }).defaultPrevented, true)
 assert.equal(app.numberInput.hidden, true)
 assertEditorSource(app.input, 'A=(0,0)')
 assert.equal(key(doc, { key: 'a', ctrlKey: true, shiftKey: true }).defaultPrevented, false)
})

test('Step 1 Escape respects unrelated fields, search, composition, and handled or modified keys', t => {
 const app = pointApp(t, ''), doc = app.input.ownerDocument
 emit(app.tools.line, 'click')
 for (const focused of [doc.createElement('input'), doc.createElement('textarea'), doc.createElement('select'), app.toolSearch.input]) {
  doc.activeElement = focused
  assert.equal(key(doc, { key: 'Escape' }).defaultPrevented, false)
  assert.equal(app.commandDialog.hidden, false)
  assert.equal(doc.activeElement, focused)
 }
 app.canvas.focus()
 for (const properties of [{ isComposing: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
  assert.equal(key(doc, { key: 'Escape', ...properties }).defaultPrevented, false)
  assert.equal(app.commandDialog.hidden, false)
 }
 const handled = new Event('keydown', { cancelable: true }); handled.key = 'Escape'; handled.preventDefault()
 doc.dispatchEvent(handled)
 assert.equal(app.commandDialog.hidden, false)
 doc.activeElement = app.input
 assert.equal(key(doc, { key: 'Escape' }).defaultPrevented, true)
 assert.equal(app.commandDialog.hidden, true)
 assert.equal(app.tools.pointer.attributes['aria-pressed'], 'true')
})
