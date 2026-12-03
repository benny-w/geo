/* Selected points use the same editable inputs and constraints as pointer moves. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { emit, pointApp } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'

function key(app, key, options = {}) {
  const event = Object.assign(new Event('keydown', { cancelable: true }), { key, ...options })
  app.input.ownerDocument.dispatchEvent(event)
  return event
}

function click(app, x = 500, y = 320) {
  app.pointer('pointerdown', x, y)
  app.pointer('pointerup', x, y)
}

function nearDots(app, expected) {
  const actual = app.dots()
  assert.equal(actual.length, expected.length)
  actual.forEach((point, i) => assert.ok(Math.hypot(point[0] - expected[i][0], point[1] - expected[i][1]) < 0.02,
    `${point} should be near ${expected[i]}`))
}

test('arrow keys move a selected literal point through its alias and update dependents, with finer Shift steps', t => {
  const source = 'A=(0,0)\nQ=A\nB=(2,0)\nM=Midpoint(A,B)'
  const app = pointApp(t, source)
  click(app) // Q wins the overlapping point pick.
  for (const [direction, expected] of [
    ['ArrowRight', [[410, 300], [410, 300], [520, 300], [465, 300]]],
    ['ArrowUp', [[410, 290], [410, 290], [520, 300], [465, 295]]],
    ['ArrowLeft', [[400, 290], [400, 290], [520, 300], [460, 295]]],
    ['ArrowDown', [[400, 300], [400, 300], [520, 300], [460, 300]]],
  ]) {
    assert.equal(key(app, direction).defaultPrevented, true)
    nearDots(app, expected)
  }
  assert.equal(key(app, 'ArrowRight', { shiftKey: true }).defaultPrevented, true)
  nearDots(app, [[401, 300], [401, 300], [520, 300], [460.5, 300]])
  assert.equal(app.input.value.split('\n')[1], 'Q=A')
  app.undo()
  nearDots(app, [[400, 300], [400, 300], [520, 300], [460, 300]])
  app.undo(true)
  nearDots(app, [[401, 300], [401, 300], [520, 300], [460.5, 300]])
})

test('stored Point inputs retain keyboard moves through repeats, undo/redo and unrelated edits', t => {
  const source = 'A=Point()'
  const app = pointApp(t, source)
  click(app)
  key(app, 'ArrowUp')
  key(app, 'ArrowUp', { repeat: true })
  nearDots(app, [[400, 280]])
  assertEditorSource(app.input, source)
  app.undo()
  nearDots(app, [[400, 290]])
  app.undo(true)
  nearDots(app, [[400, 280]])
  app.edit(`${source}\nn=7`)
  nearDots(app, [[400, 280]])
})

test('keyboard movement projects constrained aliases onto their entire segment and supports undo', t => {
  const source = 's=Segment((0,0),(0,0.2))\nA=Point(s)\nQ=A'
  const app = pointApp(t, source)
  click(app)
  key(app, 'ArrowUp')
  nearDots(app, [[400, 290], [400, 290]])
  key(app, 'ArrowUp')
  nearDots(app, [[400, 288], [400, 288]])
  key(app, 'ArrowRight', { shiftKey: true })
  nearDots(app, [[400, 288], [400, 288]])
  assertEditorSource(app.input, source)
  app.undo(); app.undo()
  nearDots(app, [[400, 290], [400, 290]])
  app.undo(true)
  nearDots(app, [[400, 288], [400, 288]])
})

test('keyboard steps follow screen directions and size after panning and zooming', t => {
  const app = pointApp(t, 'A=Point()')
  app.pointer('pointerdown', 800, 500)
  app.pointer('pointermove', 860, 500)
  app.pointer('pointerup', 860, 500)
  emit(app.canvas, 'wheel', { clientX: 560, clientY: 320, deltaY: -Math.log(2) / 0.001, deltaMode: 0 })
  nearDots(app, [[460, 300]])
  click(app, 560)
  key(app, 'ArrowRight')
  key(app, 'ArrowUp', { shiftKey: true })
  nearDots(app, [[470, 299]])
})

test('keyboard moves preserve curve and restriction constraints and survive saving', t => {
  const entries = new Map()
  const storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) }
  const source = 'A=Point()\nRestrict(A,A.y==0)\nc=Circle((3,0),1)\nP=Point(c)'
  let app = pointApp(t, source, storage)
  click(app)
  key(app, 'ArrowRight')
  key(app, 'ArrowUp')
  const restricted = app.dots()[0]
  assert.ok(Math.abs(restricted[0] - 410) < 0.02)
  assert.ok(Math.abs(restricted[1] - 300) < 1e-5)
  click(app, 620) // P starts at the circle's nearest point to the origin.
  key(app, 'ArrowUp')
  const moved = app.dots()
  assert.ok(moved[1][1] < 300)
  assert.ok(Math.abs(Math.hypot(moved[1][0] - 580, moved[1][1] - 300) - 60) < 1e-5)
  assertEditorSource(app.input, source)
  emit(app.browser.window, 'pagehide')
  app.dispose()
  app = pointApp(t, '', storage)
  nearDots(app, moved)
  app.undo()
  nearDots(app, [restricted, [520, 300]])
  app.undo(true)
  nearDots(app, moved)
  app.dispose()
})

test('arrow keys stay native outside the canvas, with modifiers, during composition, and after disposal', t => {
  const app = pointApp(t, 'A=Point()'), doc = app.input.ownerDocument
  click(app)
  for (const focused of [app.input, doc.createElement('input'), doc.createElement('select'),
    Object.assign(doc.createElement('div'), { isContentEditable: true }), app.tools.point, null]) {
    doc.activeElement = focused
    assert.equal(key(app, 'ArrowRight').defaultPrevented, false)
  }
  app.canvas.focus()
  for (const options of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }]) {
    assert.equal(key(app, 'ArrowRight', options).defaultPrevented, false)
  }
  const handled = Object.assign(new Event('keydown', { cancelable: true }), { key: 'ArrowRight' })
  handled.preventDefault(); doc.dispatchEvent(handled)
  nearDots(app, [[400, 300]])
  app.dispose()
  assert.equal(key(app, 'ArrowRight').defaultPrevented, false)
})

test('fixed points, empty space, and multiple selections do not move or create undo entries', t => {
  const source = 'A=(0+0,0)\nB=(2,0)'
  const app = pointApp(t, source)
  app.edit(`${source}\nn=7`)
  click(app)
  assert.equal(key(app, 'ArrowRight').defaultPrevented, false)
  click(app, 800, 500)
  assert.equal(key(app, 'ArrowRight').defaultPrevented, false)
  key(app, 'a', { ctrlKey: true })
  assert.equal(key(app, 'ArrowRight').defaultPrevented, false)
  nearDots(app, [[400, 300], [520, 300]])
  app.undo()
  assertEditorSource(app.input, source)
})
