/* Exercises vector and transformation outputs through dragging, sliders, and undo. */
import assert from 'node:assert/strict'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { test } from 'node:test'
import { emit, pointApp } from './helpers/app-fixture.mjs'

function gesture(app, from, to) {
  app.pointer('pointerdown', ...from)
  app.pointer('pointermove', ...to)
  app.pointer('pointerup', ...to)
}

test('vector and transformed points follow free inputs, stay fixed when grabbed, and undo together', t => {
  const source = 'A=(1,0)\nB=(2,1)\nC=3A+B\nR=Rotate(A,90,(0,0))\nT=Translate(A,B-A)\nQ=R'
  const app = pointApp(t, source)
  const before = [[460, 300], [520, 240], [700, 240], [400, 240], [520, 240], [400, 240]]
  assert.deepEqual(app.dots(), before)
  gesture(app, [800, 260], [860, 200]) // Grab computed C, rather than a free input.
  assertEditorSource(app.input, source)
  assert.deepEqual(app.dots(), before)
  gesture(app, [500, 260], [560, 200]) // The transformed point's alias stays fixed too.
  assertEditorSource(app.input, source)
  assert.deepEqual(app.dots(), before)
  gesture(app, [560, 320], [590, 290])
  assertEditorSource(app.input, source.replace('A=(1,0)', 'A=(1.5,0.5)'))
  const after = [[490, 270], [520, 240], [790, 150], [370, 210], [520, 240], [370, 210]]
  assert.deepEqual(app.dots(), after)
  app.undo()
  assertEditorSource(app.input, source)
  assert.deepEqual(app.dots(), before)
  app.undo(true)
  assert.deepEqual(app.dots(), after)
})

test('degree sliders rotate transformed points immediately and restore them on undo', t => {
  const source = 'theta=Slider(-90,90,90)\nR=Rotate((1,0),theta,(0,0))\nP=Translate(R,(2,1))'
  const app = pointApp(t, source)
  assert.deepEqual(app.dots(), [[400, 360], [520, 300]])
  const thumb = app.sliderLayer.children[0].children[1]
  emit(thumb, 'keydown', { key: 'End' })
  assertEditorSource(app.input, source)
  assert.deepEqual(app.dots(), [[400, 240], [520, 180]])
  app.undo()
  assert.deepEqual(app.dots(), [[400, 360], [520, 300]])
  app.undo(true)
  assert.deepEqual(app.dots(), [[400, 240], [520, 180]])
})
