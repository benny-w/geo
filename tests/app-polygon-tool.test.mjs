/* Tests polygon tool naming, revisits, snapped vertices, completion, and rollback. */
import assert from 'node:assert/strict'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { test } from 'node:test'
import { emit, pointApp } from './helpers/app-fixture.mjs'

function click(app, x, y = 320) {
  app.pointer('pointerdown', x, y)
  app.pointer('pointerup', x, y)
}
const selected = app => app.elements['.editor-highlight-lines'].children.flatMap((row, index) =>
  row.classList.contains('is-selected') ? [index + 1] : [])

test('a polygon with only its first vertex draws the dashed cursor edge once', t => {
  const app = pointApp(t, '')
  emit(app.tools.polygon, 'click')
  click(app, 500, 320)
  for (const [x, y] of [[510, 590], [560, 200], [740, 320]]) {
    app.pointer('pointermove', x, y)
    app.calls.length = 0
    app.browser.flush()
    const previews = app.calls.filter(([name, style, width]) => name === 'stroke' && style === '#333333' && width === 1)
    assert.equal(previews.length, 1, 'opposite traversals must not overdraw the dash gaps')
  }
  assertEditorSource(app.input, 'A = (0, 0)')
})

test('polygon mode creates points on release, previews bounded edges, and closes a triangle with opposite-side names', t => {
  const app = pointApp(t, '')
  emit(app.tools.polygon, 'click')
  app.pointer('pointerdown', 500, 320)
  assertEditorSource(app.input, '')
  app.pointer('pointerup', 500, 320)
  assertEditorSource(app.input, 'A = (0, 0)')
  click(app, 620, 320)
  app.pointer('pointermove', 560, 200)
  app.calls.length = 0
  app.browser.flush()
  assert.equal(app.calls.filter(([name, style, width]) => name === 'stroke' && style === '#333333' && width === 1).length, 3)
  click(app, 560, 200)
  assertEditorSource(app.input, 'A = (0, 0)\nB = (2, 0)\nC = (1, 2)')
  click(app, 500, 320)
  assert.ok(app.input.value.endsWith('c, a, b, t = Polygon(A, B, C)\n'))
  assert.deepEqual(selected(app), [1, 2, 3, 4])
  assert.equal(app.errors.textContent, '')
  emit(app.input.ownerDocument, 'keydown', { key: 'Delete' })
  assertEditorSource(app.input, '')
  app.undo()
  assert.ok(app.input.value.endsWith('c, a, b, t = Polygon(A, B, C)\n'))
})

test('successive triangles start immediately and close within the larger point hit area', t => {
  const app = pointApp(t, '')
  emit(app.tools.polygon, 'click')
  for (const [x, y] of [[500, 320], [620, 320], [560, 200], [509, 320]]) click(app, x, y)
  const first = app.input.value
  assert.match(first, /Polygon\(A, B, C\)/)
  for (const [x, y] of [[260, 500], [380, 500], [320, 380], [269, 500]]) click(app, x, y)
  const second = app.input.value
  assert.match(second, /Polygon\(D, E, F\)/)
  assert.equal(app.errors.textContent, '')
  app.undo()
  assertEditorSource(app.input, first)
  app.undo(true)
  assertEditorSource(app.input, second)
})

for (const [kind, source, outputs] of [
  ['new vertices', 'A=7\nB=8\nC=9', 'f, d, e, t'],
  ['reused vertices', 'D=(0,0)\nE=(2,0)\nF=(1,2)', 'f, d, e, t'],
  ['occupied names', 'D=(0,0)\nE=(2,0)\nF=(1,2)\nd=1\nd1=2\ne=3\nf=4\nf2=5\nt=6', 'f1, d2, e1, t1'],
]) {
  test(`triangle DEF names its opposite sides d, e, f with ${kind}`, t => {
    const app = pointApp(t, source)
    emit(app.tools.polygon, 'click')
    click(app, 500, 320)
    click(app, 620, 320)
    click(app, 560, 200)
    click(app, 500, 320)
    assert.ok(app.input.value.endsWith(`${outputs} = Polygon(D, E, F)\n`))
    assert.equal(app.errors.textContent, '')
    const completed = app.input.value
    app.undo()
    assertEditorSource(app.input, source)
    app.undo(true)
    assertEditorSource(app.input, completed)
  })
}

test('quadrilaterals get a free lowercase name and numbered side names without selecting reused vertices', t => {
  const app = pointApp(t, 'P=(0,0)\na=7\nb1=8')
  emit(app.tools.polygon, 'click')
  click(app, 500, 320)
  click(app, 620, 320)
  click(app, 620, 200)
  click(app, 500, 200)
  click(app, 500, 320)
  assert.ok(app.input.value.endsWith('b2, b3, b4, b5, b = Polygon(P, A, B, C)\n'))
  assert.deepEqual(selected(app), [4, 5, 6, 7])
  assert.equal(app.errors.textContent, '')
})

test('earlier non-starting vertices can be revisited while the most recent vertex is ignored', t => {
  const app = pointApp(t, 'A=(0,0)\nB=(2,0)\nC=(2,2)\nD=(0,2)')
  emit(app.tools.polygon, 'click')
  click(app, 500, 320)
  click(app, 620, 320)
  click(app, 620, 320)
  click(app, 620, 200)
  click(app, 620, 320)
  click(app, 500, 200)
  click(app, 500, 320)
  assert.ok(app.input.value.endsWith('a1, a2, a3, a4, a5, a = Polygon(A, B, C, B, D)\n'))
  assert.deepEqual(selected(app), [5])
  assert.equal(app.errors.textContent, '')
})

for (const cancel of ['Escape', 'Backspace', 'Delete', 'editor', 'toolbar', 'same first point', 'undo']) {
  test(`unfinished polygon cancellation by ${cancel} removes every new vertex and preserves existing points`, t => {
    const source = 'P=(0,0)'
    const app = pointApp(t, source)
    emit(app.tools.polygon, 'click')
    click(app, 620, 320)
    if (cancel !== 'same first point') {
      click(app, 500, 320)
      click(app, 560, 200)
    }
    if (cancel === 'editor') emit(app.panel, 'pointerdown')
    else if (cancel === 'toolbar') emit(app.tools.line, 'click')
    else if (cancel === 'same first point') click(app, 620, 320)
    else if (cancel === 'undo') app.undo()
    else emit(app.input.ownerDocument, 'keydown', { key: cancel })
    assertEditorSource(app.input, source)
    app.undo(true)
    assertEditorSource(app.input, source)
    assert.deepEqual(app.dots(), [[400, 300]])
  })
}

test('polygon vertex snapping follows curves and intersections, and text edits preserve unrelated input on cancellation', t => {
  const source = 'g=Graph("y=0")\nh=Graph("x=2")'
  const app = pointApp(t, source)
  emit(app.tools.polygon, 'click')
  click(app, 560, 316)
  assert.ok(app.input.value.endsWith('A = Point(g)\n'))
  click(app, 623, 317)
  assert.ok(app.input.value.endsWith('B = IntersectList(g, h)[0]\n'))
  app.edit(`${app.input.value}n=7`)
  assertEditorSource(app.input, `${source}\nn=7`)
  assert.equal(app.errors.textContent, '')
})

test('closing with fewer than three vertices does not create an invalid polygon', t => {
  const app = pointApp(t, '')
  emit(app.tools.polygon, 'click')
  click(app, 500, 320)
  click(app, 620, 320)
  click(app, 500, 320)
  assertEditorSource(app.input, 'A = (0, 0)\nB = (2, 0)')
  assert.equal(app.errors.textContent, '')
  emit(app.input.ownerDocument, 'keydown', { key: 'Escape' })
  assertEditorSource(app.input, '')
})
