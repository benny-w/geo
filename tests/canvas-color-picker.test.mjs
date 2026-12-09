/* Canvas sampling coordinates, displayed transparency, gesture isolation, and cleanup. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'
import { attributeApp, browserFixture, canvasFixture, emit } from './helpers/app-fixture.mjs'
const { createCanvasColorPicker } = await import(moduleUrl('src/ui/canvas-color-picker.ts'))

function fixture(t, pixel = [18, 52, 86, 255]) {
  const browser = browserFixture(t)
  const doc = editorFixture().panel.ownerDocument
  const { canvas, classes } = canvasFixture()
  canvas.ownerDocument = doc
  // Backing scale deliberately differs on each axis and from devicePixelRatio.
  canvas.width = 2400; canvas.height = 1200
  const reads = [], changes = []
  const context = canvas.getContext('2d')
  context.getImageData = (...args) => { reads.push(args); return { data: new Uint8ClampedArray(pixel) } }
  const button = doc.createElement('button'), status = doc.createElement('div')
  const picker = createCanvasColorPicker(canvas, button, status, color => changes.push(color))
  t.after(picker.close)
  function dispatch(type, properties = {}, target = canvas) {
    const event = Object.assign(new Event(type, { cancelable: true }), { clientX: 250.5, clientY: 120.25, ...properties })
    Object.defineProperty(event, 'target', { value: target })
    doc.dispatchEvent(event)
    return event
  }
  return { ...browser, canvas, classes, doc, reads, changes, button, status, picker, dispatch, context }
}

test('sampling uses the actual backing scale and consumes the complete canvas gesture', t => {
  const f = fixture(t)
  f.picker.open()
  let leaked = 0
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'click', 'wheel', 'contextmenu']) {
    f.doc.addEventListener(type, () => { leaked++ })
  }
  assert.equal(f.classes.has('picking-color'), true)
  assert.equal(f.button.getAttribute('aria-pressed'), 'true')
  assert.equal(f.doc.activeElement, f.button)
  for (const type of ['pointerdown', 'pointermove', 'wheel', 'contextmenu', 'pointerup', 'click']) {
    assert.equal(f.dispatch(type).defaultPrevented, true)
  }
  assert.equal(leaked, 0)
  assert.deepEqual(f.reads, [[451, 200, 1, 1]])
  assert.deepEqual(f.changes, ['#123456'])
  assert.equal(f.status.hidden, true)
  assert.equal(f.classes.has('picking-color'), false)
  assert.equal(f.button.getAttribute('aria-pressed'), 'false')
  f.dispatch('click')
  assert.equal(leaked, 1)
  assert.equal(f.changes.length, 1)
})

for (const [pixel, expected] of [
  [[0, 0, 0, 0], '#ffffff'], [[10, 100, 200, 128], '#84b1e3'], [[0, 15, 255, 255], '#000fff'],
]) test(`sampling ${pixel} copies its displayed color ${expected}`, t => {
  const f = fixture(t, pixel)
  f.picker.open(); f.dispatch('click')
  assert.deepEqual(f.changes, [expected])
})

test('outside and invalid coordinates never read a pixel or publish a color', t => {
  const f = fixture(t)
  f.picker.open()
  for (const [clientX, clientY] of [[99, 120], [900, 120], [250, 19], [250, 620], [NaN, 120]]) {
    f.dispatch('click', { clientX, clientY })
  }
  assert.deepEqual(f.reads, [])
  assert.deepEqual(f.changes, [])
  f.dispatch('click', { clientX: 899.9, clientY: 619.9 })
  assert.deepEqual(f.reads, [[2399, 1199, 1, 1]])
})

for (const cancel of ['escape', 'tab', 'outside', 'blur', 'close', 'toggle']) {
  test(`${cancel} cancels sampling without publishing and releases listeners`, t => {
    const f = fixture(t)
    f.picker.open()
    if (cancel === 'escape') assert.equal(f.dispatch('keydown', { key: 'Escape' }).defaultPrevented, true)
    if (cancel === 'tab') assert.equal(f.dispatch('keydown', { key: 'Tab' }).defaultPrevented, false)
    if (cancel === 'outside') f.dispatch('pointerdown', {}, f.doc.createElement('div'))
    if (cancel === 'blur') emit(f.window, 'blur')
    if (cancel === 'close') f.picker.close()
    if (cancel === 'toggle') f.picker.open()
    assert.equal(f.classes.has('picking-color'), false)
    assert.equal(f.status.hidden, true)
    assert.equal(f.dispatch('pointerdown').defaultPrevented, false)
    assert.equal(f.dispatch('click').defaultPrevented, false)
    assert.deepEqual(f.reads, [])
    assert.deepEqual(f.changes, [])
    f.picker.open(); f.dispatch('click')
    assert.deepEqual(f.changes, ['#123456'])
  })
}

test('unreadable canvas reports an inline error and leaves the chosen color alone', t => {
  const f = fixture(t)
  f.context.getImageData = () => { throw new Error('tainted canvas') }
  f.picker.open(); f.dispatch('click')
  assert.deepEqual(f.changes, [])
  assert.equal(f.classes.has('picking-color'), false)
  assert.equal(f.status.hidden, false)
  assert.equal(f.status.textContent, 'Cannot read this canvas color.')
  f.picker.close()
  assert.equal(f.status.hidden, true)
})

test('object and note samples save to the shared toolkit automatically while manual colors keep the Add button', t => {
  const app = attributeApp(t, 'P=(0,0)')
  const doc = app.canvas.ownerDocument
  // This fixture has no DOM propagation; route the document's capture phase separately.
  const capture = new EventTarget(), addListener = doc.addEventListener.bind(doc)
  t.mock.method(doc, 'addEventListener', (type, listener, options) => {
    if (options?.capture) capture.addEventListener(type, listener, options)
    else addListener(type, listener, options)
  })
  app.browser.flush()
  function sample(root, pixel) {
    app.canvas.getContext('2d').getImageData = () => ({ data: new Uint8ClampedArray(pixel) })
    if (root.querySelector('.attributes-color-picker').hidden) emit(root.querySelector('.attributes-color-picker-toggle'), 'click')
    emit(root.querySelector('.attributes-color-sample'), 'click')
    const event = Object.assign(new Event('click', { cancelable: true }), { clientX: 500, clientY: 320 })
    Object.defineProperty(event, 'target', { value: app.canvas })
    capture.dispatchEvent(event)
    assert.equal(event.defaultPrevented, true)
    app.browser.flush()
  }
  app.open(1)
  sample(app.field('color-controls'), [18, 52, 86, 255])
  assert.equal(app.button(1).style['--object-color'], '#123456')
  assert.equal(app.field('recent-colors').children[0].dataset.color, '#123456')
  assert.equal(app.field('color-picker').hidden, false)
  app.undo(); app.open(1)
  assert.equal(app.button(1).style['--object-color'], '#333333')
  assert.equal(app.field('recent-colors').children[0].dataset.color, '#123456')
  app.set('custom-color', '#abcdef')
  assert.equal(app.field('recent-colors').children.some(button => button.dataset.color === '#abcdef'), false)
  emit(app.field('color-add'), 'click')
  assert.equal(app.field('recent-colors').children[0].dataset.color, '#abcdef')

  emit(app.commentInsert, 'click')
  app.browser.flush()
  const note = app.commentLayer.children[0]
  emit(note.querySelector('.comment-background-color'), 'click')
  sample(app.commentColorPopup, [10, 20, 255, 255])
  assert.equal(note.style['--comment-background'], '#0a14ff')
  assert.equal(app.field('recent-colors').children[0].dataset.color, '#0a14ff')
  assert.equal(app.commentColorPopup.hidden, false)
  app.undo()
  app.browser.flush()
  assert.equal(note.style['--comment-background'], '')
  assert.equal(app.field('recent-colors').children[0].dataset.color, '#0a14ff')
})
