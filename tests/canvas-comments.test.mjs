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
  document.updateComment('comment-1', { position, width: 480, text: '$$\\frac{1}{2}$$', minimized: true })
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
    { width: Infinity }, { width: 179 }, { width: 1201 }]) {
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
    { width: '480' }, { width: -1 }]) {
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
  return { ...app, current, note, field, click }
}

test('new notes open for editing, render formulas, minimize, delete, and undo as independent edits', t => {
  const app = noteApp(t, emptyWorkspace())
  emit(app.commentInsert, 'click'); app.browser.flush()
  assert.equal(app.input.value.trim(), '')
  assert.equal(app.field('input').hidden, false)
  assert.equal(app.field('input').ownerDocument.activeElement, app.field('input'))
  for (const text of ['Area', 'Area: $a^2$']) {
    app.field('input').value = text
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
  assert.equal(app.current().position.x, before.x + 1)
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
  assert.equal(parseFloat(app.note().style.left), left + 100)
})

test('notes omit title controls, ignore legacy titles, and minimize to their first line', t => {
  const initial=JSON.parse(encodeWorkspace(workspace()))
  initial.document.comments[0].title='Legacy title'
  const app = noteApp(t,decodeWorkspace(JSON.stringify(initial)))
  assert.equal(app.field('title'),null)
  assert.equal(app.field('handle').textContent,'Comment')
  app.click('edit')
  assert.equal(app.field('title'),null)
  app.field('input').value = 'Opposite sides\nSecond line'; emit(app.field('input'), 'input'); app.browser.flush()
  app.click('edit')
  assert.equal(app.field('handle').textContent, 'Comment')
  app.undo(); app.browser.flush()
  assert.equal(app.current().text, 'Area: $a^2$')
  app.undo(true); app.browser.flush()
  assert.equal(app.current().text, 'Opposite sides\nSecond line')
  app.click('toggle')
  assert.equal(app.field('handle').textContent, 'Opposite sides')
})

test('horizontal note resizing uses screen pixels, one undo step, persistent width, and capture rollback', t => {
  const app = noteApp(t), original = app.current().position
  const pointer = (type, x, id = 8) => emit(app.field('resize'), type,
    { button: 0, pointerId: id, clientX: x, clientY: 200 })
  pointer('pointerdown', 500); pointer('pointermove', 540); pointer('pointermove', 660); pointer('pointerup', 660)
  app.browser.flush()
  assert.equal(app.current().width, 420)
  assert.equal(app.note().style.width, '420px')
  assert.deepEqual(app.current().position, original)
  app.undo(); app.browser.flush()
  assert.equal(app.current().width, undefined)
  app.undo(true); app.browser.flush()
  assert.equal(app.current().width, 420)
  emit(app.canvas, 'wheel', { clientX: 500, clientY: 320, deltaY: -120, deltaMode: 0 }); app.browser.flush()
  assert.equal(app.note().style.width, '420px')
  for (const type of ['pointercancel', 'lostpointercapture', 'escape']) {
    pointer('pointerdown', 500); pointer('pointermove', 620)
    if (type === 'escape') emit(app.field('resize'), 'keydown', { key: 'Escape' })
    else pointer(type, 620)
    assert.equal(app.current().width, 420)
    assert.equal(app.field('resize').hasPointerCapture(8), false)
  }
  emit(app.field('resize'), 'keydown', { key: 'ArrowRight' }); app.browser.flush()
  assert.equal(app.current().width, 440)
  app.click('toggle'); assert.equal(app.field('resize').hidden, true)
  app.click('toggle'); assert.equal(app.note().style.width, '440px')
  pointer('pointerdown', 500); pointer('pointermove', 10000); pointer('pointerup', 10000)
  assert.equal(app.current().width, 1200)
  pointer('pointerdown', 500); pointer('pointermove', -10000); pointer('pointerup', -10000)
  assert.equal(app.current().width, 180)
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
  assert.equal(app.current().position.x, 1.1)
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
