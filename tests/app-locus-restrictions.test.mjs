/* Canvas gestures, persistence and editor selection for 2D restrictions. */
import assert from 'node:assert/strict'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { test } from 'node:test'
import { pointApp, emit } from './helpers/app-fixture.mjs'

function nearDots(actual, expected) {
  assert.equal(actual.length, expected.length)
  actual.forEach((point, i) => assert.ok(Math.hypot(point[0] - expected[i][0], point[1] - expected[i][1]) < 1e-5,
    `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`))
}

test('a restricted Point() drags along its locus with zoom suppression and one undo step', t => {
  const source = 'P=Point()\nRestrict(P,Distance(P,(0,0))==2)'
  const app = pointApp(t, source)
  nearDots(app.dots(), [[520, 300]])
  app.pointer('pointerdown', 620, 320)
  emit(app.canvas, 'wheel', { clientX: 620, clientY: 320, deltaY: -1000, deltaMode: 0 })
  app.pointer('pointermove', 740, 140)
  app.pointer('pointerup', 740, 140)
  nearDots(app.dots(), [[496, 228]])
  assertEditorSource(app.input, source)
  assert.equal(app.elements['.editor-visibility-lines'].children[1].children.length, 0)
  app.undo()
  nearDots(app.dots(), [[520, 300]])
  app.undo(true)
  nearDots(app.dots(), [[496, 228]])
})

test('restricted literal points keep full precision through capture loss and workspace refresh', t => {
  const entries = new Map(), storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) }
  const source = 'P=(2,0)\nRestrict(P,Distance(P,(0,0))==2)'
  let app = pointApp(t, source, storage)
  app.pointer('pointerdown', 620, 320)
  app.pointer('pointermove', 600, 220)
  app.pointer('lostpointercapture', 600, 220)
  assertEditorSource(app.input, source)
  nearDots(app.dots(), [[520, 300]])
  app.drag(620, 600, 220)
  const dots = app.dots(), code = app.input.value
  assert.equal(code, 'P=(1.414,1.414)\nRestrict(P,Distance(P,(0,0))==2)\n')
  emit(app.browser.window, 'pagehide')
  app.dispose()
  app = pointApp(t, '', storage)
  assertEditorSource(app.input, code)
  nearDots(app.dots(), dots)
  app.undo()
  assertEditorSource(app.input, source)
  nearDots(app.dots(), [[520, 300]])
  app.dispose()
})

test('typing a free input keeps the caret on its row when restricted literals above and below update', t => {
  const source = 'P=(2,0)\nA=(0,0)\nQ=(3,0)\nRestrict(P,Distance(P,A)==2)\nRestrict(Q,Distance(Q,A)==3)'
  const app = pointApp(t, source)
  const edited = source.replace('A=(0,0)', 'A=(1,1)')
  app.input.selectionStart = app.input.selectionEnd = edited.indexOf('A=') + 'A=(1,1)'.length
  app.edit(edited)
  assert.equal(app.errors.textContent, '')
  assert.equal(app.input.selectionStart, app.input.value.indexOf('A=') + 'A=(1,1)'.length)
  assert.equal(app.input.selectionEnd, app.input.selectionStart)
})

test('polygon boundary dragging follows corners, rolls back capture loss, and preserves undo after refresh', t => {
  const entries = new Map(), storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) }
  const source = 'P=(0,0)\nr=Region((-1,-1),(1,-1),(1,1),(-1,1))\nRestrict(P,IsContained(P,r))'
  let app = pointApp(t, source, storage)
  nearDots(app.dots(), [[400, 300]])
  app.pointer('pointerdown', 500, 320)
  app.pointer('pointermove', 680, 200)
  nearDots(app.dots(), [[460, 240]])
  app.pointer('pointermove', 680, 440)
  app.pointer('pointerup', 680, 440)
  nearDots(app.dots(), [[460, 360]])
  const movedSource = app.input.value
  app.pointer('pointerdown', 560, 380)
  app.pointer('pointermove', 300, 200)
  app.pointer('lostpointercapture', 300, 200)
  nearDots(app.dots(), [[460, 360]])
  assertEditorSource(app.input, movedSource)
  assert.equal(app.errors.textContent, '')
  emit(app.browser.window, 'pagehide')
  app.dispose()
  app = pointApp(t, '', storage)
  nearDots(app.dots(), [[460, 360]])
  app.undo()
  nearDots(app.dots(), [[400, 300]])
  app.undo(true)
  nearDots(app.dots(), [[460, 360]])
  app.dispose()
})
