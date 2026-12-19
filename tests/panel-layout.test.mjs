import assert from 'node:assert/strict'
import { test } from 'node:test'
import { editorFixture } from './helpers/editor-fixture.mjs'
import { browserFixture, emit } from './helpers/app-fixture.mjs'
import { moduleUrl } from './helpers/load-source.mjs'

const { bindMovablePanel } = await import(moduleUrl('src/ui/panel-layout.ts'))

function fixture(t) {
  const browser = browserFixture(t)
  const doc = editorFixture().panel.ownerDocument
  const space = doc.createElement('div'), panel = doc.createElement('div'), grip = doc.createElement('button')
  space.rect = { left: 0, top: 40, right: 900, bottom: 640, width: 900, height: 600 }
  Object.assign(space, { clientWidth: 900, clientHeight: 600 })
  Object.assign(panel, { offsetWidth: 320, offsetHeight: 280, className: 'equation-panel' })
  Object.assign(grip, { className: 'panel-grip', offsetLeft: 0, offsetTop: 0, offsetWidth: 320, offsetHeight: 24,
    rect: { left: 0, top: 40, width: 320, height: 24 } })
  space.append(panel); panel.append(grip)
  const storage = new Map()
  browser.window.localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) }
  const bind = () => bindMovablePanel(panel, 'editor', 'left')
  const layout = bind()
  t.after(() => layout.dispose())
  const pointer = (type, x, y, id = 1) => emit(grip, type, { button: 0, pointerId: id, clientX: x, clientY: y })
  return { browser, bind, layout, space, panel, grip, pointer, storage, doc }
}

test('only a deliberate drag moves the panel, with a preview and a committed edge on drop', t => {
  const { panel, space, grip, pointer, storage } = fixture(t)
  for (const [edge, x, y] of [['right', 895, 300], ['bottom', 450, 634], ['left', 6, 300], ['top', 450, 44]]) {
    const original = panel.dataset.dock
    pointer('pointerdown', 12, 50)
    pointer('pointermove', 14, 50)
    pointer('pointermove', x, y, 2)
    assert.equal(panel.dataset.dock, original)
    pointer('pointermove', x, y)
    assert.equal(panel.dataset.dock, 'float')
    assert.equal(space.children[1].dataset.dock, edge)
    pointer('pointerup', x, y)
    assert.equal(panel.dataset.dock, edge)
    assert.equal(JSON.parse([...storage.values()][0]).dock, edge)
    assert.equal(space.children.length, 1)
    assert.equal(grip.captured.size, 0)
  }
})

test('floating keeps the grab point and fits a shrinking workspace, including after reload', t => {
  const { panel, space, browser, bind, layout, pointer } = fixture(t)
  pointer('pointerdown', 12, 50)
  pointer('pointerup', 340, 240)
  assert.equal(panel.dataset.dock, 'float')
  assert.equal(panel.style['--float-x'], '328px')
  assert.equal(panel.style['--float-y'], '190px')
  layout.dispose()
  space.clientWidth = 400
  space.clientHeight = 300
  const restored = bind()
  assert.equal(panel.dataset.dock, 'float')
  assert.equal(panel.style['--float-x'], '80px')
  assert.equal(panel.style['--float-y'], '20px')
  space.clientWidth = 900
  browser.observers.at(-1).callback()
  assert.equal(panel.style['--float-x'], '328px')
  restored.dispose()
})

test('cancelled drags and disposal release capture, clear the preview and keep the previous placement', t => {
  const { layout, storage, space, panel, grip, pointer } = fixture(t)
  for (const cancel of ['pointercancel', 'lostpointercapture', 'Escape', 'dispose']) {
    pointer('pointerdown', 12, 50)
    pointer('pointermove', 898, 380)
    assert.equal(panel.dataset.dock, 'float')
    if (cancel === 'dispose') layout.dispose()
    else if (cancel === 'Escape') emit(grip, 'keydown', { key: 'Escape' })
    else pointer(cancel, 898, 380)
    assert.equal(panel.dataset.dock, 'left')
    assert.equal(space.children.length, 1)
    assert.equal(storage.size, 0)
    assert.equal(grip.captured.size, 0)
  }
  pointer('pointerdown', 12, 50)
  assert.equal(grip.captured.size, 0)
})

test('clicking a grip offers the same placements and returns focus to the grip', t => {
  const { doc, panel, grip } = fixture(t)
  grip.click()
  const menu = doc.body.firstElementChild
  assert.equal(grip.getAttribute('aria-expanded'), 'true')
  assert.equal(doc.activeElement.textContent, 'Dock left')
  emit(menu, 'keydown', { key: 'ArrowDown' })
  assert.equal(doc.activeElement.textContent, 'Dock right')
  doc.activeElement.click()
  assert.equal(panel.dataset.dock, 'right')
  assert.equal(doc.body.children.length, 0)
  assert.equal(doc.activeElement, grip)
  grip.click()
  emit(doc.body.firstElementChild, 'keydown', { key: 'Escape' })
  assert.equal(grip.getAttribute('aria-expanded'), 'false')
  assert.equal(doc.activeElement, grip)
})

test('the leading edge can dock on the right while the grip is still inside the canvas', t => {
  const { panel, pointer, space } = fixture(t)
  pointer('pointerdown', 12, 50)
  pointer('pointermove', 592, 250)
  assert.equal(space.children[1].dataset.dock, 'right')
  pointer('pointerup', 592, 250)
  assert.equal(panel.dataset.dock, 'right')
})

test('each edge previews on panel contact and clears again one pixel away', t => {
  const { pointer, space } = fixture(t)
  pointer('pointerdown', 12, 50)
  for (const [edge, x, y, dx, dy] of [
    ['left', 12, 200, 1, 0], ['right', 592, 200, -1, 0],
    ['top', 300, 50, 0, 1], ['bottom', 300, 370, 0, -1],
  ]) {
    pointer('pointermove', x + dx, y + dy)
    assert.equal(space.children.length, 1)
    pointer('pointermove', x, y)
    assert.equal(space.children[1].dataset.dock, edge)
    pointer('pointermove', x + dx, y + dy)
    assert.equal(space.children.length, 1)
  }
})
