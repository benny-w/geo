/* Exercises editor sizing gestures, bounds, cancellation, and listener cleanup. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture, assertEditorSource } from './helpers/editor-fixture.mjs'
import { browserFixture, emit, pointApp } from './helpers/app-fixture.mjs'

const { bindEditorResize } = await import(moduleUrl('src/ui/editor/resize.ts'))

function fixture(t) {
  const browser = browserFixture(t)
  const { panel, elements } = editorFixture()
  const handle = elements['.editor-resize']
  const heightHandle = panel.ownerDocument.createElement('div')
  elements['.editor-resize-height'] = heightHandle
  for (const side of ['left', 'top', 'corner']) elements['.editor-resize-' + side] = panel.ownerDocument.createElement('div')
  let available = 1000
  const workspace = panel.ownerDocument.createElement('div')
  workspace.getBoundingClientRect = () => ({ width: available })
  workspace.append(panel)
  panel.getBoundingClientRect = () => ({ width: panel.classList.contains('is-collapsed') ? 0 :
    Math.min(parseFloat(panel.style['--editor-width'] ?? '320'), parseFloat(panel.style['--editor-max-width'] ?? String(available - 160))) })
  const resize = bindEditorResize(panel)
  t.after(() => resize.dispose())
  const pointer = (type, x, extra = {}) => emit(handle, type, { button: 0, pointerId: 1, clientX: x, ...extra })
  return { panel, handle, heightHandle, browser, workspace, resize, pointer, width: () => panel.getBoundingClientRect().width,
    screen(width) { available = width; emit(browser.window, 'resize') } }
}

test('editor edge resizes within bounds, captures the pointer, and supports keyboard sizing', t => {
  const app = fixture(t)
  assert.equal(app.handle.attributes['aria-valuenow'], '320')
  app.pointer('pointerdown', 320)
  app.pointer('pointermove', 480, { pointerId: 2 })
  assert.equal(app.width(), 320)
  app.pointer('pointermove', 480)
  assert.equal(app.width(), 480)
  app.pointer('pointermove', 2000)
  assert.equal(app.width(), 840)
  app.pointer('pointermove', -2000)
  assert.equal(app.width(), 240)
  app.pointer('pointerup', -2000)
  assert.equal(app.handle.captured.size, 0)
  emit(app.handle, 'keydown', { key: 'ArrowRight' })
  assert.equal(app.width(), 250)
  emit(app.handle, 'keydown', { key: 'ArrowLeft' })
  assert.equal(app.width(), 240)
  emit(app.handle, 'keydown', { key: 'End' })
  assert.equal(app.width(), 840)
  app.screen(360)
  assert.equal(app.width(), 200)
  assert.equal(app.handle.attributes['aria-valuemax'], '200')
  emit(app.handle, 'keydown', { key: 'Home' })
  assert.equal(app.width(), 200)
})

test('cancelled editor resize gestures restore width, and disposal releases capture and listeners', t => {
  const app = fixture(t)
  for (const finish of ['pointercancel', 'lostpointercapture', 'escape', 'cancel']) {
    app.pointer('pointerdown', 320)
    app.pointer('pointermove', 480)
    assert.equal(app.width(), 480)
    if (finish === 'escape') emit(app.browser.window, 'keydown', { key: 'Escape' })
    else if (finish === 'cancel') app.resize.cancel()
    else app.pointer(finish, 480)
    assert.equal(app.width(), 320)
    assert.equal(app.handle.captured.size, 0)
  }
  app.pointer('pointerdown', 320, { button: 2 })
  app.pointer('pointermove', 480)
  assert.equal(app.width(), 320)
  app.pointer('pointerdown', 320)
  app.pointer('pointermove', 480)
  app.resize.dispose()
  assert.equal(app.width(), 320)
  assert.equal(app.handle.captured.size, 0)
  app.pointer('pointerdown', 320)
  app.pointer('pointermove', 480)
  emit(app.handle, 'keydown', { key: 'End' })
  assert.equal(app.width(), 320)
})

test('code fade follows horizontal scrolling and viewport resizing without changing source', t => {
  const source = 'P=(0,0)\ng=Line((0,0),(100,100))'
  const app = pointApp(t, source)
  const scroller = app.elements['.editor-input-scroll']
  assert.equal(scroller.style['--editor-viewport-width'], '300px')
  scroller.scrollLeft = 120
  emit(scroller, 'scroll')
  assert.equal(scroller.style['--editor-scroll-left'], '120px')
  scroller.clientWidth = 450
  app.browser.observers.forEach(observer => observer.callback())
  assert.equal(scroller.style['--editor-viewport-width'], '450px')
  assertEditorSource(app.input, source)
})


test('editor resizing skips boxless wrappers and reserves the visible wizard width', t => {
  const app = fixture(t), wrapper = app.panel.ownerDocument.createElement('section'), sidebar = app.panel.ownerDocument.createElement('aside')
  wrapper.getBoundingClientRect = () => ({ width: 0 })
  sidebar.tagName = 'ASIDE'
  sidebar.getBoundingClientRect = () => ({ width: sidebar.hidden ? 0 : 300 })
  app.workspace.append(wrapper, sidebar); wrapper.append(app.panel)
  app.panel.parentElement = wrapper
  emit(app.browser.window, 'resize')
  assert.equal(app.handle.attributes['aria-valuemax'], '540')
  app.pointer('pointerdown', 320); app.pointer('pointermove', 420); app.pointer('pointerup', 420)
  assert.equal(app.width(), 420, 'the first drag expands rather than collapsing to a zero-width wrapper')
  app.pointer('pointerdown', 420); app.pointer('pointermove', 1000); app.pointer('pointerup', 1000)
  assert.equal(app.width(), 540, 'the wizard and canvas retain room')
  sidebar.hidden = true
  app.browser.observers[0].callback()
  assert.equal(app.handle.attributes['aria-valuemax'], '840')
  emit(app.handle, 'keydown', { key: 'End' }); assert.equal(app.width(), 840)
  sidebar.hidden = false
  app.browser.observers[0].callback()
  assert.equal(app.width(), 540, 'opening a wizard constrains an already-wide editor')
  emit(app.handle, 'keydown', { key: 'Home' }); assert.equal(app.width(), 240)
  app.resize.dispose()
  assert.equal(app.browser.observers[0].disconnected, true)
})

test('right and bottom dock separators follow the pointer and the arrow direction', t => {
  const app = fixture(t)
  app.panel.dataset.dock = 'right'
  app.pointer('pointerdown', 600)
  app.pointer('pointermove', 560)
  app.pointer('pointerup', 560)
  assert.equal(app.width(), 360)
  emit(app.handle, 'keydown', { key: 'ArrowRight', shiftKey: true })
  assert.equal(app.width(), 359)

  app.panel.dataset.dock = 'bottom'
  app.workspace.getBoundingClientRect = () => ({ width: 900, height: 600 })
  app.panel.getBoundingClientRect = () => ({ width: 900, height: parseFloat(app.panel.style['--editor-height'] ?? '180') })
  emit(app.browser.window, 'resize')
  assert.equal(app.handle.attributes['aria-orientation'], 'horizontal')
  app.pointer('pointerdown', 100, { clientY: 420 })
  app.pointer('pointermove', 100, { clientY: 390 })
  app.pointer('pointerup', 100, { clientY: 390 })
  assert.equal(app.panel.style['--editor-height'], '210px')
  emit(app.handle, 'keydown', { key: 'ArrowUp' })
  assert.equal(app.panel.style['--editor-height'], '220px')
  emit(app.handle, 'keydown', { key: 'End' })
  assert.equal(app.panel.style['--editor-height'], '500px')
})

test('the floating bottom edge resizes height independently and respects remaining canvas space', t => {
  const app = fixture(t)
  app.panel.dataset.dock = 'float'
  app.panel.offsetTop = 120
  app.workspace.getBoundingClientRect = () => ({ width: 900, height: 600 })
  app.panel.getBoundingClientRect = () => ({ width: 320, height: parseFloat(app.panel.style['--floating-editor-height'] ?? '260') })
  const handle = app.heightHandle
  emit(handle, 'pointerdown', { button: 0, pointerId: 1, clientY: 380 })
  emit(handle, 'pointermove', { pointerId: 1, clientY: 430 })
  assert.equal(app.panel.style['--floating-editor-height'], '310px')
  emit(app.browser.window, 'keydown', { key: 'Escape' })
  assert.equal(app.panel.style['--floating-editor-height'], '260px')
  emit(handle, 'keydown', { key: 'End' })
  assert.equal(app.panel.style['--floating-editor-height'], '480px')
  assert.equal(app.panel.style['--editor-width'], undefined)
  assert.equal(app.panel.style['--editor-height'], undefined)
})

test('floating left and top resizes anchor the opposite edge, and corner resize changes both dimensions', t => {
  const app = fixture(t), panel = app.panel
  Object.assign(panel, { offsetLeft: 100, offsetTop: 80 })
  panel.dataset.dock = 'float'
  app.workspace.getBoundingClientRect = () => ({ width: 900, height: 600 })
  panel.getBoundingClientRect = () => ({
    width: parseFloat(panel.style['--editor-width'] ?? '320'),
    height: parseFloat(panel.style['--floating-editor-height'] ?? '240'),
  })
  panel.addEventListener('panelresizeorigin', ({ detail }) => {
    panel.offsetLeft = detail.x
    panel.offsetTop = detail.y
  })
  function resize(side, dx, dy) {
    const handle = panel.querySelector('.editor-resize-' + side)
    emit(handle, 'pointerdown', { button: 0, pointerId: 1, clientX: 160, clientY: 160 })
    emit(handle, 'pointerup', { pointerId: 1, clientX: 160 + dx, clientY: 160 + dy })
  }
  resize('left', -30, 0)
  resize('top', 0, -20)
  assert.deepEqual([panel.offsetLeft, panel.offsetTop], [70, 60])
  assert.deepEqual(panel.getBoundingClientRect(), { width: 350, height: 260 })
  resize('corner', 20, 35)
  assert.deepEqual([panel.offsetLeft, panel.offsetTop], [70, 60])
  assert.deepEqual(panel.getBoundingClientRect(), { width: 370, height: 295 })
})
