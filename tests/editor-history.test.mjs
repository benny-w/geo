/* Exercises grouped text undo through the editor, document, and shared app history. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pointApp, emit } from './helpers/app-fixture.mjs'

function replace(app, text, inputType = 'insertText', start = app.input.selectionStart, end = app.input.selectionEnd) {
  app.input.selectionStart = start
  app.input.selectionEnd = end
  emit(app.input, 'beforeinput', { inputType, data: text })
  app.input.setRangeText(text, start, end, 'end')
  emit(app.input, 'input', { inputType, data: text })
}

function type(app, text) {
  for (const character of text) {
    replace(app, character)
    emit(app.input.ownerDocument, 'selectionchange')
    emit(app.input, 'keyup', { key: character })
  }
}

function clock(t) {
  let time = 1000
  t.mock.method(Date, 'now', () => time)
  return elapsed => { time += elapsed }
}

test('one typing burst undoes/redoes together and preserves internal point positions', t => {
  clock(t)
  const app = pointApp(t, 'P=Point()')
  app.drag(500, 560)
  const position = app.dots()
  app.input.selectionStart = app.input.selectionEnd = app.input.value.length
  type(app, 'n=123')
  assert.equal(app.input.value, 'P=Point()\nn=123\n')
  app.undo()
  assert.equal(app.input.value, 'P=Point()\n')
  assert.deepEqual(app.dots(), position)
  app.undo(true)
  assert.equal(app.input.value, 'P=Point()\nn=123\n')
  assert.deepEqual(app.dots(), position)
  app.undo()
  app.undo()
  assert.notDeepEqual(app.dots(), position)
})

test('typing groups use time since the previous edit and split at a 500ms pause', t => {
  const advance = clock(t)
  const app = pointApp(t, '')
  for (const character of 'n=12345') { type(app, character); advance(100) }
  advance(400)
  type(app, '67')
  app.undo()
  assert.equal(app.input.value, 'n=12345\n')
  app.undo()
  assert.equal(app.input.value, '')
  app.undo(true)
  app.undo(true)
  assert.equal(app.input.value, 'n=1234567\n')
})

for (const boundary of ['navigation', 'pointerdown', 'blur', 'selectionchange']) {
  test(`${boundary} starts a new typing group, including moving away and back`, t => {
    clock(t)
    const app = pointApp(t, '')
    type(app, 'n=12')
    if (boundary === 'navigation') {
      emit(app.input, 'keydown', { key: 'ArrowLeft' })
      emit(app.input, 'keydown', { key: 'ArrowRight' })
    } else if (boundary === 'selectionchange') {
      app.input.selectionStart = app.input.selectionEnd = 2
      emit(app.input.ownerDocument, 'selectionchange')
      app.input.selectionStart = app.input.selectionEnd = 4
      emit(app.input.ownerDocument, 'selectionchange')
    } else emit(app.input, boundary)
    type(app, '34')
    app.undo()
    assert.equal(app.input.value, 'n=12\n')
    app.undo()
    assert.equal(app.input.value, '')
  })
}

test('editing elsewhere splits typing even without selection events', t => {
  clock(t)
  const app = pointApp(t, '')
  type(app, 'n=12')
  app.input.selectionStart = app.input.selectionEnd = 2
  type(app, '34')
  app.undo()
  assert.equal(app.input.value, 'n=12\n')
  app.undo()
  assert.equal(app.input.value, '')
})

for (const direction of ['Backward', 'Forward']) {
  test(`repeated ${direction.toLowerCase()} deletion groups separately from typing`, t => {
    clock(t)
    const app = pointApp(t, '')
    type(app, 'n=12345')
    if (direction === 'Forward') app.input.selectionStart = app.input.selectionEnd = 2
    for (let i = 0; i < 3; i++) {
      const caret = app.input.selectionStart
      // beforeinput observes the collapsed caret, before native deletion.
      emit(app.input, 'beforeinput', { inputType: `deleteContent${direction}` })
      app.input.setRangeText('', direction === 'Backward' ? caret - 1 : caret,
        direction === 'Backward' ? caret : caret + 1, 'end')
      emit(app.input, 'input')
    }
    const deleted = app.input.value
    type(app, '9')
    app.undo()
    assert.equal(app.input.value, deleted)
    app.undo()
    assert.equal(app.input.value, 'n=12345\n')
    app.undo()
    assert.equal(app.input.value, '')
    app.undo(true)
    app.undo(true)
    assert.equal(app.input.value, deleted)
  })
}

for (const inputType of ['insertFromPaste', 'insertReplacementText', 'insertText']) {
  test(`${inputType} replacement stays separate from neighboring typing`, t => {
    clock(t)
    const app = pointApp(t, '')
    type(app, 'n=12')
    const replacingSelection = inputType === 'insertText'
    replace(app, '34', inputType, replacingSelection ? 2 : 4, 4)
    const replaced = app.input.value
    type(app, '56')
    app.undo()
    assert.equal(app.input.value, replaced)
    app.undo()
    assert.equal(app.input.value, 'n=12\n')
    app.undo()
    assert.equal(app.input.value, '')
  })
}

test('newlines and comment commands separate typing bursts', t => {
  clock(t)
  const app = pointApp(t, '')
  type(app, 'n=12')
  replace(app, '\n', 'insertLineBreak')
  type(app, 'm=34')
  emit(app.input, 'keydown', { key: '/', ctrlKey: true })
  type(app, '56')
  app.undo()
  assert.equal(app.input.value, 'n=12\n// m=34\n')
  app.undo()
  assert.equal(app.input.value, 'n=12\nm=34\n')
  app.undo()
  assert.equal(app.input.value, 'n=12\n\n')
  app.undo()
  assert.equal(app.input.value, 'n=12\n')
  app.undo()
  assert.equal(app.input.value, '')
})

test('composition replacements and the maintained trailing row undo as one step', t => {
  clock(t)
  const app = pointApp(t, '')
  emit(app.input, 'compositionstart')
  replace(app, 'n', 'insertCompositionText')
  replace(app, 'n=1', 'insertCompositionText', 0, 1)
  replace(app, 'n=12', 'insertCompositionText', 0, 3)
  emit(app.input, 'compositionend')
  assert.equal(app.input.value, 'n=12\n')
  type(app, '34')
  app.undo()
  assert.equal(app.input.value, 'n=12\n')
  app.undo()
  assert.equal(app.input.value, '')
  app.undo(true)
  assert.equal(app.input.value, 'n=12\n')
})

test('canvas actions keep separate steps between nearby typing bursts', t => {
  clock(t)
  const app = pointApp(t, '')
  type(app, 'n=12')
  emit(app.axesToggle, 'click')
  type(app, '34')
  app.undo()
  assert.equal(app.input.value, 'n=12\n')
  assert.equal(app.axesToggle.attributes['aria-pressed'], 'true')
  app.undo()
  assert.equal(app.axesToggle.attributes['aria-pressed'], 'false')
  app.undo()
  assert.equal(app.input.value, '')
})

test('typing after undo or redo creates a new group and discards abandoned redo', t => {
  clock(t)
  const app = pointApp(t, '')
  type(app, 'n=12')
  app.undo()
  app.undo(true)
  app.input.selectionStart = app.input.selectionEnd = 4
  type(app, '34')
  app.undo()
  assert.equal(app.input.value, 'n=12\n')
  app.input.selectionStart = app.input.selectionEnd = 4
  type(app, '56')
  app.undo(true)
  assert.equal(app.input.value, 'n=1256\n')
  app.undo()
  assert.equal(app.input.value, 'n=12\n')
  app.undo()
  assert.equal(app.input.value, '')
})

test('a typed rename and all automatic reference updates undo together', t => {
  clock(t)
  const app = pointApp(t, 'A=(1,2)\nB=A')
  app.input.selectionStart = app.input.selectionEnd = 1
  type(app, 'bc')
  assert.equal(app.input.value, 'Abc=(1,2)\nB=Abc\n')
  assert.equal(app.errors.textContent, '')
  app.undo()
  assert.equal(app.input.value, 'A=(1,2)\nB=A\n')
  app.undo(true)
  assert.equal(app.input.value, 'Abc=(1,2)\nB=Abc\n')
})

test('refresh retains whole typing chunks and starts a fresh group', t => {
  clock(t)
  const entries = new Map()
  const storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) }
  let app = pointApp(t, '', storage)
  type(app, 'n=123456789')
  app.flush()
  app.dispose()
  app = pointApp(t, '', storage)
  assert.equal(app.input.value, 'n=123456789\n')
  app.input.selectionStart = app.input.selectionEnd = 11
  type(app, '0')
  app.undo()
  assert.equal(app.input.value, 'n=123456789\n')
  app.undo()
  assert.equal(app.input.value, '')
  app.undo(true)
  assert.equal(app.input.value, 'n=123456789\n')
  app.dispose()
})
