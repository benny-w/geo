/* Slider focus, selection, clipboard, and drag history use the document's canvas behavior. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pointApp, attributeApp, emit } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'

const selected = app => app.elements['.editor-highlight-lines'].children.flatMap((row, index) =>
  row.classList.contains('is-selected') ? [index + 1] : [])
const widget = app => app.sliderLayer.children[0]
const thumb = app => widget(app)?.children[1]
function pointer(app, type, x = 128, y = 77, properties = {}, target = thumb(app)) {
  const event = Object.assign(new Event(type, { cancelable: true }), {
    button: 0, pointerId: 1, clientX: x, clientY: y, ...properties,
  })
  Object.defineProperty(event, 'target', { value: target })
  widget(app).dispatchEvent(event)
  return event
}
function click(app, properties = {}, target = thumb(app)) {
  pointer(app, 'pointerdown', 128, 77, properties, target)
  pointer(app, 'pointerup', 128, 77, properties, target)
}
function key(app, key, properties = {}) {
  const event = Object.assign(new Event('keydown', { cancelable: true }), { key, ...properties })
  // The fixture has no event bubbling; preserve defaultPrevented from the thumb handler.
  const focused = app.input.ownerDocument.activeElement
  if (focused === thumb(app)) focused.dispatchEvent(event)
  app.input.ownerDocument.dispatchEvent(event)
  return event
}

for (const modifier of ['ctrlKey', 'metaKey']) test(`${modifier}+A from a slider selects visible objects and supports deletion and undo`, t => {
  const source = 's=Slider(0,10,1)\nA=(s,0)\nB=(2,0)\nH=(3,1)\nn=2'
  const app = attributeApp(t, source)
  emit(app.button(4), 'click')
  click(app)
  assert.equal(app.input.ownerDocument.activeElement, thumb(app))
  assert.deepEqual(selected(app), [1])
  assert.equal(key(app, 'a', { [modifier]: true }).defaultPrevented, true)
  assert.equal(app.input.ownerDocument.activeElement, app.canvas)
  assert.deepEqual(selected(app), [1, 2, 3])
  key(app, 'Delete')
  assertEditorSource(app.input, 'H=(3,1)\nn=2')
  key(app, 'z', { [modifier]: true })
  assertEditorSource(app.input, source)
  assert.equal(app.button(4).attributes['aria-pressed'], 'false')
})

for (const modifier of ['ctrlKey', 'metaKey']) test(`slider arrows, ${modifier} undo/redo, and deletion work without refocusing the canvas`, t => {
  const source = 's=Slider(0,10,1)\nA=(s,0)'
  const app = pointApp(t, source)
  click(app)
  assert.equal(key(app, 'ArrowRight').defaultPrevented, true)
  assert.equal(thumb(app).attributes['aria-valuenow'], '1')
  assert.deepEqual(app.dots(), [[460, 300]])
  assert.equal(widget(app).classList.contains('is-selected'), true)
  assert.equal(app.input.ownerDocument.activeElement, thumb(app))
  assert.equal(key(app, 'z', { [modifier]: true }).defaultPrevented, true)
  assert.equal(thumb(app).attributes['aria-valuenow'], '0')
  assert.deepEqual(app.dots(), [[400, 300]])
  assert.equal(key(app, 'z', { [modifier]: true, shiftKey: true }).defaultPrevented, true)
  assert.equal(thumb(app).attributes['aria-valuenow'], '1')
  assert.deepEqual(app.dots(), [[460, 300]])
  click(app)
  assert.equal(key(app, 'Backspace').defaultPrevented, true)
  assertEditorSource(app.input, 'A=(s,0)')
  assert.equal(app.input.ownerDocument.activeElement, app.canvas)
  key(app, 'z', { [modifier]: true })
  assertEditorSource(app.input, source)
  assert.equal(thumb(app).attributes['aria-valuenow'], '1')
})

test('slider clicks replace a group selection and modifier clicks toggle without moving the control or its value', t => {
  const app = pointApp(t, 's=Slider(0,10,1)\nA=(s,0)')
  app.canvas.focus()
  key(app, 'a', { ctrlKey: true })
  assert.deepEqual(selected(app), [1, 2])
  click(app)
  assert.deepEqual(selected(app), [1])
  key(app, 'End')
  assert.equal(thumb(app).attributes['aria-valuenow'], '10')
  const position = [widget(app).style.left, widget(app).style.top]
  for (const modifier of ['shiftKey', 'ctrlKey', 'metaKey']) {
    click(app, { [modifier]: true })
    assert.deepEqual(selected(app), [])
    pointer(app, 'pointerdown', 128, 77, { [modifier]: true })
    pointer(app, 'pointermove', 228, 177)
    pointer(app, 'pointerup', 228, 177)
    assert.deepEqual(selected(app), [1])
    assert.equal(thumb(app).attributes['aria-valuenow'], '10')
    assert.deepEqual([widget(app).style.left, widget(app).style.top], position)
    assert.equal(widget(app).captured.size, 0)
  }
})

test('slider drags form one undo step and Escape or Select All rolls back the held gesture', t => {
  const app = pointApp(t, 's=Slider(0,10,1)\nA=(s,0)')
  pointer(app, 'pointerdown')
  pointer(app, 'pointermove', 200)
  pointer(app, 'pointermove', 236)
  pointer(app, 'pointerup', 236)
  assert.equal(thumb(app).attributes['aria-valuenow'], '6')
  key(app, 'z', { ctrlKey: true })
  assert.equal(thumb(app).attributes['aria-valuenow'], '0')
  key(app, 'z', { ctrlKey: true, shiftKey: true })
  assert.equal(thumb(app).attributes['aria-valuenow'], '6')
  for (const [letter, properties] of [['Escape', {}], ['a', { ctrlKey: true }]]) {
    pointer(app, 'pointerdown', 236)
    pointer(app, 'pointermove', 308)
    assert.equal(thumb(app).attributes['aria-valuenow'], '10')
    assert.equal(key(app, letter, properties).defaultPrevented, true)
    assert.equal(thumb(app).attributes['aria-valuenow'], '6')
    assert.equal(widget(app).captured.size, 0)
    pointer(app, 'pointerup', 308)
    assert.equal(thumb(app).attributes['aria-valuenow'], '6')
  }
  assert.deepEqual(selected(app), [1, 2])
  key(app, 'z', { ctrlKey: true })
  assert.equal(thumb(app).attributes['aria-valuenow'], '0', 'cancelled gestures add no undo step')
})

test('moving the slider body selects it, focuses the canvas, and supports Escape rollback', t => {
  const app = pointApp(t, 's=Slider(0,10,1)')
  const body = widget(app)
  const before = [body.style.left, body.style.top]
  pointer(app, 'pointerdown', 140, 45, {}, body)
  pointer(app, 'pointermove', 240, 145)
  assert.deepEqual(selected(app), [1])
  assert.equal(app.input.ownerDocument.activeElement, app.canvas)
  assert.equal(key(app, 'Escape').defaultPrevented, true)
  assert.deepEqual([body.style.left, body.style.top], before)
  assert.equal(body.captured.size, 0)
})

test('copy, cut, and paste from slider focus use the document clipboard and preserve its value', t => {
  const app = pointApp(t, 's=Slider(0,10,1)')
  click(app)
  key(app, 'End')
  const data = new Map()
  function clipboard(type) {
    const event = new Event(type, { cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: {
      getData: type => data.get(type) ?? '', setData: (type, value) => data.set(type, value),
    } })
    app.input.ownerDocument.dispatchEvent(event)
    assert.equal(event.defaultPrevented, true)
  }
  clipboard('copy')
  assert.equal(data.get('text/plain'), 's=Slider(0,10,1)')
  assert.equal(app.input.ownerDocument.activeElement, thumb(app))
  clipboard('cut')
  assertEditorSource(app.input, '')
  assert.equal(app.input.ownerDocument.activeElement, app.canvas)
  clipboard('paste')
  assert.equal(thumb(app).attributes['aria-valuenow'], '10')
  key(app, 'z', { ctrlKey: true })
  assertEditorSource(app.input, '')
  key(app, 'z', { ctrlKey: true })
  assert.equal(thumb(app).attributes['aria-valuenow'], '10')
})

test('a slider opens the shared object context menu and hiding it returns focus to the canvas', t => {
  const app = attributeApp(t, 's=Slider(0,10,1)\nA=(s,0)')
  click(app)
  emit(widget(app), 'contextmenu', { clientX: 128, clientY: 77 })
  assert.equal(app.canvasMenu.hidden, false)
  assert.deepEqual(selected(app), [1])
  emit(app.canvasMenu.querySelector('.canvas-menu-expand'), 'click')
  assert.equal(app.popup.hidden, false)
  assert.equal(app.popupElements['.attributes-title'].textContent, 'Slider s')
  thumb(app).focus()
  app.set('visible', false)
  assert.equal(widget(app).hidden, true)
  assert.equal(app.input.ownerDocument.activeElement, app.canvas)
})

function labels(app) {
  app.calls.length = 0
  app.browser.flush()
  return app.calls.filter(([op]) => op === 'fillText').map(([, text, x]) => ({ text, x }))
}

test('edited captions follow live slider values and restore with the workspace', t => {
  const entries = new Map()
  const storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) }
  const source = 's=Slider(0,10,1)\nSlider(2,5)'
  const app = attributeApp(t, source, storage)
  app.open(1)
  assert.equal(app.field('label').value, '')
  assert.equal(app.field('label').placeholder, 's')
  app.set('label', 'Radius', 'input')
  assert.deepEqual(labels(app).map(label => label.text), ['Radius=0', '2'])
  click(app)
  key(app, 'End')
  assert.deepEqual(labels(app).map(label => label.text), ['Radius=10', '2'])
  assert.equal(thumb(app).attributes['aria-label'], 'Radius')
  assert.equal(thumb(app).dataset.tooltip, 'Radius=10')
  app.undo()
  assert.deepEqual(labels(app).map(label => label.text), ['Radius=0', '2'])
  app.undo(true)
  app.open(2)
  app.set('label', 'Height', 'input')
  assertEditorSource(app.input, source)
  emit(app.browser.window, 'pagehide')
  app.dispose()

  const restored = attributeApp(t, '', storage)
  assert.deepEqual(labels(restored).map(label => label.text), ['Radius=10', 'Height=2'])
  restored.open(2)
  restored.set('label', '', 'input')
  assert.deepEqual(labels(restored).map(label => label.text), ['Radius=10', '2'])
  restored.dispose()
})

test('a longer edited caption fits next to a slider at the right edge', t => {
  const app = attributeApp(t, 's=Slider(0,10,1)')
  const body = widget(app)
  pointer(app, 'pointerdown', 140, 45, {}, body)
  pointer(app, 'pointermove', 1000, 45)
  pointer(app, 'pointerup', 1000, 45)
  thumb(app).focus()
  key(app, 'End')
  app.open(1)
  app.set('label', 'Radius of the circle', 'input')

  const [label] = labels(app)
  assert.equal(label.text, 'Radius of the circle=10')
  assert.ok(label.x + label.text.length * 7 <= app.canvas.rect.width)
})

test('renaming a slider can retain its caption while the value stays live', t => {
  const app = attributeApp(t, 's=Slider(0,10,1)')
  emit(widget(app), 'contextmenu', { clientX: 128, clientY: 77 })
  emit(app.menuElements.rename, 'click')
  const form = app.canvasMenu.querySelector('.object-rename')
  assert.equal(form.querySelector('.object-rename-label-field').hidden, false)
  assert.equal(form.querySelector('.object-rename-label').value, 's')
  form.querySelector('.object-rename-name').value = 'r'
  emit(form, 'submit')
  assertEditorSource(app.input, 'r=Slider(0,10,1)')
  click(app)
  key(app, 'End')
  assert.equal(thumb(app).dataset.tooltip, 's=10')
})
