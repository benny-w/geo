/* Sticky-note persistence, editing, positioning, math, and cancellation regressions. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { emit, pointApp } from './helpers/app-fixture.mjs'
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { emptyWorkspace } = await import(moduleUrl('src/project-storage.ts'))
const { encodeWorkspace, decodeWorkspace } = await import(moduleUrl('src/workspace-storage.ts'))
const { commentMarkup } = await import(moduleUrl('src/ui/comments/math.ts'))

function workspace() {
  const document = createDocument('A=(0,0)')
  document.insertComment({ x: 1, y: 2 })
  document.updateComment('comment-1', { text: 'Area: $a^2$' })
  return { ...emptyWorkspace(), document: document.snapshot() }
}

test('comments retain independent source, immutable snapshots, and saved history', () => {
  const state = workspace(), document = createDocument()
  document.restore(state.document)
  const position = { x: 5, y: 6 }
  document.updateComment('comment-1', { position, width: 480, height: 720, color: '#123456', backgroundColor: '#abcdef', text: '$$\\frac{1}{2}$$', minimized: true })
  position.x = 99
  assert.deepEqual(document.comments[0].position, { x: 5, y: 6 })
  assert.deepEqual(state.document.comments[0].position, { x: 1, y: 2 })
  document.updateSource('B=(4,3)')
  assert.equal(document.comments[0].minimized, true)
  const current = { ...state, document: document.snapshot() }
  const restored = decodeWorkspace(encodeWorkspace({ ...current, history: { entries: [state, current], index: 1 } }))
  assert.deepEqual(restored.document.comments, document.comments)
  assert.deepEqual(restored.history.entries[0].document.comments, state.document.comments)
  for (const change of [{ position: { x: Infinity, y: 0 } }, { text: 'x'.repeat(10001) }, { minimized: 'yes' },
    { width: Infinity }, { width: 179 }, { width: 1201 }, { height: Infinity }, { height: 89 },
    { color: 'red' }, { backgroundColor: '#fff' }, { color: 42 }]) {
    assert.equal(document.updateComment('comment-1', change), false)
  }
  assert.equal(document.insertComment({ x: NaN, y: 0 }), undefined)
  assert.equal(document.updateComment('missing', { text: 'no' }), false)
  assert.equal(document.deleteComment('comment-1'), true)
  assert.equal(document.deleteComment('comment-1'), false)
  document.restore(state.document)
  assert.equal(document.comments.length, 1)
})

test('invalid note data is rejected and old projects without notes still load', () => {
  const state = workspace()
  for (const change of [{ position: { x: 'bad', y: 0 } }, { text: 5 }, { id: '' }, { minimized: 1 },
    { width: '480' }, { width: -1 }, { height: '214' }, { height: -1 }, { color: 'red' }, { backgroundColor: 'url(evil)' }, { color: null }]) {
    const raw = JSON.parse(encodeWorkspace(state))
    Object.assign(raw.document.comments[0], change)
    assert.throws(() => decodeWorkspace(JSON.stringify(raw)), /comments/)
  }
  const raw = JSON.parse(encodeWorkspace(state))
  raw.document.comments.push(raw.document.comments[0])
  assert.throws(() => decodeWorkspace(JSON.stringify(raw)), /comments/)
  delete raw.document.comments
  assert.equal(decodeWorkspace(JSON.stringify(raw)).document.comments, undefined)
})

test('comment math renders inline and display TeX while preserving literal text and malformed formulas', () => {
  const markup = commentMarkup('Area <script>alert(1)</script>: $\\frac{a^2}{2}$\n$$x+y=z$$')
  assert.match(markup, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.doesNotMatch(markup, /<script/)
  assert.match(markup, /class="katex"/)
  assert.match(markup, /class="katex-display"/)
  assert.match(markup, /<mfrac>/)
  assert.match(commentMarkup('\\(x^2\\) and \\[y^2\\]'), /katex-display/)
  assert.equal(commentMarkup('Costs \\$5; unfinished $x'), 'Costs $5; unfinished $x')
  assert.match(commentMarkup('$\\frac{bad$'), /katex-error/)
  assert.doesNotMatch(commentMarkup('$\\href{javascript:alert(1)}{click}$'), /href="javascript:/)
  assert.doesNotMatch(commentMarkup('$\\includegraphics{https://example.com/a.png}$'), /<img/)
})

function noteApp(t, initial = workspace()) {
  let saved
  const app = pointApp(t, '', undefined, { initial, save(state) { saved = state } })
  app.browser.flush()
  const current = () => { app.flush(); return saved.document.comments?.[0] }
  const note = () => app.commentLayer.children[0]
  const field = name => note().querySelector(`.comment-${name}`)
  const click = name => { emit(field(name), 'click'); app.browser.flush() }
  return { ...app, current, note, field, click, saved() { app.flush(); return saved } }
}

test('note headers omit hover tips and retain their accessible move label', t => {
  const app = noteApp(t)
  for (const minimized of [false, true]) {
    const handle = app.field('handle')
    assert.equal(handle.getAttribute('aria-label'), 'Move note')
    assert.ok(!handle.title)
    assert.ok(!handle.dataset.tooltip)
    if (!minimized) app.click('toggle')
  }
})

test('new notes open for editing, render formulas, minimize, delete, and undo as independent edits', t => {
  const app = noteApp(t, emptyWorkspace())
  emit(app.commentInsert, 'click'); app.browser.flush()
  assert.equal(app.input.value.trim(), '')
  assert.equal(app.field('input').hidden, false)
  assert.equal(app.field('input').ownerDocument.activeElement, app.field('input'))
  for (const text of ['Area', 'Area: $a^2$']) {
    const input = app.field('input')
    input.selectionStart = input.selectionEnd = (input.value ?? '').length
    emit(input, 'beforeinput', { inputType: 'insertText' })
    input.value = text; input.selectionStart = input.selectionEnd = text.length
    emit(app.field('input'), 'input'); app.browser.flush()
  }
  app.click('edit')
  assert.equal(app.field('input').hidden, true)
  assert.match(app.field('preview').innerHTML, /class="katex"/)
  app.undo(); app.browser.flush()
  assert.equal(app.current().text, '')
  app.undo(true); app.browser.flush()
  assert.equal(app.current().text, 'Area: $a^2$')
  app.click('toggle')
  assert.equal(app.current().minimized, true)
  assert.equal(app.note().classList.contains('minimized'), true)
  assert.equal(app.field('body').hidden, true)
  assert.equal(app.field('toggle').getAttribute('aria-expanded'), 'false')
  app.undo(); app.browser.flush()
  assert.equal(app.field('body').hidden, false)
  assert.equal(app.note().classList.contains('minimized'), false)
  app.click('delete')
  assert.equal(app.current(), undefined)
  app.undo(); app.browser.flush()
  assert.equal(app.current().text, 'Area: $a^2$')
})

function replaceNote(app, text, inputType = 'insertText', start, end) {
  const input = app.field('input')
  start ??= input.selectionStart ?? input.value.length
  end ??= input.selectionEnd ?? start
  input.selectionStart = inputType === 'deleteContentBackward' ? end : start
  input.selectionEnd = inputType === 'deleteContentForward' ? start : end
  emit(input, 'beforeinput', { inputType, data: text })
  input.value = input.value.slice(0, start) + text + input.value.slice(end)
  input.selectionStart = input.selectionEnd = start + text.length
  emit(input, 'input', { inputType, data: text }); app.browser.flush()
}
function typeNote(app, text) {
  for (const character of text) {
    replaceNote(app, character)
    emit(app.input.ownerDocument, 'selectionchange')
    emit(app.field('input'), 'keyup', { key: character })
  }
}
function noteHistory(app, redo = false, meta = false) {
  emit(app.input.ownerDocument, 'keydown', { key: 'z', ctrlKey: !meta, metaKey: meta, shiftKey: redo })
  app.browser.flush()
}
function editingApp(t) {
  const initial = workspace(); initial.document.comments[0] = { ...initial.document.comments[0], text: '' }
  const app = noteApp(t, initial)
  app.click('edit'); app.field('input').selectionStart = app.field('input').selectionEnd = 0
  return app
}

test('note shortcuts undo typing bursts and preserve editing focus for redo and new branches', t => {
  let time = 1000
  t.mock.method(Date, 'now', () => time)
  const app = editingApp(t), input = app.field('input')
  typeNote(app, 'First burst')
  time += 500
  typeNote(app, ' second burst')
  noteHistory(app)
  assert.equal(app.current().text, 'First burst')
  assert.equal(input.ownerDocument.activeElement, input)
  assert.equal(input.hidden, false)
  noteHistory(app, true, true)
  assert.equal(app.current().text, 'First burst second burst')
  noteHistory(app)
  input.selectionStart = input.selectionEnd = input.value.length
  typeNote(app, ' revised')
  noteHistory(app, true)
  assert.equal(app.current().text, 'First burst revised')
  noteHistory(app)
  assert.equal(app.current().text, 'First burst')
  noteHistory(app)
  assert.equal(app.current().text, '')
})

for (const boundary of ['navigation', 'pointerdown', 'blur', 'selectionchange']) {
  test(`note ${boundary} separates typing groups`, t => {
    t.mock.method(Date, 'now', () => 1000)
    const app = editingApp(t), input = app.field('input')
    typeNote(app, 'first')
    if (boundary === 'navigation') emit(input, 'keydown', { key: 'ArrowLeft' })
    else if (boundary === 'selectionchange') {
      input.selectionStart = input.selectionEnd = 0
      emit(input.ownerDocument, 'selectionchange')
      input.selectionStart = input.selectionEnd = 5
      emit(input.ownerDocument, 'selectionchange')
    } else emit(input, boundary)
    typeNote(app, 'second')
    noteHistory(app)
    assert.equal(app.current().text, 'first')
    noteHistory(app)
    assert.equal(app.current().text, '')
  })
}

test('note paste, newlines, deletion, and composition form separate undo chunks', t => {
  t.mock.method(Date, 'now', () => 1000)
  const app = editingApp(t), input = app.field('input')
  typeNote(app, 'first')
  replaceNote(app, ' pasted', 'insertFromPaste')
  replaceNote(app, '\n', 'insertLineBreak')
  typeNote(app, 'second')
  for (let i = 0; i < 3; i++) replaceNote(app, '', 'deleteContentBackward', input.selectionStart - 1, input.selectionEnd)
  noteHistory(app)
  assert.equal(app.current().text, 'first pasted\nsecond')
  noteHistory(app)
  assert.equal(app.current().text, 'first pasted\n')
  noteHistory(app)
  assert.equal(app.current().text, 'first pasted')
  noteHistory(app)
  assert.equal(app.current().text, 'first')
  emit(input, 'compositionstart')
  replaceNote(app, 'a', 'insertCompositionText', 5, 5)
  replaceNote(app, 'あ', 'insertCompositionText', 5, 6)
  emit(input, 'compositionend')
  noteHistory(app)
  assert.equal(app.current().text, 'first')
  noteHistory(app, true)
  assert.equal(app.current().text, 'firstあ')
  emit(input, 'beforeinput', { inputType: 'historyUndo' }); app.browser.flush()
  assert.equal(app.current().text, 'first')
  emit(input, 'beforeinput', { inputType: 'historyRedo' }); app.browser.flush()
  assert.equal(app.current().text, 'firstあ')
})

test('saved note history retains typing chunks and color changes through refresh', t => {
  let time = 1000
  t.mock.method(Date, 'now', () => time)
  const app = editingApp(t)
  typeNote(app, 'first')
  time += 500
  typeNote(app, ' second')
  setNoteColor(app, '#123456')
  const saved = decodeWorkspace(encodeWorkspace(app.saved()))
  app.dispose()
  const restored = noteApp(t, saved)
  restored.click('edit')
  noteHistory(restored)
  assert.equal(restored.current().backgroundColor, undefined)
  noteHistory(restored)
  assert.equal(restored.current().text, 'first')
  noteHistory(restored)
  assert.equal(restored.current().text, '')
  noteHistory(restored, true)
  assert.equal(restored.current().text, 'first')
  restored.dispose()
})

test('note undo removes a new empty note and leaves focus available for project redo', t => {
  const app = noteApp(t, emptyWorkspace())
  emit(app.commentInsert, 'click'); app.browser.flush()
  typeNote(app, 'whole burst')
  noteHistory(app)
  assert.equal(app.current().text, '')
  noteHistory(app)
  assert.equal(app.current(), undefined)
  assert.equal(app.input.ownerDocument.activeElement, app.canvas)
  noteHistory(app, true)
  assert.equal(app.current().text, '')
})

function setNoteColor(app, value) {
  if (app.commentColorPopup.hidden) app.click('background-color')
  if (app.commentColorPopup.querySelector('.attributes-color-picker').hidden) {
    emit(app.commentColorPopup.querySelector('.attributes-color-picker-toggle'), 'click')
  }
  emit(app.commentColorPopup, 'pointerdown')
  const custom = app.commentColorPopup.querySelector('.attributes-custom-color')
  custom.value = value; emit(custom, 'change'); app.browser.flush()
}

test('note backgrounds choose readable text, undo per picker, and survive saving', t => {
  const app = editingApp(t)
  typeNote(app, 'before')
  const background = app.field('background-color')
  assert.equal(app.field('color'), null)
  assert.equal(background.style['--color'], '#fff3ab')
  assert.equal(app.note().style['--comment-color'], '#222222')
  app.click('background-color')
  const custom = app.commentColorPopup.querySelector('.attributes-custom-color')
  for (const value of ['#123456', '#234567', '#345678']) {
    custom.value = value; emit(custom, 'input'); app.browser.flush()
  }
  emit(custom, 'change'); background.focus()
  assert.equal(app.current().backgroundColor, '#345678')
  assert.equal(app.note().style['--comment-color'], '#ffffff')
  noteHistory(app)
  assert.equal(app.current().backgroundColor, undefined)
  assert.equal(background.style['--color'], '#fff3ab')
  assert.equal(app.note().style['--comment-color'], '#222222')
  noteHistory(app, true)
  assert.equal(app.current().backgroundColor, '#345678')
  assert.equal(app.note().style['--comment-color'], '#ffffff')
  setNoteColor(app, '#abcdef')
  assert.equal(app.note().style['--comment-background'], '#abcdef')
  assert.equal(app.note().style['--comment-color'], '#222222')
  const saved = decodeWorkspace(encodeWorkspace(app.saved()))
  assert.equal(saved.document.comments[0].backgroundColor, '#abcdef')
  app.field('input').focus()
  app.field('input').selectionStart = app.field('input').selectionEnd = app.field('input').value.length
  typeNote(app, 'after')
  noteHistory(app)
  assert.equal(app.current().text, 'before')
  noteHistory(app)
  assert.equal(app.current().backgroundColor, '#345678')
  assert.equal(app.note().style['--comment-color'], '#ffffff')
  noteHistory(app)
  assert.equal(app.current().backgroundColor, undefined)
  noteHistory(app)
  assert.equal(app.current().text, '')
  const restored = noteApp(t, saved)
  assert.equal(restored.field('color'), null)
  assert.equal(restored.field('background-color').style['--color'], '#abcdef')
  assert.equal(restored.note().style['--comment-color'], '#222222')
  restored.click('toggle')
  assert.equal(restored.field('background-color').hidden, true)
  restored.dispose()
})

test('automatic note ink overrides legacy text colors for light and dark backgrounds', t => {
  const initial = workspace()
  initial.document.comments[0] = { ...initial.document.comments[0], color: '#ff0000', backgroundColor: '#000000' }
  const app = noteApp(t, decodeWorkspace(encodeWorkspace(initial)))
  assert.equal(app.field('color'), null)
  assert.equal(app.note().style['--comment-color'], '#ffffff')
  for (const background of ['#ffffff', '#fff3ab', '#ffdab9', '#f8cedb', '#e2d5f5', '#cde8f7', '#d2edda', '#dfe8c5', '#f5efdf']) {
    setNoteColor(app, background)
    assert.equal(app.note().style['--comment-color'], '#222222')
  }
  for (const background of ['#222222', '#000080', '#800000']) {
    setNoteColor(app, background)
    assert.equal(app.note().style['--comment-color'], '#ffffff')
  }
})

test('note palette presets and custom HSB colors use the shared object color toolkit', t => {
  const app = noteApp(t)
  app.click('background-color')
  const popup = app.commentColorPopup
  assert.equal(popup.hidden, false)
  const preset = name => popup.querySelector('.attributes-colors').children.find(button => button.dataset.tooltip === name)
  assert.ok(preset('Butter yellow')); assert.ok(preset('Lavender')); assert.ok(preset('Mint'))
  emit(preset('Peach'), 'click'); app.browser.flush()
  assert.equal(app.current().backgroundColor, '#ffdab9')
  assert.equal(app.note().style['--comment-background'], '#ffdab9')
  emit(popup.querySelector('.attributes-color-picker-toggle'), 'click')
  assert.equal(popup.querySelector('.attributes-color-picker').hidden, false)
  const brightness = popup.querySelector('.attributes-color-brightness')
  emit(popup, 'pointerdown') // Start a separate slider gesture after choosing the preset.
  brightness.value = '80'; emit(brightness, 'input'); app.browser.flush()
  const custom = app.current().backgroundColor
  assert.notEqual(custom, '#ffdab9')
  assert.equal(popup.querySelector('.attributes-custom-color').value, custom)
  brightness.focus()
  noteHistory(app)
  assert.equal(app.current().backgroundColor, '#ffdab9')
  assert.equal(popup.hidden, false)
  assert.equal(brightness.ownerDocument.activeElement, brightness)
  noteHistory(app, true)
  assert.equal(app.current().backgroundColor, custom)
  emit(popup.querySelector('.attributes-color-add'), 'click')
  assert.ok(app.saved().recentColors.includes(custom))
  const shared = app.popup.querySelector('.attributes-recent-colors')
  assert.ok(shared.children.some(button => button.dataset.color === custom))
  assert.equal(popup.querySelector('.comment-colors-title').textContent, 'Note background color')
  emit(preset('Ink'), 'click'); app.browser.flush()
  assert.equal(app.current().backgroundColor, '#222222')
  assert.equal(app.note().style['--comment-color'], '#ffffff')
})

test('note color popup dismisses and disposes its controls safely', t => {
  const app = noteApp(t), popup = app.commentColorPopup
  app.click('background-color')
  assert.equal(app.field('background-color').getAttribute('aria-expanded'), 'true')
  emit(app.input.ownerDocument, 'keydown', { key: 'Escape' })
  assert.equal(popup.hidden, true)
  assert.equal(app.field('background-color').getAttribute('aria-expanded'), 'false')
  assert.equal(app.input.ownerDocument.activeElement, app.field('background-color'))
  app.click('background-color')
  emit(app.canvas, 'click')
  // The fixture does not bubble clicks to the document.
  const outside = new Event('click')
  Object.defineProperty(outside, 'target', { value: app.canvas })
  app.input.ownerDocument.dispatchEvent(outside)
  assert.equal(popup.hidden, true)
  app.click('background-color')
  app.click('toggle')
  assert.equal(popup.hidden, true)
  app.click('toggle')
  app.click('background-color')
  const oldPreset = popup.querySelector('.attributes-colors').children[1]
  app.dispose()
  assert.equal(popup.hidden, true)
  const color = app.current()?.backgroundColor
  emit(oldPreset, 'click')
  assert.equal(app.current()?.backgroundColor, color)
})

test('notes drag in world coordinates, suppress held zoom, and roll back on capture loss and disposal', t => {
  const app = noteApp(t)
  const original = { ...app.current().position }
  const handle = app.field('handle')
  const pointer = (type, x, y = 200, id = 7) => emit(handle, type, { button: 0, pointerId: id, clientX: x, clientY: y })
  pointer('pointerdown', 500)
  pointer('pointermove', 560, 260)
  emit(app.canvas, 'wheel', { clientX: 500, clientY: 320, deltaY: -120, deltaMode: 0 })
  pointer('pointerup', 560, 260)
  app.browser.flush()
  assert.deepEqual(app.current().position, { x: original.x + 1, y: original.y - 1 })
  assert.equal(handle.hasPointerCapture(7), false)
  app.flush(); assert.equal(app.current().position.x, original.x + 1)
  app.undo(); app.browser.flush()
  assert.deepEqual(app.current().position, original)
  app.undo(true); app.browser.flush()
  const beforeCancel = { ...app.current().position }
  for (const type of ['pointercancel', 'lostpointercapture']) {
    pointer('pointerdown', 500); pointer('pointermove', 620); pointer(type, 620)
    assert.deepEqual(app.current().position, beforeCancel)
    assert.equal(handle.hasPointerCapture(7), false)
  }
  pointer('pointerdown', 500); pointer('pointermove', 620)
  emit(handle, 'keydown', { key: 'Escape' })
  assert.deepEqual(app.current().position, beforeCancel)
  assert.equal(handle.hasPointerCapture(7), false)
  pointer('pointerdown', 500); pointer('pointermove', 620)
  app.dispose()
  assert.equal(handle.hasPointerCapture(7), false)
  assert.equal(app.commentLayer.children.length, 0)
  emit(app.commentInsert, 'click'); assert.equal(app.commentLayer.children.length, 0)
})

test('notes keep screen sizing while their anchors follow pan, zoom, resize, and keyboard movement', t => {
  const app = noteApp(t)
  assert.equal(app.note().style.left, '460px')
  assert.equal(app.note().style.top, '180px')
  const sizing = () => [app.note().style.transform, app.note().style.width, app.note().style.fontSize]
  const initialSizing = sizing()
  app.pointer('pointerdown', 800, 500); app.pointer('pointermove', 860, 530); app.pointer('pointerup', 860, 530)
  app.browser.flush()
  assert.equal(app.note().style.left, '520px')
  assert.equal(app.note().style.top, '210px')
  const before = app.current().position
  emit(app.field('handle'), 'keydown', { key: 'ArrowRight', shiftKey: true }); app.browser.flush()
  assert.equal(app.current().position.x, before.x + 1 / 60)
  const position = { ...app.current().position }
  emit(app.canvas, 'wheel', { clientX: 500, clientY: 320, deltaY: -120, deltaMode: 0 }); app.browser.flush()
  assert.deepEqual(sizing(), initialSizing)
  assert.deepEqual(app.current().position, position)
  app.click('toggle')
  emit(app.canvas, 'wheel', { clientX: 500, clientY: 320, deltaY: 240, deltaMode: 0 }); app.browser.flush()
  assert.equal(app.note().classList.contains('minimized'), true)
  assert.deepEqual(sizing(), initialSizing)
  assert.deepEqual(app.current().position, position)
  const left = parseFloat(app.note().style.left)
  app.canvas.rect.width += 200; app.browser.observers[0].callback(); app.browser.flush()
  assert.ok(Math.abs(parseFloat(app.note().style.left) - left - 100) < 1e-9)
})

test('notes omit title controls, ignore legacy titles, and minimize to their first line', t => {
  const initial=JSON.parse(encodeWorkspace(workspace()))
  initial.document.comments[0].title='Legacy title'
  const app = noteApp(t,decodeWorkspace(JSON.stringify(initial)))
  assert.equal(app.field('title'),null)
  assert.equal(app.field('handle').textContent, '')
  app.click('edit')
  assert.equal(app.field('title'),null)
  app.field('input').value = 'Opposite sides\nSecond line'; emit(app.field('input'), 'input'); app.browser.flush()
  app.click('edit')
  assert.equal(app.field('handle').textContent, '')
  app.undo(); app.browser.flush()
  assert.equal(app.current().text, 'Area: $a^2$')
  app.undo(true); app.browser.flush()
  assert.equal(app.current().text, 'Opposite sides\nSecond line')
  app.click('toggle')
  assert.equal(app.field('handle').textContent, 'Opposite sides')
  app.click('toggle')
  assert.equal(app.field('handle').textContent, '')
})

test('the note corner resizes both dimensions in screen pixels with shared undo and capture rollback', t => {
  const app = noteApp(t), original = app.current().position
  const pointer = (type, x, y = 200) => emit(app.field('resize'), type,
    { button: 0, pointerId: 8, clientX: x, clientY: y })
  const size = () => { const { width, height } = app.current(); return [width, height] }
  const shownSize = () => [app.note().style.width, app.field('body').style.height]
  const initialHeight = parseFloat(app.field('body').style.height)
  const resizedHeight = initialHeight + 60
  assert.equal(app.field('resize').getAttribute('aria-label'), 'Resize note')
  assert.ok(!app.field('resize').dataset.tooltip)
  app.click('edit')
  pointer('pointerdown', 500); pointer('pointermove', 540, 220); pointer('pointermove', 660, 260); pointer('pointerup', 660, 260)
  app.browser.flush()
  assert.deepEqual(size(), [420, resizedHeight])
  assert.deepEqual(shownSize(), ['420px', `${resizedHeight}px`])
  assert.deepEqual(app.current().position, original)
  app.click('edit')
  assert.deepEqual(shownSize(), ['420px', `${resizedHeight}px`])
  app.undo(); app.browser.flush()
  assert.deepEqual(size(), [undefined, undefined])
  app.undo(true); app.browser.flush()
  assert.deepEqual(size(), [420, resizedHeight])
  emit(app.canvas, 'wheel', { clientX: 500, clientY: 320, deltaY: -120, deltaMode: 0 }); app.browser.flush()
  assert.deepEqual(shownSize(), ['420px', `${resizedHeight}px`])
  for (const type of ['pointercancel', 'lostpointercapture', 'escape']) {
    pointer('pointerdown', 500); pointer('pointermove', 620, 300)
    if (type === 'escape') emit(app.field('resize'), 'keydown', { key: 'Escape' })
    else pointer(type, 620, 300)
    assert.deepEqual(size(), [420, resizedHeight])
    assert.equal(app.field('resize').hasPointerCapture(8), false)
  }
  const historyIndex = app.saved().history.index
  pointer('pointerdown', 500); pointer('pointermove', 620, 300); pointer('pointermove', 500); pointer('pointerup', 500)
  assert.deepEqual(size(), [420, resizedHeight])
  assert.equal(app.saved().history.index, historyIndex)
  emit(app.field('resize'), 'keydown', { key: 'ArrowRight' }); app.browser.flush()
  assert.deepEqual(size(), [430, resizedHeight])
  emit(app.field('resize'), 'keydown', { key: 'ArrowDown', shiftKey: true }); app.browser.flush()
  assert.deepEqual(size(), [430, resizedHeight + 1])
  app.click('toggle'); assert.equal(app.field('resize').hidden, true)
  app.click('toggle'); assert.deepEqual(shownSize(), ['430px', `${resizedHeight + 1}px`])
  pointer('pointerdown', 500); pointer('pointermove', 10000, 10000); pointer('pointerup', 10000, 10000)
  assert.deepEqual(size(), [1200, resizedHeight + 1 + 9800])
  pointer('pointerdown', 500); pointer('pointermove', -10000, -10000); pointer('pointerup', -10000, -10000)
  assert.deepEqual(size(), [180, 90])
  pointer('pointerdown', 500); pointer('pointermove', 620)
  const resize = app.field('resize')
  app.dispose()
  assert.equal(resize.hasPointerCapture(8), false)
})


test('project undo from note controls restores canvas focus, keeping redo available', t => {
  const app = noteApp(t)
  app.field('handle').focus()
  emit(app.field('handle'), 'keydown', { key: 'ArrowRight' }); app.browser.flush()
  const doc = app.input.ownerDocument
  emit(doc, 'keydown', { key: 'z', ctrlKey: true }); app.browser.flush()
  assert.equal(app.current().position.x, 1)
  assert.equal(doc.activeElement, app.canvas)
  emit(doc, 'keydown', { key: 'z', ctrlKey: true, shiftKey: true }); app.browser.flush()
  assert.equal(app.current().position.x, 1 + 10 / 60)
})

for (const scale of [30, 120]) test(`new fixed-size notes are centered at zoom scale ${scale}`, t => {
  const initial = { ...emptyWorkspace(), view: { center: { x: 3, y: 4 }, scale } }
  const app = noteApp(t, initial)
  emit(app.commentInsert, 'click'); app.browser.flush()
  assert.ok(Math.abs(parseFloat(app.note().style.left) - 270) < 1e-9)
  assert.ok(Math.abs(parseFloat(app.note().style.top) - 220) < 1e-9)
})


for (const [pointer, expected] of [
  [{ x: 655, y: 245 }, { x: 555, y: 225 }],
  [{ x: 40, y: 750 }, { x: 0, y: 600 }],
  [{ x: 1200, y: 5 }, { x: 800, y: 0 }],
]) test(`note shortcut places the note at the canvas-clamped pointer ${pointer.x},${pointer.y}`, t => {
  const app = noteApp(t, emptyWorkspace())
  const doc = app.canvas.ownerDocument
  emit(doc, 'pointermove', { clientX: pointer.x, clientY: pointer.y })
  app.canvas.focus()
  emit(doc, 'keydown', { key: 'O', shiftKey: true })
  app.browser.flush()
  assert.equal(app.note().style.left, `${expected.x}px`)
  assert.equal(app.note().style.top, `${expected.y}px`)
  assert.equal(doc.activeElement, app.field('input'))
  app.undo(); app.browser.flush()
  assert.equal(app.commentLayer.children.length, 0)
})

for (const scale of [30, 120]) for (const rotation of [0, Math.PI / 2, Math.PI / 4]) {
  test(`note arrow movement follows screen pixels at scale ${scale} and rotation ${rotation}`, t => {
    const initial = workspace(); initial.view = { center: { x: 0, y: 0 }, scale, rotation }
    const app = noteApp(t, initial)
    for (const [key, fine, dx, dy] of [['ArrowRight',false,10,0],['ArrowDown',false,0,10],['ArrowLeft',true,-1,0],['ArrowUp',true,0,-1]]) {
      const before = [parseFloat(app.note().style.left), parseFloat(app.note().style.top)]
      emit(app.field('handle'), 'keydown', { key, shiftKey: fine }); app.browser.flush()
      const after = [parseFloat(app.note().style.left), parseFloat(app.note().style.top)]
      assert.ok(Math.abs(after[0]-before[0]-dx)<1e-8)
      assert.ok(Math.abs(after[1]-before[1]-dy)<1e-8)
    }
    const width = app.current().width ?? 260
    emit(app.field('resize'),'keydown',{key:'ArrowRight',shiftKey:true});app.browser.flush()
    assert.equal(app.current().width,width+1)
    app.undo();app.browser.flush();assert.equal(app.current().width,undefined)
  })
}
