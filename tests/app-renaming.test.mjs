/* Editor renames keep drawing state and form one history step with all reference edits. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { attributeApp, emit, pointApp } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'

test('renaming a GUI-created line endpoint updates its definition on the first editor edit', t => {
  const app = pointApp(t, '')
  emit(app.tools.line, 'click')
  for (const x of [500, 620]) {
    app.pointer('pointerdown', x)
    app.pointer('pointerup', x)
  }
  const source = 'A = (0, 0)\nB = (2, 0)\na = Line(A, B)'
  assertEditorSource(app.input, source)
  const dots = app.dots()
  app.edit(app.input.value.replace('A =', 'P ='), { start: 0, end: 1 })
  const renamed = 'P = (0, 0)\nB = (2, 0)\na = Line(P, B)'
  assertEditorSource(app.input, renamed)
  assert.equal(app.errors.textContent, '')
  assert.deepEqual(app.dots(), dots)
  app.undo()
  assertEditorSource(app.input, source)
  app.undo(true)
  assertEditorSource(app.input, renamed)
  assert.equal(app.errors.textContent, '')
})

test('renaming in the editor updates references, retains appearance, and undoes and saves as one edit', t => {
  let saved
  const storage = { getItem: () => saved ?? null, setItem: (_key, value) => { saved = value } }
  const source = 'A=Point()\nB=(2,0)\ng=Line(A,B)\nC=A\nA\nGraph("x=A.x")'
  const app = attributeApp(t, source, storage)
  app.drag(500, 560, 260)
  app.open(4)
  app.color(2)
  const aliasColor = app.button(4).style['--object-color']
  app.open(5)
  app.set('size', '14')
  app.open(3)
  app.set('extent-mode', 'points')
  const dots = app.dots()
  app.input.focus()
  app.input.selectionStart = 0
  app.input.selectionEnd = 1
  emit(app.input, 'beforeinput', { inputType: 'insertText' })
  app.input.value = app.input.value.replace('A=Point()', 'LongName=Point()')
  app.input.selectionStart = app.input.selectionEnd = 8
  app.elements['.editor-input-scroll'].scrollLeft = 15
  emit(app.input, 'input')
  const renamed = 'LongName=Point()\nB=(2,0)\ng=Line(LongName,B)\nC=LongName\nLongName\nGraph("x=LongName.x")'
  assertEditorSource(app.input, renamed)
  assert.equal(app.errors.textContent, '')
  assert.equal(app.input.selectionStart, 8)
  assert.equal(app.input.selectionEnd, 8)
  assert.equal(app.elements['.editor-input-scroll'].scrollLeft, 15)
  assert.equal(app.button(4).style['--object-color'], aliasColor)
  app.open(5)
  assert.equal(app.field('size').value, '14')
  app.open(3)
  assert.equal(app.field('extent-from').value, 'name:LongName')
  assert.deepEqual(app.dots(), dots)
  app.undo()
  assertEditorSource(app.input, source)
  app.open(3)
  assert.equal(app.field('extent-from').value, 'name:A')
  app.undo(true)
  assertEditorSource(app.input, renamed)
  emit(app.browser.window, 'pagehide')
  app.dispose()
  const restored = pointApp(t, '', storage)
  assertEditorSource(restored.input, renamed)
  assert.equal(restored.errors.textContent, '')
  restored.undo()
  assertEditorSource(restored.input, source)
  restored.undo(true)
  assertEditorSource(restored.input, renamed)
  restored.dispose()
})

test('typing a new name after deleting the old name updates references', t => {
  const app = pointApp(t, 'A=(1,2)\nB=A')
  app.edit('=(1,2)\nB=A\n', { start: 0, end: 1 })
  app.edit('P=(1,2)\nB=A\n', { start: 0, end: 0 })
  assertEditorSource(app.input, 'P=(1,2)\nB=P')
  assert.equal(app.errors.textContent, '')
  app.edit('P1=(1,2)\nB=P\n', { start: 1, end: 1 })
  assertEditorSource(app.input, 'P1=(1,2)\nB=P1')
  app.undo()
  assertEditorSource(app.input, 'P=(1,2)\nB=P')
})
