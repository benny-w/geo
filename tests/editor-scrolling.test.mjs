/* Covers caret clearance, blank rows, edited source, wheel gestures, and cleanup. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'
import { browserFixture, emit } from './helpers/app-fixture.mjs'

const { createEditor } = await import(moduleUrl('src/ui/editor/index.ts'))
const { runProgram } = await import(moduleUrl('src/language/program.ts'))

function scrollingEditor(t, source, normalize = source => source) {
  browserFixture(t)
  const style = Object.getOwnPropertyDescriptor(globalThis, 'getComputedStyle')
  Object.defineProperty(globalThis, 'getComputedStyle', { configurable: true, value: () => ({ lineHeight: '24px' }) })
  t.after(() => {
    if (style) Object.defineProperty(globalThis, 'getComputedStyle', style)
    else delete globalThis.getComputedStyle
  })
  const fixture = editorFixture(source)
  const { panel, input, elements } = fixture
  const doc = panel.ownerDocument
  const scroller = elements['.editor-input-scroll']
  const size = elements['.editor-input-size']
  const text = {}
  Object.defineProperty(size, 'firstChild', { get: () => text })
  scroller.clientHeight = 144
  let scrollTop = 0
  Object.defineProperties(scroller, {
    scrollHeight: { get: () => (size.textContent.split('\n').length + 1) * 24 },
    scrollTop: { get: () => scrollTop, set: value => { scrollTop = Math.max(0, Math.min(value, scroller.scrollHeight - scroller.clientHeight)) } },
  })
  scroller.getBoundingClientRect = () => ({ left: 50, top: 20 })
  size.getBoundingClientRect = () => ({ top: 20 - scroller.scrollTop })
  doc.createRange = () => {
    let offset = 0
    let end = 0
    return {
      setStart(node, next) {
        assert.equal(node, text)
        assert.ok(next <= size.textContent.length, 'the source mirror must be current')
        offset = next
      },
      setEnd(node, next) {
        assert.equal(node, text)
        end = next
      },
      collapse() { end = offset },
      getBoundingClientRect() {
        if (end > offset) return { width: (end - offset) * 8 }
        const before = size.textContent.slice(0, offset).split('\n')
        // Some browsers return no rectangle for a collapsed range on an empty row.
        if (!before.at(-1)) return { left: 0, right: 0, top: 0, bottom: 0, height: 0 }
        const left = 50 + before.at(-1).length * 8 - scroller.scrollLeft
        const top = 24 + (before.length - 1) * 24 - scroller.scrollTop
        return { left, right: left, top, bottom: top + 16, height: 16 }
      },
    }
  }
  const editor = createEditor(panel, source => {
    editor.setSource(normalize(source))
    editor.render(runProgram(editor.source), new Map())
  }, () => {})
  t.after(() => editor.dispose())
  editor.render(runProgram(editor.source), new Map())
  doc.activeElement = input
  const caretRow = () => input.value.slice(0, input.selectionEnd).split('\n').length - 1
  return {
    ...fixture, editor, scroller,
    move(offset) {
      input.selectionStart = input.selectionEnd = offset
      emit(doc, 'selectionchange')
    },
    insert(text, inputType = 'insertText') {
      emit(input, 'beforeinput', { inputType })
      input.setRangeText(text, input.selectionStart, input.selectionEnd, 'end')
      emit(input, 'input')
    },
    caretTop: () => caretRow() * 24 - scroller.scrollTop,
    caretBottom: () => (caretRow() + 1) * 24 - scroller.scrollTop,
  }
}

test('Enter near the bottom reveals the full blank row and the following empty row', t => {
  const app = scrollingEditor(t, '1\n'.repeat(20))
  app.move(app.input.value.length - 1)
  app.insert('\n', 'insertLineBreak')
  assert.equal(app.input.value, '1\n'.repeat(20) + '\n')
  assert.equal(app.scroller.scrollTop, app.scroller.scrollHeight - app.scroller.clientHeight - 24)
  assert.equal(app.caretBottom() + 24, app.scroller.clientHeight)
  for (let i = 0; i < 3; i++) {
    app.scroller.scrollLeft = 80
    app.move(app.input.value.length)
    app.insert('\n', 'insertLineBreak')
    assert.equal(app.scroller.scrollTop, app.scroller.scrollHeight - app.scroller.clientHeight)
    assert.equal(app.scroller.scrollLeft, 0)
    assert.equal(app.caretBottom() + 24, app.scroller.clientHeight)
  }
})

test('typing and pasting reveal the caret after application source updates', t => {
  const app = scrollingEditor(t, '1\n'.repeat(20), source => source.replace('x', 'longer'))
  app.move(app.input.value.length)
  app.scroller.scrollTop = 0
  app.insert('x')
  assert.equal(app.input.value, '1\n'.repeat(20) + 'longer\n')
  assert.equal(app.input.selectionEnd, app.input.value.length - 1)
  assert.equal(app.caretBottom() + 24, app.scroller.clientHeight)
  app.insert('\n2\n3\n4', 'insertFromPaste')
  assert.equal(app.caretBottom() + 24, app.scroller.clientHeight)
})

test('selection navigation reveals nearby rows while manual scrolling stays put', t => {
  const app = scrollingEditor(t, '1\n'.repeat(20))
  app.move(app.input.value.length)
  app.move(16)
  assert.equal(app.caretTop(), 24)
  app.scroller.scrollTop = 0
  emit(app.panel.ownerDocument, 'selectionchange')
  emit(app.input, 'keyup')
  assert.equal(app.scroller.scrollTop, 0)
  app.move(18)
  assert.equal(app.caretBottom() + 24, app.scroller.clientHeight)
  app.move(0)
  assert.equal(app.scroller.scrollTop, 0)
})

test('short documents do not scroll unnecessarily', t => {
  const app = scrollingEditor(t, '1\n')
  app.move(app.input.value.length)
  app.insert('\n', 'insertLineBreak')
  app.insert('2')
  assert.equal(app.scroller.scrollTop, 0)
})

test('wheel gestures over gutters and results scroll the editor and stop after disposal', t => {
  const app = scrollingEditor(t, '1\n'.repeat(20))
  for (const selector of ['.editor-gutter', '.editor-visibility', '.editor-results']) {
    const column = app.elements[selector]
    emit(column, 'wheel', { deltaX: 0, deltaY: 24, deltaMode: 0 })
    assert.equal(app.scroller.scrollTop, 24)
    emit(column, 'wheel', { deltaX: 0, deltaY: 24, deltaMode: 0, ctrlKey: true })
    assert.equal(app.scroller.scrollTop, 24)
    app.scroller.scrollTop = 0
  }
  app.editor.dispose()
  emit(app.elements['.editor-gutter'], 'wheel', { deltaX: 0, deltaY: 24, deltaMode: 0 })
  app.move(app.input.value.length)
  assert.equal(app.scroller.scrollTop, 0)
})

function startSelection(app, start, end, direction = 'forward') {
  emit(app.input, 'pointerdown', { button: 0, pointerId: 1, pointerType: 'mouse' })
  app.input.selectionStart = start
  app.input.selectionEnd = end
  app.input.selectionDirection = direction
  emit(app.panel.ownerDocument, 'selectionchange')
}

test('dragging across a short line cannot autoscroll toward a longer line', t => {
  const long = '1' + '+1'.repeat(100)
  const app = scrollingEditor(t, `${long}\nshort=123\n`)
  const start = long.length + 1
  for (const direction of ['forward', 'backward']) {
    startSelection(app, start, start + 9, direction)
    for (let i = 0; i < 3; i++) {
      app.scroller.scrollLeft = 600
      emit(app.scroller, 'scroll')
      assert.equal(app.scroller.scrollLeft, 0)
      assert.deepEqual([app.input.selectionStart, app.input.selectionEnd], [start, start + 9])
    }
    emit(app.panel.ownerDocument, 'pointerup', { pointerId: 1 })
  }
})

test('selecting a long line still scrolls far enough to reveal its endpoint', t => {
  const longest = '1' + '+1'.repeat(200)
  const line = '1' + '+1'.repeat(40)
  const app = scrollingEditor(t, `${longest}\n${line}\n`)
  startSelection(app, longest.length + 1, longest.length + 1 + line.length)
  app.scroller.scrollLeft = 2000
  emit(app.scroller, 'scroll')
  assert.equal(app.scroller.scrollLeft, line.length * 8 + 24 - app.scroller.clientWidth)
})

test('multiline selection and manual horizontal scrolling retain the full document range', t => {
  const source = '1' + '+1'.repeat(200) + '\nshort=123\n'
  const app = scrollingEditor(t, source)
  startSelection(app, 0, source.length - 1)
  app.scroller.scrollLeft = 1200
  emit(app.scroller, 'scroll')
  assert.equal(app.scroller.scrollLeft, 1200)
  emit(app.panel.ownerDocument, 'pointerup', { pointerId: 1 })
  app.input.selectionStart = source.length - 6
  app.input.selectionEnd = source.length - 1
  emit(app.panel.ownerDocument, 'selectionchange')
  app.scroller.scrollLeft = 1200
  emit(app.scroller, 'scroll')
  assert.equal(app.scroller.scrollLeft, 1200)
})

test('backward mouse selection with native direction none follows the moving left endpoint', t => {
  const line = '// ' + 'abcdefghijklmnopqrstuvwxyz'.repeat(12)
  const app = scrollingEditor(t, `${line}\n`)
  app.move(line.length)
  emit(app.input, 'pointerdown', { button: 0, pointerId: 1, pointerType: 'mouse' })
  // The browser places the initial caret after pointerdown's handlers run.
  app.input.selectionStart = app.input.selectionEnd = line.length - 1
  emit(app.panel.ownerDocument, 'selectionchange')
  const end = app.input.selectionEnd
  let previous = app.scroller.scrollLeft
  for (let start = end - 10; start >= 0; start -= 10) {
    app.input.selectionStart = start
    app.input.selectionDirection = 'none'
    emit(app.panel.ownerDocument, 'selectionchange')
    assert.ok(app.scroller.scrollLeft <= previous)
    previous = app.scroller.scrollLeft
    assert.equal(app.input.selectionEnd, end)
  }
  app.input.selectionStart = 0
  emit(app.panel.ownerDocument, 'selectionchange')
  assert.equal(app.scroller.scrollLeft, 0)
  emit(app.panel.ownerDocument, 'pointerup', { pointerId: 1 })
  emit(app.input, 'select')
  assert.equal(app.scroller.scrollLeft, 0)
  app.move(line.length)
  assert.ok(app.scroller.scrollLeft > 0, 'keyboard caret navigation still reveals the line end')
})

test('selection scroll bounds end on release, cancellation, focus loss, and disposal', t => {
  const source = '1' + '+1'.repeat(100) + '\nshort=123\n'
  const app = scrollingEditor(t, source)
  const doc = app.panel.ownerDocument
  const finish = [
    () => emit(doc, 'pointerup', { pointerId: 1 }),
    () => emit(doc, 'pointercancel', { pointerId: 1 }),
    () => emit(app.input, 'blur'),
    () => emit(window, 'blur'),
    () => app.editor.dispose(),
  ]
  for (const end of finish) {
    startSelection(app, source.length - 9, source.length - 1)
    emit(doc, 'pointerup', { pointerId: 2 })
    app.scroller.scrollLeft = 500
    emit(app.scroller, 'scroll')
    assert.equal(app.scroller.scrollLeft, 0)
    end()
    app.scroller.scrollLeft = 500
    emit(app.scroller, 'scroll')
    assert.equal(app.scroller.scrollLeft, 500)
  }
})

test('touch gestures and secondary clicks do not enable selection scroll bounds', t => {
  const source = '1' + '+1'.repeat(100) + '\nshort=123\n'
  const app = scrollingEditor(t, source)
  app.move(source.length - 2)
  for (const gesture of [{ pointerType: 'touch', button: 0 }, { pointerType: 'mouse', button: 2 }]) {
    emit(app.input, 'pointerdown', { ...gesture, pointerId: 1 })
    app.scroller.scrollLeft = 500
    emit(app.scroller, 'scroll')
    assert.equal(app.scroller.scrollLeft, 500)
  }
})
