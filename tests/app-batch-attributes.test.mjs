/* Tests gutter selection, textbox deselection, and applicable batch appearance edits. */
import assert from 'node:assert/strict'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { test } from 'node:test'
import { emit, attributeApp } from './helpers/app-fixture.mjs'

const selected = app => app.elements['.editor-highlight-lines'].children.flatMap((row, index) =>
  row.classList.contains('is-selected') ? [index + 1] : [])
function gutter(app, row, modifiers = {}) {
  emit(app.elements['.editor-line-numbers'].children[row - 1], 'click', modifiers)
}
function select(app, rows) {
  rows.forEach((row, index) => gutter(app, row, { metaKey: index > 0 }))
}
function pressThroughPanel(app, target) {
  const event = new Event('pointerdown', { cancelable: true })
  Object.defineProperty(event, 'target', { value: target })
  app.panel.dispatchEvent(event)
}

test('line numbers and circle backgrounds select objects with modifiers and preserve source text', t => {
  const source = 'P=(0,0)\nQ=(2,0)\ng=Graph("y=0")\nn=7\ns=Slider(0,10)'
  const app = attributeApp(t, source)
  const numbers = app.elements['.editor-line-numbers'].children
  app.input.selectionStart = app.input.selectionEnd = 2
  gutter(app, 1)
  assert.deepEqual(selected(app), [1])
  assert.equal(numbers[0].attributes['aria-pressed'], 'true')
  assert.equal(numbers[0].attributes['aria-label'], 'Select object on line 1')
  gutter(app, 2, { shiftKey: true })
  gutter(app, 3, { metaKey: true })
  assert.deepEqual(selected(app), [1, 2, 3])
  gutter(app, 1, { ctrlKey: true })
  assert.deepEqual(selected(app), [2, 3])
  const background = app.elements['.editor-visibility-lines'].children[4]
  emit(background, 'click', { metaKey: true })
  assert.deepEqual(selected(app), [2, 3, 5])
  assertEditorSource(app.input, source)
  assert.equal(app.input.selectionStart, 2)
  assert.equal(app.input.ownerDocument.activeElement, app.canvas)
  emit(app.input.ownerDocument, 'keydown', { key: 'Delete' })
  assertEditorSource(app.input, 'P=(0,0)\nn=7')
  app.undo()
  assertEditorSource(app.input, source)
})

for (const rows of [[1], [1, 2]]) {
  test(`clicking the textbox clears a ${rows.length}-object selection but circle/popup clicks preserve it`, t => {
    const app = attributeApp(t, 'P=(0,0)\nQ=(2,0)')
    select(app, rows)
    pressThroughPanel(app, app.button(1))
    assert.deepEqual(selected(app), rows)
    app.open(1)
    assert.equal(app.popup.hidden, false)
    assert.deepEqual(selected(app), rows)
    pressThroughPanel(app, app.field('size'))
    app.set('size', '18')
    assert.deepEqual(selected(app), rows)
    assert.equal(app.popup.hidden, false)
    pressThroughPanel(app, app.input)
    assert.deepEqual(selected(app), [])
    assert.equal(app.popup.hidden, true)
  })
}

test('circle clicks apply group visibility without triggering gutter selection', t => {
  const app = attributeApp(t, 'P=(0,0)\nQ=(2,0)\nR=(3,0)')
  select(app, [1, 2])
  pressThroughPanel(app, app.button(2))
  emit(app.button(2), 'click')
  assert.deepEqual(selected(app), [1, 2])
  assert.equal(app.button(1).attributes['aria-pressed'], 'false')
  assert.equal(app.button(2).attributes['aria-pressed'], 'false')
  assert.equal(app.button(3).attributes['aria-pressed'], 'true')
  emit(app.button(1), 'click')
  assert.equal(app.button(1).attributes['aria-pressed'], 'true')
  assert.equal(app.button(2).attributes['aria-pressed'], 'true')
})

test('a multi-selection permits pointer-centered zoom and then drags in the zoomed world scale', t => {
  const source = 'P=(0,0)\nQ=(2,0)'
  const app = attributeApp(t, source)
  select(app, [1, 2])
  emit(app.canvas, 'wheel', { clientX: 500, clientY: 320, deltaY: -Math.log(2) / 0.001, deltaMode: 0 })
  assert.deepEqual(app.dots(), [[400, 300], [640, 300]])
  app.drag(500, 560, 260)
  assertEditorSource(app.input, 'P=(0.5,0.5)\nQ=(2.5,0.5)')
  assert.deepEqual(app.dots(), [[460, 240], [700, 240]])
  assert.deepEqual(selected(app), [1, 2])
})

test('batch color changes are one undo step and preserve independent sizes and labels', t => {
  const app = attributeApp(t, 'P=(0,0)\nQ=(2,0)')
  app.open(1)
  app.set('size', '12')
  app.set('label', 'First', 'input')
  app.color(3)
  app.open(2)
  app.set('size', '24')
  app.set('label', 'Second', 'input')
  app.color(5)
  select(app, [1, 2])
  app.open(2)
  assert.equal(app.field('title').textContent, '2 objects')
  assert.equal(app.field('size').value, '24')
  assert.equal(app.field('label').hidden, true)
  assert.equal(app.field('label').disabled, true)
  assert.equal(app.field('groups').children.length, 0)
  app.color(1)
  assert.deepEqual(selected(app), [1, 2])
  assert.equal(app.button(1).style['--object-color'], '#3565b0')
  assert.equal(app.button(2).style['--object-color'], '#3565b0')
  app.undo()
  assert.equal(app.button(1).style['--object-color'], '#c74440')
  assert.equal(app.button(2).style['--object-color'], '#38834a')
  app.undo(true)
  assert.equal(app.button(1).style['--object-color'], '#3565b0')
  assert.equal(app.button(2).style['--object-color'], '#3565b0')
  gutter(app, 1)
  app.open(1)
  assert.equal(app.field('size').value, '12')
  assert.equal(app.field('label').value, 'First')
  gutter(app, 2)
  app.open(2)
  assert.equal(app.field('size').value, '24')
  assert.equal(app.field('label').value, 'Second')
})

const stroke = { thickness: '7', 'line-style': 'dashed' }
const fill = { opacity: '65', 'fill-style': 'striped' }
for (const [type, definitions, edits] of [
  ['Point', 'p=(0,0)\nq=(2,0)', { size: '18', 'point-style': 'ring' }],
  ['Line', 'p=Line(A,B)\nq=Line(B,C)', stroke],
  ['Segment', 'p=Segment(A,B)\nq=Segment(B,C)', stroke],
  ['Ray', 'p=Ray(A,B)\nq=Ray(B,C)', stroke],
  ['Circle', 'p=Circle(A,1)\nq=Circle(B,2)', { ...stroke, ...fill }],
  ['Ellipse', 'p=Ellipse(A,B,C)\nq=Ellipse(A,B,(0,4))', { ...stroke, ...fill }],
  ['Parabola', 'p=Parabola(C,Line(A,B))\nq=Parabola((0,3),Line(A,B))', { ...stroke, ...fill }],
  ['Hyperbola', 'p=Hyperbola(A,B,(-2,1))\nq=Hyperbola(A,B,(2,1))', { ...stroke, ...fill }],
  ['Conic', 'p=Graph("x*y=0")\nq=Graph("x*y-x-y+1=0")', { ...stroke, ...fill }],
  ['Angle', 'p=Angle(A,B,C)\nq=Angle(B,A,C)', { ...stroke, ...fill, 'angle-display': 'directional' }],
  ['Region', 'p=Region(A,B,C)\nq=Region(A,C,B)', fill],
  ['Polygon', 'a,b,c,p=Polygon(A,B,C)\nd,e,f,q=Polygon(A,C,B)', { ...stroke, ...fill }],
  ['Slider', 'p=Slider(0,10)\nq=Slider(-1,1)', { size: '18', thickness: '7' }],
  ['Distance', 'p=Distance(A,B)\nq=Distance(B,C)', {}],
]) {
  test(`same-type ${type} selections can edit appearance while preserving individual label text`, t => {
    const source = `A=(-2,0)\nB=(2,0)\nC=(0,3)\n${definitions}`
    const app = attributeApp(t, source)
    for (const [row, label] of [[4, 'First'], [5, 'Second']]) {
      app.open(row)
      app.set('label-visible', true)
      app.set('label', label, 'input')
    }
    select(app, [4, 5])
    app.open(5)
    assert.equal(app.field('groups').children.length, 0)
    app.set('visible', false)
    assert.equal(app.field('controls').disabled, true)
    app.set('visible', true)
    app.set('label-visible', true)
    assert.equal(app.field('label').hidden, true)
    assert.equal(app.field('label').disabled, true)
    assert.equal(app.field('label-toggle-text').hidden, false)
    app.set('label', 'Shared', 'input')
    app.color(3)
    if ('opacity' in edits) emit(app.field('color-boundary'), 'click')
    for (const [property, value] of Object.entries(edits)) {
      assert.equal(app.field(property).disabled, false, property)
      app.set(property, value)
    }
    assert.deepEqual(selected(app), [4, 5])
    for (const [row, label] of [[4, 'First'], [5, 'Second']]) {
      gutter(app, row)
      app.open(row)
      assert.ok(app.field('title').textContent.startsWith(`${type} `), app.field('title').textContent)
      assert.equal(app.field('label').value, label)
      assert.equal(app.button(row).style['--object-color'], '#c74440')
      for (const [property, value] of Object.entries(edits)) assert.equal(app.field(property).value, value, property)
    }
    for (const [row, name] of [[4, 'p'], [5, 'q']]) {
      gutter(app, row)
      app.open(row)
      assert.equal(app.field('label').disabled, false)
      app.set('label', '', 'input')
      emit(app.field('label'), 'blur')
      assert.equal(app.field('label').value, ['Angle', 'Distance', 'Slider'].includes(type) ? '' : name)
      if (type === 'Slider') assert.equal(app.field('label').placeholder, name)
    }
    assertEditorSource(app.input, source)
  })
}

test('blocked batch label text input does not add an undo step', t => {
  const app = attributeApp(t, 'P=(0,0)\nQ=(2,0)')
  app.open(1)
  app.set('label', 'First', 'input')
  app.open(2)
  app.set('label', 'Second', 'input')
  select(app, [1, 2])
  app.open(1)
  app.set('label', 'Shared', 'input')
  app.undo()
  for (const [row, label] of [[1, 'First'], [2, 'Q']]) {
    gutter(app, row)
    app.open(row)
    assert.equal(app.field('label').value, label)
  }
  app.undo(true)
  for (const [row, label] of [[1, 'First'], [2, 'Second']]) {
    gutter(app, row)
    app.open(row)
    assert.equal(app.field('label').value, label)
  }
})

test('mixed selections put shared controls first and scope repeated dimensions to each object type', t => {
  const source = 'P=(0,0)\nQ=(2,0)\ng=Graph("y=0")\nr=Region(P,Q,(0,2))\ns=Slider(0,10)\na,b,c,tri=Polygon(P,Q,(0,2))'
  const app = attributeApp(t, source)
  select(app, [1, 3, 4, 5, 6])
  app.open(1)
  for (const property of ['size-row', 'thickness-row', 'opacity-row']) assert.equal(app.field(property).hidden, true)
  assert.equal(app.field('controls').children.at(-1), app.field('groups'))
  assert.deepEqual(app.field('groups').children.map(section => section.firstElementChild.textContent),
    ['Point', 'Line', 'Region', 'Slider', 'Polygon'])
  app.set('size', '20', 'change', 'Point')
  app.set('thickness', '6', 'change', 'Line')
  emit(app.field('color-boundary', 'Region'), 'click')
  app.set('opacity', '60', 'change', 'Region')
  app.set('size', '26', 'change', 'Slider')
  app.set('thickness', '8', 'change', 'Slider')
  app.set('thickness', '10', 'change', 'Polygon')
  emit(app.field('color-boundary', 'Polygon'), 'click')
  app.set('opacity', '40', 'change', 'Polygon')
  app.color(2)
  app.set('label-visible', true)
  assert.equal(app.field('label-toggle-text').hidden, false)
  assert.equal(app.field('label').hidden, true)
  app.set('label', 'Shared', 'input')
  assert.deepEqual(selected(app), [1, 3, 4, 5, 6])
  assertEditorSource(app.input, source)
  for (const [row, dimensions] of [[1, { size: '20' }], [3, { thickness: '6' }],
    [4, { opacity: '60' }], [5, { size: '26', thickness: '8' }], [6, { thickness: '10', opacity: '40' }]]) {
    gutter(app, row)
    app.open(row)
    for (const property of ['size', 'thickness', 'opacity']) {
      assert.equal(app.field(`${property}-row`).hidden, !(property in dimensions))
      if (property in dimensions) assert.equal(app.field(property).value, dimensions[property])
    }
    assert.equal(app.field('label').value, { 1: 'P', 3: 'g', 4: 'r', 5: '', 6: 'tri' }[row])
    assert.equal(app.field('label').hidden, false)
    assert.equal(app.field('label-visible').checked, true)
    assert.equal(app.button(row).style['--object-color'], '#8055ad')
  }
})

test('inapplicable group edits do not overwrite dimensions cached for another object family', t => {
  const app = attributeApp(t, 'P=(0,0)\ng=(2,0)')
  app.open(2)
  app.set('size', '30')
  app.edit('P=(0,0)\ng=Graph("y=0")')
  select(app, [1, 2])
  app.open(1)
  app.set('size', '22', 'change', 'Point')
  app.set('label-visible', false)
  app.edit('P=(0,0)\ng=(2,0)')
  app.open(2)
  assert.equal(app.field('size').value, '30')
  assert.equal(app.field('label-visible').checked, false)
  app.open(1)
  assert.equal(app.field('size').value, '22')
})

test('dimensions shared by every selected type appear once and apply to the whole selection', t => {
  const app = attributeApp(t, 'P=(0,0)\ns=Slider(0,10)')
  select(app, [1, 2])
  app.open(1)
  assert.equal(app.field('size-row').hidden, false)
  assert.equal(app.field('thickness-row').hidden, true)
  assert.deepEqual(app.field('groups').children.map(section => section.firstElementChild.textContent), ['Point', 'Slider'])
  assert.equal(app.field('size-row', 'Slider').hidden, true)
  assert.equal(app.field('thickness-row', 'Slider').hidden, false)
  app.set('size', '20')
  app.set('thickness', '7', 'change', 'Slider')
  for (const row of [1, 2]) {
    gutter(app, row)
    app.open(row)
    assert.equal(app.field('size').value, '20')
    if (row === 2) assert.equal(app.field('thickness').value, '7')
  }
})

test('a type control edits all selected objects of that type in one undo step', t => {
  const app = attributeApp(t, 'P=(0,0)\ng=Graph("y=0")\nh=Graph("x=0")\nc=Circle(P,1)')
  app.open(2)
  app.set('thickness', '3')
  app.open(3)
  app.set('thickness', '5')
  select(app, [1, 2, 3, 4])
  app.open(1)
  assert.equal(app.field('thickness', 'Line').value, '3')
  assert.equal(app.field('thickness', 'Circle').value, '2')
  app.set('thickness', '9', 'change', 'Line')
  assert.equal(app.field('thickness', 'Circle').value, '2')
  app.undo()
  for (const [row, thickness] of [[2, '3'], [3, '5'], [4, '2']]) {
    gutter(app, row)
    app.open(row)
    assert.equal(app.field('thickness').value, thickness)
  }
  app.undo(true)
  for (const [row, thickness] of [[2, '9'], [3, '9'], [4, '2']]) {
    gutter(app, row)
    app.open(row)
    assert.equal(app.field('thickness').value, thickness)
  }
})

test('type controls follow group visibility and release listeners on dismissal and disposal', t => {
  const app = attributeApp(t, 'P=(0,0)\ns=Slider(0,10)')
  select(app, [1, 2])
  app.open(1)
  app.set('visible', false)
  assert.equal(app.field('thickness', 'Slider').disabled, true)
  app.set('visible', true)
  assert.equal(app.field('thickness', 'Slider').disabled, false)
  const detached = app.field('thickness', 'Slider')
  app.open(2)
  detached.value = '12'
  emit(detached, 'change')
  assert.equal(app.field('thickness', 'Slider').value, '2')
  app.set('thickness', '6', 'change', 'Slider')
  gutter(app, 2)
  app.open(2)
  assert.equal(app.field('thickness').value, '6')
  select(app, [1, 2])
  app.open(1)
  const disposed = app.field('thickness', 'Slider')
  app.dispose()
  disposed.value = '15'
  emit(disposed, 'change')
  assert.equal(app.field('groups').children.length, 0)
  assert.equal(app.browser.frames.size, 0)
})

test('opening the panel for an unselected object changes the target selection', t => {
  const app = attributeApp(t, 'P=(0,0)\nQ=(2,0)\nR=(4,0)')
  select(app, [1, 2])
  app.open(3)
  assert.deepEqual(selected(app), [3])
  app.set('size', '18')
  assert.equal(app.field('size').value, '18')
  gutter(app, 1)
  app.open(1)
  assert.equal(app.field('size').value, '8')
})

test('detached gutter listeners stop selecting after a source render or disposal', t => {
  const app = attributeApp(t, 'P=(0,0)')
  const oldNumber = app.elements['.editor-line-numbers'].children[0]
  app.edit('Q=(2,0)')
  emit(oldNumber, 'click')
  assert.deepEqual(selected(app), [])
  const number = app.elements['.editor-line-numbers'].children[0]
  app.dispose()
  emit(number, 'click')
  assert.deepEqual(selected(app), [])
  assert.equal(app.browser.frames.size, 0)
})
