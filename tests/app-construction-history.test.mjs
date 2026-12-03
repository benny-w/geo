/* Completed constructions undo and redo with their new points as a single edit. */
import assert from 'node:assert/strict'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { test } from 'node:test'
import { emit, pointApp } from './helpers/app-fixture.mjs'

function click(app, x, y = 320) {
  app.pointer('pointerdown', x, y)
  app.pointer('pointerup', x, y)
}

for (const mode of ['line', 'polygon']) {
  for (const existing of ['', 'P=(0,0)', 'Q=(2,0)', 'P=(0,0)\nQ=(2,0)\nR=(1,2)']) {
    test(`${mode} undo groups new points, preserves reused points, and keeps earlier edits (${existing || 'all new'})`, t => {
      const app = pointApp(t, existing)
      const source = `${existing}${existing ? '\n' : ''}n=7`
      app.edit(source)
      const before = app.dots()
      emit(app.tools[mode], 'click')
      click(app, 500)
      click(app, 620)
      if (mode === 'polygon') {
        click(app, 560, 200)
        click(app, 500)
      }
      const completed = app.input.value
      const positions = app.dots()
      assert.ok(completed.includes(mode === 'line' ? 'Line(' : 'Polygon('))
      app.undo()
      assertEditorSource(app.input, source)
      assert.deepEqual(app.dots(), before)
      app.undo()
      assertEditorSource(app.input, existing, 'no provisional point edits remain in history')
      app.undo(true)
      assertEditorSource(app.input, source)
      app.undo(true)
      assertEditorSource(app.input, completed)
      assert.deepEqual(app.dots(), positions)
      assert.equal(app.errors.textContent, '')
    })
  }

  test(`${mode} redo restores curve and intersection points at their placed positions`, t => {
    const source = 'g=Graph("y=0")\nh=Graph("x=2")'
    const app = pointApp(t, source)
    emit(app.tools[mode], 'click')
    click(app, 560, 316)
    click(app, 623, 317)
    if (mode === 'polygon') {
      click(app, 560, 200)
      click(app, 560)
    }
    const completed = app.input.value
    const positions = app.dots()
    assert.ok(completed.includes('A = Point(g)'))
    assert.ok(completed.includes('B = IntersectList(g, h)[0]'))
    app.undo()
    assertEditorSource(app.input, source)
    assert.deepEqual(app.dots(), [])
    app.undo(true)
    assertEditorSource(app.input, completed)
    assert.deepEqual(app.dots(), positions)
    assert.equal(app.errors.textContent, '')
  })
}

for (const mode of ['circleRadius', 'segmentLength']) {
  test(`switching from pending ${mode} to a line clears provisional state and preserves undo branches`, t => {
    const app = pointApp(t, 'P=Point()')
    const source = 'P=Point()\nn=7'
    app.edit(source)
    const before = app.dots()
    emit(app.tools[mode], 'click')
    click(app, 620, 200)
    app.numberField.value = '3'
    emit(app.numberField, 'input')
    assert.equal(app.numberInput.hidden, false)

    emit(app.choices[2][0], 'click') // Explicitly choose Line after the panel remembered Segment with length.
    assert.equal(app.numberInput.hidden, true)
    assertEditorSource(app.input, source)
    assert.deepEqual(app.dots(), before)
    click(app, 500)
    click(app, 680, 260)
    const completed = app.input.value
    const positions = app.dots()
    assert.equal(completed, `${source}\nA = (3, 1)\na = Line(P, A)\n`)
    assert.equal(app.errors.textContent, '')

    app.undo()
    assertEditorSource(app.input, source)
    assert.deepEqual(app.dots(), before)
    app.undo()
    assertEditorSource(app.input, 'P=Point()')
    app.undo(true)
    app.undo(true)
    assertEditorSource(app.input, completed)
    assert.deepEqual(app.dots(), positions)
  })
}
