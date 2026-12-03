/* Tests the editable trailing row across input, source updates, composition, and history. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'
import { browserFixture, emit, pointApp } from './helpers/app-fixture.mjs'

const { createEditor } = await import(moduleUrl('src/ui/editor/index.ts'))

for (const [source, expected] of [
  ['', ''], ['P=(1,2)', 'P=(1,2)\n'], ['P=(1,2)\n', 'P=(1,2)\n'],
  ['P=(1,2)\n\n', 'P=(1,2)\n\n'], ['P=(', 'P=(\n'],
]) test(`editor starts with an empty final row: ${JSON.stringify(source)}`, t => {
  const app = pointApp(t, source)
  assert.equal(app.input.value, expected)
  assert.equal(app.elements['.editor-line-numbers'].children.length, expected.split('\n').length)
  assert.equal(app.elements['.editor-completions'].children.at(-1).textContent, '')
})

test('typing in the final row keeps the caret before the new empty row and groups undo', t => {
  const app = pointApp(t, 'P=Point()')
  app.drag(500, 560)
  const offset = app.input.value.length
  app.input.selectionStart = app.input.selectionEnd = offset
  emit(app.input, 'beforeinput', { inputType: 'insertText' })
  app.input.setRangeText('n=2', offset, offset, 'end')
  emit(app.input, 'input')
  assert.equal(app.input.value, 'P=Point()\nn=2\n')
  assert.equal(app.input.selectionEnd, offset + 3)
  assert.equal(app.elements['.editor-position'].textContent, 'Ln 2, Col 4')
  assert.deepEqual(app.dots(), [[460, 300]])
  app.undo()
  assert.equal(app.input.value, 'P=Point()\n')
  assert.deepEqual(app.dots(), [[460, 300]])
  app.undo(true)
  assert.equal(app.input.value, 'P=Point()\nn=2\n')
  assert.deepEqual(app.dots(), [[460, 300]])
})

test('pasting and deleting the final newline preserve selection and existing blank rows', t => {
  const app = pointApp(t, '')
  app.input.value = 'n=2\n\nm=3'
  app.input.selectionStart = app.input.selectionEnd = app.input.value.length
  emit(app.input, 'input')
  assert.equal(app.input.value, 'n=2\n\nm=3\n')
  assert.equal(app.input.selectionEnd, 'n=2\n\nm=3'.length)
  app.input.selectionStart = app.input.selectionEnd = app.input.value.length
  emit(app.input, 'beforeinput', { inputType: 'deleteContentBackward' })
  app.input.setRangeText('', app.input.value.length - 1, app.input.value.length, 'end')
  emit(app.input, 'input')
  assert.equal(app.input.value, 'n=2\n\nm=3\n')
  assert.equal(app.input.selectionEnd, 'n=2\n\nm=3'.length)
  app.edit('n=2\n\n')
  assert.equal(app.input.value, 'n=2\n\n')
  app.edit('')
  assert.equal(app.input.value, '')
})

test('programmatic source updates preserve backward selections and scrolling', t => {
  browserFixture(t)
  const { panel, input, elements } = editorFixture('P=(1,2)')
  input.selectionStart = 2
  input.selectionEnd = 6
  input.selectionDirection = 'backward'
  const editor = createEditor(panel, () => {}, () => {})
  t.after(() => editor.dispose())
  const scroller = elements['.editor-input-scroll']
  scroller.scrollTop = 48
  scroller.scrollLeft = 32
  editor.setSource('P=(3,4)')
  assert.equal(input.value, 'P=(3,4)\n')
  assert.deepEqual([input.selectionStart, input.selectionEnd, input.selectionDirection], [2, 6, 'backward'])
  assert.deepEqual([scroller.scrollTop, scroller.scrollLeft], [48, 32])
  editor.setSource('P=(3,4)\n\n')
  assert.equal(input.value, 'P=(3,4)\n\n')
})

test('composition finishes before the editor appends a newline', t => {
  const app = pointApp(t, '')
  emit(app.input, 'compositionstart')
  app.input.value = 'n=2'
  app.input.selectionStart = app.input.selectionEnd = 3
  emit(app.input, 'input', { isComposing: true })
  assert.equal(app.input.value, 'n=2')
  emit(app.input, 'compositionend')
  assert.equal(app.input.value, 'n=2\n')
  assert.equal(app.input.selectionEnd, 3)
})
