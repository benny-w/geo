/* Object context-menu renames combine source, labels, and history in one action. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { attributeApp, emit } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'

function openRename(app, x = 500, y = 320) {
  emit(app.canvas, 'contextmenu', { clientX: x, clientY: y })
  assert.equal(app.menuElements.rename.hidden, false)
  emit(app.menuElements.rename, 'click')
  const form = app.canvasMenu.querySelector('.object-rename')
  assert.equal(form.hidden, false)
  return { form, labelField: form.querySelector('.object-rename-label-field'), name: form.querySelector('.object-rename-name'), label: form.querySelector('.object-rename-label'),
    error: form.querySelector('.object-rename-error'), cancel: form.querySelector('.object-rename-cancel') }
}

test('point rename popup updates source and labels together with one-step undo and redo', t => {
  const source = 'A=Point()\nB=(2,0)\ng=Segment(A,B)\nGraph("y=A.x")'
  const app = attributeApp(t, source)
  app.open(1)
  app.set('custom-color', '#12abcd')
  app.set('label', 'Custom', 'input')
  const rename = openRename(app)
  assert.equal(rename.name.value, 'A')
  assert.equal(rename.labelField.hidden, false)
  assert.equal(rename.label.value, 'Custom')
  assert.equal(app.canvas.ownerDocument.activeElement, rename.name)
  assert.deepEqual([rename.name.selectionStart, rename.name.selectionEnd], [0, 1])
  rename.name.value = "P'"
  rename.label.value = 'New vertex'
  emit(rename.form, 'submit')
  assertEditorSource(app.input, 'P\'=Point()\nB=(2,0)\ng=Segment(P\',B)\nGraph("y=P\'.x")')
  assert.equal(app.canvasMenu.hidden, true)
  assert.equal(app.canvas.ownerDocument.activeElement, app.canvas)
  app.open(1)
  assert.equal(app.field('label').value, 'New vertex')
  assert.equal(app.button(1).style['--object-color'], '#12abcd')
  app.undo()
  assertEditorSource(app.input, source)
  app.open(1)
  assert.equal(app.field('label').value, 'Custom')
  app.undo(true)
  app.open(1)
  assert.equal(app.field('label').value, 'New vertex')
  assert.equal(app.errors.textContent, '')
})

test('reusing a deleted point name comments dangling rows in the same undo step', t => {
  const source = 'A=Point()\nB=(2,0)\ng=Segment(A,B)\nstale=Line(P,B)\nGraph("y=P.x")'
  const prior = `${source}\nP=(4,0)`
  const app = attributeApp(t, prior)
  app.open(6)
  app.color(2)
  app.edit(source, { start: source.length, end: prior.length })
  app.open(1)
  app.color(3)
  const rename = openRename(app)
  rename.name.value = 'P'
  emit(rename.form, 'submit')
  const renamed = 'P=Point()\nB=(2,0)\ng=Segment(P,B)\n// stale=Line(P,B)\n// Graph("y=P.x")'
  assertEditorSource(app.input, renamed)
  assert.equal(app.canvasMenu.hidden, true)
  assert.equal(app.errors.textContent, '')
  assert.equal(app.button(1).style['--object-color'], '#c74440')
  app.undo()
  assertEditorSource(app.input, source)
  app.undo(true)
  assertEditorSource(app.input, renamed)
  assert.equal(app.errors.textContent, '')
})

test('renaming with an unchanged label field retains the custom caption', t => {
  const app = attributeApp(t, 'A=(0,0)\nB=(2,0)')
  app.open(1)
  app.set('label', 'Vertex', 'input')
  const rename = openRename(app)
  assert.equal(rename.labelField.hidden, false)
  assert.equal(rename.label.value, 'Vertex')
  rename.name.value = 'P'
  emit(rename.form, 'submit')
  assertEditorSource(app.input, 'P=(0,0)\nB=(2,0)')
  app.open(1)
  assert.equal(app.field('label').value, 'Vertex')
  app.undo()
  app.open(1)
  assert.equal(app.field('label').value, 'Vertex')
  const reopened = openRename(app)
  assert.equal(reopened.label.value, 'Vertex')
  assert.equal(reopened.labelField.hidden, false)
})

test('clearing a custom point label restores the automatic label without changing the name', t => {
  const source = 'A=(0,0)'
  const app = attributeApp(t, source)
  app.open(1)
  app.set('label', 'Vertex', 'input')
  const rename = openRename(app)
  rename.label.value = '  '
  emit(rename.form, 'submit')
  assertEditorSource(app.input, source)
  app.open(1)
  assert.equal(app.field('label').value, 'A')
  assert.equal(openRename(app).labelField.hidden, true)
  app.undo()
  assert.equal(openRename(app).label.value, 'Vertex')
})

test('rename targets the right-clicked point within a selection and leaves other labels alone', t => {
  const app = attributeApp(t, 'A=(0,0)\nB=(2,0)')
  for (const [index, row] of [1, 2].entries()) {
    emit(app.elements['.editor-line-numbers'].children[row - 1], 'click', { metaKey: index > 0 })
  }
  const rename = openRename(app, 620)
  assert.equal(rename.name.value, 'B')
  rename.name.value = 'Q'
  emit(rename.form, 'submit')
  assertEditorSource(app.input, 'A=(0,0)\nQ=(2,0)')
  emit(app.elements['.editor-line-numbers'].children[0], 'click')
  app.open(1)
  assert.equal(app.field('label').value, 'A')
})

test('invalid names stay in the popup and cancellation leaves source and history unchanged', t => {
  const source = 'A=(0,0)\nB=(2,0)'
  const app = attributeApp(t, source)
  app.open(1)
  app.set('label', 'Vertex', 'input')
  const rename = openRename(app)
  rename.label.value = 'Draft'
  for (const value of ['B', 'Point', '', 'P Q']) {
    rename.name.value = value
    emit(rename.form, 'submit')
    assert.equal(app.canvasMenu.hidden, false)
    assert.equal(rename.error.hidden, false)
    assert.equal(rename.name.attributes['aria-invalid'], 'true')
    assert.equal(rename.label.value, 'Draft')
    assertEditorSource(app.input, source)
  }
  rename.name.value = 'P'
  emit(rename.name, 'input')
  assert.equal(rename.error.hidden, true)
  emit(rename.cancel, 'click')
  assert.equal(app.canvasMenu.hidden, true)
  assert.equal(app.canvas.ownerDocument.activeElement, app.canvas)
  assert.equal(openRename(app).label.value, 'Vertex')
  emit(app.canvas.ownerDocument, 'keydown', { key: 'Escape' })
  assert.equal(app.canvasMenu.hidden, true)
  app.undo()
  assertEditorSource(app.input, source)
  app.open(1)
  assert.equal(app.field('label').value, 'A')
})

test('unnamed objects with matching empty labels only show the name field', t => {
  const app = attributeApp(t, 'Point()')
  const rename = openRename(app)
  assert.equal(rename.name.value, '')
  assert.equal(rename.labelField.hidden, true)
  rename.name.value = 'P'
  emit(rename.form, 'submit')
  assertEditorSource(app.input, 'P = Point()')
  app.open(1)
  assert.equal(app.field('label').value, 'P')
  app.undo()
  assertEditorSource(app.input, 'Point()')
})

for (const explicitLabel of [false, true]) {
  test(`matching ${explicitLabel ? 'explicit' : 'automatic'} labels follow renames without a separate field`, t => {
    const app = attributeApp(t, 'A=(0,0)')
    if (explicitLabel) { app.open(1); app.set('label', 'A', 'input') }
    const rename = openRename(app)
    assert.equal(rename.labelField.hidden, true)
    rename.name.value = 'P'
    emit(rename.form, 'submit')
    app.open(1)
    assert.equal(app.field('label').value, 'P')
    app.undo()
    app.open(1)
    assert.equal(app.field('label').value, 'A')
    assert.equal(openRename(app).labelField.hidden, true)
  })
}

test('rename controls dismiss on outside clicks, resize, and disposal without capturing text clipboard events', t => {
  const app = attributeApp(t, 'A=(0,0)')
  let rename = openRename(app)
  const clipboardEvent = new Event('paste', { cancelable: true })
  Object.defineProperty(clipboardEvent, 'clipboardData', { value: { getData: () => 'B=(2,0)' } })
  app.canvas.ownerDocument.dispatchEvent(clipboardEvent)
  assert.equal(clipboardEvent.defaultPrevented, false)
  emit(app.canvas.ownerDocument, 'pointerdown')
  assert.equal(app.canvasMenu.hidden, true)
  rename = openRename(app)
  emit(app.browser.window, 'resize')
  assert.equal(app.canvasMenu.hidden, true)
  rename = openRename(app)
  app.dispose()
  rename.name.value = 'P'
  emit(rename.form, 'submit')
  assertEditorSource(app.input, 'A=(0,0)')
  assert.equal(app.browser.frames.size, 0)
  assert.ok(app.browser.observers.every(observer => observer.disconnected))
})

test('empty canvas without a selection does not offer rename', t => {
  const app = attributeApp(t, 'A=(0,0)\nB=(2,0)\ng=Line(A,B)')
  emit(app.canvas, 'contextmenu', { clientX: 800, clientY: 500 })
  assert.equal(app.menuElements.rename.hidden, true)
})

for (const [type, expression] of [
  ['line', 'Line(A,B)'], ['segment', 'Segment(A,B)'], ['ray', 'Ray(A,B)'],
  ['circle', 'Circle(A,1)'], ['conic', 'Graph("x^2+2*y^2=1")'],
  ['polygon', 'Polygon(A,B,C)'], ['region', 'Region(A,B,C)'],
  ['angle', 'Angle(B,A,C)'], ['distance', 'Distance(A,B)'], ['slider', 'Slider(0,5)'],
]) {
  test(`${type} context-menu renames update dependencies and preserve appearance with undo`, t => {
    const source = `A=(0,0)\nB=(2,0)\nC=(0,2)\ng=${expression}\nalias=g`
    const app = attributeApp(t, source)
    app.open(4)
    app.set('custom-color', '#12abcd')
    app.set('label-visible', true)
    app.set('label', 'Custom', 'input')
    const rename = openRename(app, 800, 500)
    assert.equal(rename.name.value, 'g')
    assert.equal(rename.labelField.hidden, false)
    assert.equal(rename.label.value, 'Custom')
    rename.name.value = 'h'
    emit(rename.form, 'submit')
    assertEditorSource(app.input, `A=(0,0)\nB=(2,0)\nC=(0,2)\nh=${expression}\nalias=h`)
    assert.equal(app.errors.textContent, '')
    app.open(4)
    assert.equal(app.field('label').value, 'Custom')
    assert.equal(app.button(4).style['--object-color'], '#12abcd')
    app.undo()
    assertEditorSource(app.input, source)
    app.undo(true)
    app.open(4)
    assert.equal(openRename(app, 800, 500).name.value, 'h')
  })
}

test('right-clicking a curve targets it within a selection and automatically updates its matching label', t => {
  const app = attributeApp(t, 'A=(0,0)\nB=(2,0)\ng=Line(A,B)\nh=g')
  for (const [index, row] of [1, 3].entries()) {
    emit(app.elements['.editor-line-numbers'].children[row - 1], 'click', { metaKey: index > 0 })
  }
  app.canvas.getContext().isPointInStroke = () => true
  const rename = openRename(app, 800, 320)
  assert.equal(rename.name.value, 'h')
  assert.equal(rename.labelField.hidden, true)
  rename.name.value = 'k'
  emit(rename.form, 'submit')
  assertEditorSource(app.input, 'A=(0,0)\nB=(2,0)\ng=Line(A,B)\nk=g')
  app.open(4)
  assert.equal(app.field('label').value, 'k')
})
