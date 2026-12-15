/* Tests slider integration, appearance controls, labels, and appearance history. */
import assert from 'node:assert/strict'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { test } from 'node:test'
import { emit, pointApp, attributeApp, enableMeasurementLabels } from './helpers/app-fixture.mjs'

test('angle captions show whole degrees while editor annotations keep fractional precision', t => {
  enableMeasurementLabels(t)
  const source = 'a=Angle((1,0),(0,0),(2,1))\nn=a+1'
  const app = attributeApp(t, source)
  app.calls.length = 0
  app.browser.flush()
  assert.deepEqual(app.calls.filter(([name, text]) => name === 'fillText' && text.endsWith('°')).map(([, text]) => text), ['27°'])
  assert.equal(app.elements['.editor-result-lines'].children[0].children[0].textContent, '26.57°')
  assert.equal(app.elements['.editor-result-lines'].children[1].children[0].textContent, '≈ 27.57')
  assertEditorSource(app.input, source)
})

test('angle display changes the canvas without changing its numeric annotation or rotation, with undo and refresh', t => {
  enableMeasurementLabels(t)
  let saved
  const storage = { getItem: () => saved ?? null, setItem: (_key, value) => { saved = value } }
  const source = 'A=(1,0)\nB=(0,0)\nC=(0,-1)\na=Angle(A,B,C)\nd=DirectedAngle(A,B,C)\nn=a+1\nR=Rotate(A,a,B)'
  const app = attributeApp(t, source, storage)
  const labels = target => {
    target.calls.length = 0
    target.browser.flush()
    return target.calls.filter(([name, text]) => name === 'fillText' && text.endsWith('°')).map(([, text]) => text)
  }
  const annotation = target => target.elements['.editor-result-lines'].children[3].children[0].textContent
  assert.equal(annotation(app), '90°')
  assert.deepEqual(labels(app), ['90°', '90°'])
  app.open(4)
  assert.equal(app.field('angle-row').hidden, false)
  assert.equal(app.field('angle-display').value, 'smaller')
  app.set('angle-display', 'directional')
  assert.deepEqual(labels(app), ['270°', '90°'])
  assert.equal(annotation(app), '90°')
  assertEditorSource(app.input, source)
  const dots = app.dots()
  app.undo()
  app.open(4)
  assert.equal(app.field('angle-display').value, 'smaller')
  assert.deepEqual(labels(app), ['90°', '90°'])
  app.undo(true)
  app.open(4)
  assert.equal(app.field('angle-display').value, 'directional')
  app.set('angle-display', 'invalid')
  assert.equal(app.field('angle-display').value, 'directional')
  app.open(1)
  assert.equal(app.field('angle-row').hidden, true)
  emit(app.browser.window, 'pagehide')
  app.dispose()
  const restored = attributeApp(t, '', storage)
  restored.open(4)
  assert.equal(restored.field('angle-display').value, 'directional')
  assert.deepEqual(labels(restored), ['270°', '90°'])
  assert.deepEqual(restored.dots(), dots)
  assert.equal(annotation(restored), '90°')
  restored.undo()
  restored.open(4)
  assert.equal(restored.field('angle-display').value, 'smaller')
  restored.dispose()
})

test('a mixed selection applies angle display to its angles together in one undo step', t => {
  enableMeasurementLabels(t)
  const app = attributeApp(t, 'a=Angle((1,0),(0,0),(0,-1))\nb=Angle((1,0),(0,0),(1,-1))\nP=(0,0)')
  emit(app.elements['.editor-line-numbers'].children[0], 'click')
  emit(app.elements['.editor-line-numbers'].children[2], 'click', { shiftKey: true })
  app.open(3)
  assert.equal(app.field('title').textContent, '3 objects')
  assert.equal(app.field('angle-row').hidden, true)
  assert.equal(app.field('angle-row', 'Angle').hidden, false)
  app.set('angle-display', 'directional', 'change', 'Angle')
  app.calls.length = 0
  app.browser.flush()
  assert.deepEqual(app.calls.filter(([name, text]) => name === 'fillText' && text.endsWith('°')).map(([, text]) => text),
    ['270°', '315°'])
  app.undo()
  app.calls.length = 0
  app.browser.flush()
  assert.deepEqual(app.calls.filter(([name, text]) => name === 'fillText' && text.endsWith('°')).map(([, text]) => text),
    ['90°', '45°'])
})

test('visible degree labels update through point dragging, undo, and appearance changes', t => {
  enableMeasurementLabels(t)
  const source = 'A=(2,0)\nB=(0,0)\nC=(0,2)\na=Angle(A,B,C)\nAngle(Line(A,B),Segment(B,C))'
  const app = attributeApp(t, source)
  const labels = () => {
    app.calls.length = 0
    app.browser.flush()
    return app.calls.filter(([name, text]) => name === 'fillText' &&
      (text.endsWith('°') || text.endsWith(' = '))).map(([, text]) => text)
  }
  assert.deepEqual(labels(), ['90°', '90°'])
  app.pointer('pointerdown', 500, 200)
  app.pointer('pointermove', 620, 200)
  app.pointer('pointerup', 620, 200)
  assert.deepEqual(labels(), ['45°', '45°'])
  app.undo()
  assertEditorSource(app.input, source)
  assert.deepEqual(labels(), ['90°', '90°'])
  app.open(4)
  assert.equal(app.field('title').textContent, 'Angle a')
  assert.equal(app.field('label-visible').checked, true)
  assert.equal(app.field('thickness-row').hidden, false)
  assert.equal(app.field('size-row').hidden, true)
  assert.equal(app.field('opacity-row').hidden, false)
  app.set('label', 'α', 'input')
  app.set('thickness', '5')
  assert.deepEqual(labels(), ['α = ', '90°', '90°'])
  assert.ok(app.calls.some(([name, color, width]) => name === 'stroke' && color === '#333333' && width === 5))
  emit(app.field('color-boundary'), 'click')
  app.set('opacity', '45')
  assert.equal(app.field('opacity').value, '45')
  app.undo()
  app.open(4)
  assert.equal(app.field('opacity').value, '20')
  app.set('label-visible', false)
  assert.deepEqual(labels(), ['90°'])
  app.set('visible', false)
  assert.equal(app.button(4).attributes['aria-pressed'], 'false')
  assert.deepEqual(labels(), ['90°'])
})

test('slider gestures update geometry, suppress zoom, group undo, and roll back before text edits', t => {
  const source = 'a=Slider(0,2,0.1)\nb=2*a\nP=(a,0)'
  const app = attributeApp(t, source)
  app.open(1)
  app.set('label-visible', true)
  const widget = app.sliderLayer.children[0]
  const thumb = widget.children[1]
  const pointer = (type, x) => {
    const event = Object.assign(new Event(type, { cancelable: true }), {
      button: 0, pointerId: 1, clientX: x, clientY: 77,
    })
    Object.defineProperty(event, 'target', { value: thumb })
    widget.dispatchEvent(event)
  }
  pointer('pointerdown', 128)
  pointer('pointermove', 218)
  assert.equal(thumb.attributes['aria-valuenow'], '1')
  app.calls.length = 0
  app.browser.flush()
  assert.ok(app.calls.some(([name, text, x, y]) => name === 'strokeText' && text === 'a=1' && x === 126 && y === 49))
  emit(app.canvas, 'wheel', { clientX: 500, clientY: 320, deltaY: -500, deltaMode: 0 })
  pointer('pointermove', 308)
  pointer('pointerup', 308)
  assertEditorSource(app.input, source)
  assert.equal(app.elements['.editor-result-lines'].children[1].children[0].textContent, '≈ 4')
  assert.deepEqual(app.dots(), [[520, 300]])
  assert.ok(app.calls.some(([name, text, x, y]) => name === 'strokeText' && text === 'a=2' && x === 216 && y === 49))
  app.undo()
  assert.equal(thumb.attributes['aria-valuenow'], '0')
  assert.deepEqual(app.dots(), [[400, 300]])
  assert.ok(app.calls.some(([name, text, x, y]) => name === 'strokeText' && text === 'a=0' && x === 36 && y === 49))
  app.undo(true)
  assert.equal(thumb.attributes['aria-valuenow'], '2')
  pointer('pointerdown', 308)
  pointer('pointermove', 218)
  assert.equal(thumb.attributes['aria-valuenow'], '1')
  app.edit(`${source}\nt=3`)
  assert.equal(thumb.attributes['aria-valuenow'], '2')
  assert.equal(widget.captured.size, 0)
  assertEditorSource(app.input, `${source}\nt=3`)
  app.undo()
  assertEditorSource(app.input, source)
  assert.equal(thumb.attributes['aria-valuenow'], '2')
})

test('slider labels redraw with control moves, rollback, keyboard changes, resize, and removal', t => {
  const app = attributeApp(t, 'a=Slider(0,2,0.1)\nSlider(0,1)')
  for (const row of [1, 2]) { app.open(row); app.set('label-visible', true) }
  const widget = app.sliderLayer.children[0]
  const thumb = widget.children[1]
  const labels = () => {
    app.calls.length = 0
    app.browser.flush()
    return app.calls.filter(([name]) => name === 'strokeText').map(([, ...label]) => label)
  }
  assert.deepEqual(labels(), [['a=0', 36, 49], ['0', 36, 121]])
  emit(widget, 'pointerdown', { button: 0, pointerId: 1, clientX: 140, clientY: 45 })
  emit(widget, 'pointermove', { pointerId: 1, clientX: 240, clientY: 95 })
  assert.deepEqual(labels(), [['a=0', 136, 99], ['0', 36, 121]])
  emit(widget, 'pointercancel', { pointerId: 1 })
  assert.deepEqual(labels(), [['a=0', 36, 49], ['0', 36, 121]])
  emit(thumb, 'keydown', { key: 'End' })
  assert.deepEqual(labels(), [['a=2', 216, 49], ['0', 36, 121]])
  emit(app.canvas, 'wheel', { clientX: 500, clientY: 320, deltaY: -100, deltaMode: 0 })
  assert.deepEqual(labels(), [['a=2', 216, 49], ['0', 36, 121]])
  app.drag(700, 760)
  assert.deepEqual(labels(), [['a=2', 216, 49], ['0', 36, 121]])
  app.canvas.rect.width = 100
  app.browser.observers.forEach(observer => observer.callback())
  // The clamped selector is outside this narrow canvas, so its label is clipped.
  assert.deepEqual(labels(), [['0', 20, 121]])
  app.canvas.rect.width = 800
  app.browser.observers.forEach(observer => observer.callback())
  assert.deepEqual(labels(), [['a=2', 200, 49], ['0', 20, 121]])
  app.edit('')
  assert.deepEqual(labels(), [])
})

test('long presses open attributes without toggling, while short clicks and keyboard activation still toggle', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const app = pointApp(t, 'P=(0,0)\na=Slider(0,1)')
  const button = row => app.elements['.editor-visibility-lines'].children[row - 1].children[0]
  const target = button(1)
  assert.ok(button(2), 'sliders also have visibility controls')
  emit(target, 'pointerdown', { button: 0, pointerId: 1, clientX: 12, clientY: 12 })
  t.mock.timers.tick(499)
  assert.equal(app.popup.hidden, true)
  t.mock.timers.tick(1)
  assert.equal(app.popup.hidden, false)
  assert.equal(app.popupElements['.attributes-title'].textContent, 'Point P')
  emit(target, 'pointerup', { pointerId: 1 })
  emit(target, 'click', { detail: 1 })
  assert.equal(target.attributes['aria-pressed'], 'true')
  assert.equal(target.captured.size, 0)
  emit(app.panel.ownerDocument, 'keydown', { key: 'Escape' })
  assert.equal(app.popup.hidden, true)
  emit(target, 'click', { detail: 0 })
  assert.equal(target.attributes['aria-pressed'], 'false')
  emit(target, 'click')
  assert.equal(target.attributes['aria-pressed'], 'true')

  for (const finish of ['pointercancel', 'lostpointercapture']) {
    emit(target, 'pointerdown', { button: 0, pointerId: 2, clientX: 12, clientY: 12 })
    emit(target, finish, { pointerId: 2 })
    t.mock.timers.tick(600)
    assert.equal(app.popup.hidden, true)
  }
  emit(target, 'pointerdown', { button: 0, pointerId: 3, clientX: 12, clientY: 12 })
  emit(target, 'pointermove', { pointerId: 3, clientX: 30, clientY: 12 })
  t.mock.timers.tick(600)
  assert.equal(app.popup.hidden, true)
  emit(target, 'pointerup', { pointerId: 3 })
  emit(target, 'click')
  assert.equal(target.attributes['aria-pressed'], 'true')

  emit(target, 'pointerdown', { button: 0, pointerId: 4, clientX: 12, clientY: 12 })
  app.edit('P=(1,0)\na=Slider(0,1)')
  t.mock.timers.tick(600)
  assert.equal(app.popup.hidden, true, 'replacing annotations clears pending timers')
  assert.equal(target.captured.size, 0)
})

test('appearance popup clamps to the page, disables hidden controls, and edits independent alias labels', t => {
  const app = pointApp(t, 'P=(0,0)\nQ=P\n(2,0)\ns=Segment((0,1),(1,1))\na=Slider(0,1)')
  const controls = app.popupElements
  const open = row => {
    const button = app.elements['.editor-visibility-lines'].children[row - 1].children[0]
    button.rect = { left: 990, right: 1014, top: 740 }
    emit(button, 'keydown', { key: 'F10', shiftKey: true })
  }
  const set = (selector, value, type = 'change') => {
    const input = controls[selector]
    if (typeof value === 'boolean') input.checked = value
    else input.value = value
    emit(input, type)
  }
  const labels = () => {
    app.calls.length = 0
    app.browser.flush()
    return app.calls.filter(([name, , , , maxWidth]) => name === 'strokeText' && maxWidth === undefined).map(([, label]) => label)
  }
  for (const row of [4, 5]) { open(row); set('.attributes-label-visible', true) }
  open(2)
  assert.equal(app.popup.style.left, '702px')
  assert.equal(app.popup.style.top, '580px')
  assert.equal(controls['.attributes-visible'].checked, true)
  assert.equal(controls['.attributes-thickness-row'].hidden, true)
  assert.equal(controls['.attributes-size-row'].hidden, false)
  set('.attributes-label', 'Alias', 'input')
  set('.attributes-size', '24')
  emit(controls['.attributes-colors'].children[3], 'click')
  assert.deepEqual(labels(), ['P', 'Alias', 's', 'a=0'])
  assert.ok(app.calls.some(([name, , , radius]) => name === 'arc' && radius === 12))
  set('.attributes-label-visible', false)
  assert.equal(controls['.attributes-label'].disabled, true)
  assert.deepEqual(labels(), ['P', 's', 'a=0'])
  set('.attributes-label-visible', true)
  set('.attributes-visible', false)
  assert.equal(controls['.attributes-controls'].disabled, true)
  for (const name of ['.attributes-thickness', '.attributes-size', '.attributes-label-visible', '.attributes-label']) {
    assert.equal(controls[name].disabled, true)
  }
  assert.ok(controls['.attributes-colors'].children.every(button => button.disabled))
  assert.equal(controls['.attributes-visible'].disabled, undefined)
  assert.deepEqual(labels(), ['P', 's', 'a=0'])
  set('.attributes-visible', true)
  assert.deepEqual(labels(), ['P', 'Alias', 's', 'a=0'])
  assert.equal(controls['.attributes-label'].disabled, false)

  open(3)
  assert.equal(controls['.attributes-title'].textContent, 'Point')
  assert.equal(controls['.attributes-label'].value, '')
  set('.attributes-label', 'Standalone', 'input')
  assert.deepEqual(labels(), ['P', 'Alias', 'Standalone', 's', 'a=0'])
  open(4)
  assert.equal(controls['.attributes-title'].textContent, 'Segment s')
  assert.equal(controls['.attributes-thickness-row'].hidden, false)
  assert.equal(controls['.attributes-size-row'].hidden, true)
  set('.attributes-thickness', '-1')
  assert.equal(controls['.attributes-thickness'].value, '2')
  set('.attributes-thickness', 'Infinity')
  assert.equal(controls['.attributes-thickness'].value, '2')
  open(5)
  assert.equal(controls['.attributes-title'].textContent, 'Slider a')
  assert.equal(controls['.attributes-thickness-row'].hidden, false)
  assert.equal(controls['.attributes-size-row'].hidden, false)
  set('.attributes-thickness', '6')
  set('.attributes-size', '30')
  set('.attributes-label', 'Speed', 'input')
  emit(controls['.attributes-colors'].children[1], 'click')
  const widget = app.sliderLayer.children[0]
  assert.equal(widget.style['--slider-thickness'], '6px')
  assert.equal(widget.style['--slider-color'], '#3565b0')
  assert.equal(widget.children[1].style.width, '30px')
  assert.ok(labels().includes('Speed=0'))
  set('.attributes-visible', false)
  assert.equal(widget.hidden, true)
  assert.ok(!labels().includes('Speed=0'))
  set('.attributes-visible', true)
  assert.equal(widget.hidden, false)
  assert.ok(labels().includes('Speed=0'))
  emit(app.panel.ownerDocument, 'pointerdown')
  assert.equal(app.popup.hidden, true)
})

test('attributes survive errors, partial edits, and deletion', t => {
  const app = pointApp(t, 'r=1\nc=Circle((0,0),r)\nP=(0,0)')
  const open = row => emit(app.elements['.editor-visibility-lines'].children[row - 1].children[0], 'contextmenu')
  const field = name => app.popupElements[`.attributes-${name}`]
  const set = (name, value, type = 'change') => { field(name).value = value; emit(field(name), type) }
  open(2)
  field('label-visible').checked = true
  emit(field('label-visible'), 'change')
  set('label', 'Round', 'input')
  set('thickness', '7')
  emit(field('colors').children[4], 'click')
  app.edit('r=-1\nc=Circle((0,0),r)\nP=(0,0)')
  assert.equal(app.popup.hidden, true)
  app.edit('r=2\nc=Circle((0,0),r)\nP=(0,0)')
  open(2)
  assert.equal(field('title').textContent, 'Circle c')
  assert.equal(field('label').value, 'Round')
  assert.equal(field('thickness').value, '7')
  assert.equal(field('colors').children[4].attributes['aria-pressed'], 'true')
  app.edit('r=2\nc=Circle((0,0),3)\nP=(0,0)')
  open(2)
  assert.equal(field('label').value, 'Round')
  assert.equal(field('thickness').value, '7')
  app.undo()
  open(2)
  assert.equal(field('label').value, 'Round')
  assert.equal(field('thickness').value, '7')
  // Canvas deletion shifts surviving attributes, matching the visibility rule.
  app.pointer('pointerdown', 500)
  app.pointer('pointerup', 500)
  emit(app.panel.ownerDocument, 'keydown', { key: 'Delete' })
  assertEditorSource(app.input, 'r=2\nc=Circle((0,0),r)')
  open(2)
  assert.equal(field('label').value, 'Round')
  app.edit('')
  app.edit('r=2\nc=Circle((0,0),r)')
  open(2)
  assert.equal(field('label').value, 'Round')
  assert.equal(field('thickness').value, '7')
  app.undo()
  app.undo()
  open(2)
  assert.equal(field('label').value, 'Round')
  assert.equal(field('thickness').value, '7')
})

test('point picking uses the configured diameter beyond the original hit radius', t => {
  const app = pointApp(t, 'P=(0,0)')
  const button = app.elements['.editor-visibility-lines'].children[0].children[0]
  emit(button, 'contextmenu')
  const size = app.popupElements['.attributes-size']
  size.value = '40'
  emit(size, 'change')
  emit(app.panel.ownerDocument, 'keydown', { key: 'Escape' })
  app.drag(518, 578)
  assertEditorSource(app.input, 'P=(1,0)')
})

test('reusing a deleted point name starts a curve with default attributes', t => {
  const app = attributeApp(t, 'C = (0,0)')
  app.open(1)
  app.color(3)
  app.set('size', '28')
  app.set('label', 'Original', 'input')
  app.set('label-visible', false)
  app.set('visible', false)
  app.edit('', { start: 0, end: app.input.value.length })
  app.edit('n=2\n\nC = Line((0,0),(1,1))')
  app.open(3)
  assert.equal(app.field('title').textContent, 'Line C')
  assert.equal(app.field('thickness').value, '2')
  assert.equal(app.field('size-row').hidden, true)
  assert.equal(app.field('visible').checked, true)
  assert.equal(app.field('label-visible').checked, false)
  assert.equal(app.field('label').value, 'C')
  assert.equal(app.button(3).style['--object-color'], '#333333')
  assert.equal(app.button(3).attributes['aria-pressed'], 'true')
  app.set('visible', true)
  app.set('thickness', '8')
  app.edit('C=Point()', { start: 0, end: app.input.value.trimEnd().length })
  app.open(1)
  assert.equal(app.field('size').value, '28')
  assert.equal(app.field('label').value, 'Original')
  app.edit('C=Line((0,0),(1,1))', { start: 0, end: app.input.value.trimEnd().length })
  app.open(1)
  assert.equal(app.field('thickness').value, '8')
})

test('attribute line fallback follows temporary invalid text, renames, and anonymous rows', t => {
  const app = attributeApp(t, 'A=(0,0)')
  app.open(1)
  app.color(2)
  app.set('label', 'Remembered', 'input')
  app.edit('=(0,0)', { start: 0, end: 1 })
  app.edit('n=1\n=(0,0)', { start: 0, end: 0 })
  app.edit('n=1\nB=(0,0)', { start: 4, end: 4 })
  app.open(2)
  assert.equal(app.field('label').value, 'Remembered')
  assert.equal(app.button(2).style['--object-color'], '#8055ad')
  app.edit('n=1\nB=7', { start: 6, end: 11 })
  app.edit('n=1\nC=7', { start: 4, end: 5 })
  app.edit('n=1\nC=Point()', { start: 6, end: 7 })
  app.open(2)
  assert.equal(app.field('label').value, 'Remembered')
  app.edit('n=1\nPoint()', { start: 4, end: 6 })
  app.open(2)
  assert.equal(app.field('label').value, 'Remembered')
  app.edit('n=1', { start: 3, end: 11 })
  app.edit('n=1\nPoint()')
  app.open(2)
  assert.equal(app.field('label').value, '')
  assert.equal(app.button(2).style['--object-color'], '#333333')
})

test('Ctrl+Z and redo restore each attribute edit, circle colors, and visibility toggles', t => {
  const source = 'P=(0,0)\ng=Line((0,0),(1,0))\na=Slider(0,1)'
  const app = attributeApp(t, source)
  app.open(1)
  app.color(3)
  assert.equal(app.button(1).style['--object-color'], '#c74440')
  app.set('size', '20')
  app.set('label', 'Center', 'input')
  app.set('label-visible', false)
  app.set('visible', false)
  app.undo()
  assert.equal(app.button(1).attributes['aria-pressed'], 'true')
  app.open(1)
  assert.equal(app.field('label-visible').checked, false)
  app.undo()
  app.open(1)
  assert.equal(app.field('label-visible').checked, true)
  assert.equal(app.field('label').value, 'Center')
  app.undo()
  app.open(1)
  assert.equal(app.field('label').value, 'P')
  app.undo()
  app.open(1)
  assert.equal(app.field('size').value, '8')
  app.undo()
  assert.equal(app.button(1).style['--object-color'], '#333333')
  app.undo(true)
  assert.equal(app.button(1).style['--object-color'], '#c74440')
  for (let i = 0; i < 4; i++) app.undo(true)
  app.open(1)
  assert.equal(app.field('size').value, '20')
  assert.equal(app.field('label').value, 'Center')
  assert.equal(app.field('label-visible').checked, false)
  assert.equal(app.field('visible').checked, false)
  emit(app.button(1), 'click', { detail: 0 })
  assert.equal(app.button(1).attributes['aria-pressed'], 'true')
  app.undo()
  assert.equal(app.button(1).attributes['aria-pressed'], 'false')
  app.undo(true)
  assert.equal(app.button(1).attributes['aria-pressed'], 'true')
  // Curves and sliders use the same history and circle-color presentation.
  app.open(2)
  app.set('thickness', '6')
  app.undo()
  app.open(2)
  assert.equal(app.field('thickness').value, '2')
  app.undo(true)
  app.open(2)
  assert.equal(app.field('thickness').value, '6')
  app.color(1)
  assert.equal(app.button(2).style['--object-color'], '#3565b0')
  app.open(3)
  app.color(5)
  assert.equal(app.button(3).style['--object-color'], '#38834a')
  assert.equal(app.sliderLayer.children[0].style['--slider-color'], '#38834a')
  app.undo()
  assert.equal(app.button(3).style['--object-color'], '#333333')
  assert.equal(app.sliderLayer.children[0].style['--slider-color'], '#333333')
  app.undo(true)
  assert.equal(app.button(3).style['--object-color'], '#38834a')
  assertEditorSource(app.input, source)
})

test('attribute history restores both caches and discards redo after a new edit', t => {
  const app = attributeApp(t, 'A=(0,0)\nB=(1,0)')
  app.open(1)
  app.color(3)
  app.open(2)
  app.color(1)
  app.edit('B=(1,0)', { start: 0, end: 8 })
  app.edit('A=(1,0)', { start: 0, end: 1 })
  assert.equal(app.button(1).style['--object-color'], '#3565b0')
  app.undo()
  assert.equal(app.button(1).style['--object-color'], '#3565b0')
  app.undo(true)
  assert.equal(app.button(1).style['--object-color'], '#3565b0')
  app.edit('C=(1,0)', { start: 0, end: 1 })
  assert.equal(app.button(1).style['--object-color'], '#3565b0', 'resolved names refresh line fallback')
  app.open(1)
  app.color(5)
  app.undo()
  app.open(1)
  app.color(2)
  app.undo(true)
  assert.equal(app.button(1).style['--object-color'], '#8055ad', 'new edits discard the old redo branch')
  app.edit('')
  app.edit('A=(0,0)\nB=(1,0)\nC=(2,0)')
  assert.deepEqual([1, 2, 3].map(row => app.button(row).style['--object-color']), ['#3565b0', '#3565b0', '#8055ad'])
})

test('reselecting explicit attribute values does not consume an undo step', t => {
  const app = attributeApp(t, 'P=(0,0)')
  app.open(1)
  app.set('size', '8')
  app.color(3)
  app.color(3)
  app.set('size', '8')
  app.undo()
  assert.equal(app.button(1).style['--object-color'], '#333333')
  app.undo(true)
  assert.equal(app.button(1).style['--object-color'], '#c74440')
})

test('empty and whitespace-only labels restore automatic labels and support undo/redo', t => {
  const app = attributeApp(t, 'P=(0,0)\ng=Line((0,1),(1,1))\na=Slider(0,1)\n(2,0)')
  const labels = () => {
    app.calls.length = 0
    app.browser.flush()
    return app.calls.filter(([name]) => name === 'strokeText').map(([, label]) => label)
  }
  for (const [row, expected] of [[1, 'P'], [2, 'g'], [3, 'a=0'], [4, '']]) {
    const custom = row === 3 ? 'Custom=0' : 'Custom'
    const reset = row === 3 ? '' : expected
    app.open(row)
    app.set('label-visible', true)
    for (const blank of ['', ' \t  ']) {
      app.open(row)
      app.set('label', 'Custom', 'input')
      assert.ok(labels().includes(custom))
      app.set('label', blank, 'input')
      const resetLabels = labels()
      assert.ok(!resetLabels.includes(custom))
      if (expected) assert.ok(resetLabels.includes(expected))
      assert.equal(app.field('label').value, blank, 'keep the draft editable until focus leaves')
      emit(app.field('label'), 'blur')
      assert.equal(app.field('label').value, reset)
      app.undo()
      app.open(row)
      assert.equal(app.field('label').value, 'Custom')
      assert.ok(labels().includes(custom))
      app.undo(true)
      app.open(row)
      assert.equal(app.field('label').value, reset)
    }
  }
})

test('angle and distance captions can stay empty through blur, toggling, history, and refresh', t => {
  enableMeasurementLabels(t)
  const entries = new Map(), storage = {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
  }
  const source = 't=Angle((1,0),(0,0),(0,1))\nd=Distance((0,0),(3,4))'
  const app = attributeApp(t, source, storage)
  const labels = target => {
    target.calls.length = 0
    target.browser.flush()
    return target.calls.filter(([name]) => name === 'strokeText').map(([, text]) => text)
  }
  assert.deepEqual(labels(app), ['90°', '5.00'])
  for (const row of [1, 2]) {
    app.open(row)
    app.set('label', ' \t ', 'input')
    emit(app.field('label'), 'blur')
    assert.equal(app.field('label').value, '')
    assert.equal(app.field('label-visible').checked, true)
    app.undo()
    app.open(row)
    assert.equal(app.field('label').value, '')
    app.undo(true)
    app.open(row)
    assert.equal(app.field('label').value, '')
    app.set('label-visible', false)
    app.set('label-visible', true)
    assert.equal(app.field('label').value, '')
  }
  assert.deepEqual(labels(app), ['90°', '5.00'])
  emit(app.browser.window, 'pagehide')
  app.dispose()
  const restored = attributeApp(t, '', storage)
  assert.deepEqual(labels(restored), ['90°', '5.00'])
  for (const row of [1, 2]) {
    restored.open(row)
    assert.equal(restored.field('label').value, '')
    assert.equal(restored.field('label-visible').checked, true)
  }
  restored.dispose()
})

test('multiple selections cannot change label text, including empty angle captions', t => {
  enableMeasurementLabels(t)
  const app = attributeApp(t, 'A=(0,0)\nt=Angle((1,0),A,(0,1))')
  const numbers = app.elements['.editor-line-numbers'].children
  emit(numbers[0], 'click')
  emit(numbers[1], 'click', { metaKey: true })
  app.open(2)
  assert.equal(app.field('label').hidden, true)
  assert.equal(app.field('label').disabled, true)
  app.set('label', '', 'input')
  app.calls.length = 0
  app.browser.flush()
  assert.deepEqual(app.calls.filter(([name]) => name === 'strokeText').map(([, text]) => text), ['A', '90°'])
  app.open(1)
  assert.equal(app.field('label').value, 'A')
})

test('reset labels follow later variable names and slider values without interrupting replacement text', t => {
  const app = attributeApp(t, 'P=(0,0)\na=Slider(0,1)')
  app.open(1)
  app.set('label', 'Custom', 'input')
  app.set('label', '', 'input')
  app.set('label', ' Replacement ', 'input')
  emit(app.field('label'), 'blur')
  assert.equal(app.field('label').value, ' Replacement ', 'preserve nonblank custom text')
  app.set('label', '   ', 'input')
  app.edit('Q=(0,0)\na=Slider(0,1)', { start: 0, end: 1 })
  app.open(1)
  assert.equal(app.field('label').value, 'Q', 'reset stores automatic labeling rather than the old name')
  app.open(2)
  app.set('label-visible', true)
  app.set('label', 'Custom slider', 'input')
  app.set('label', '', 'input')
  const thumb = app.sliderLayer.children[0].children[1]
  emit(thumb, 'keydown', { key: 'End' })
  app.open(2)
  assert.equal(app.field('label').value, '')
  assert.equal(app.field('label').placeholder, 'a')
  assert.equal(thumb.dataset.tooltip, 'a=1')
})

test('point and slider labels start visible while curve labels can be enabled explicitly', t => {
  const app = attributeApp(t, 'P=(0,0)\nQ=P\ng=Line((0,1),(1,1))\ns=Segment((0,2),(1,2))\nc=Circle((0,0),1)\na=Slider(0,1)\nSlider(0,1)')
  const labels = () => {
    app.calls.length = 0
    app.browser.flush()
    return app.calls.filter(([name]) => name === 'strokeText').map(([, text]) => text)
  }
  assert.deepEqual(labels(), ['P', 'Q', 'a=0', '0'])
  for (let row = 1; row <= 7; row++) {
    app.open(row)
    assert.equal(app.field('label-visible').checked, row <= 2 || row >= 6)
    assert.equal(app.field('label').disabled, row >= 3 && row <= 5)
  }
  app.open(3)
  app.set('label-visible', true)
  assert.deepEqual(labels(), ['P', 'Q', 'g', 'a=0', '0'])
  app.open(6)
  app.set('label-visible', false)
  assert.deepEqual(labels(), ['P', 'Q', 'g', '0'])
  app.undo()
  assert.deepEqual(labels(), ['P', 'Q', 'g', 'a=0', '0'])
  app.undo(true)
  assert.deepEqual(labels(), ['P', 'Q', 'g', '0'])
  app.edit(`${app.input.value}\nn=1`)
  assert.deepEqual(labels(), ['P', 'Q', 'g', '0'])
})

test('line label position appears only with labels enabled and retains its value across toggles', t => {
  const app = attributeApp(t, 'g=Graph("y=0")\nP=(0,0)')
  app.open(1)
  assert.equal(app.field('line-label-position-row').hidden, true)
  assert.equal(app.field('line-label-position').disabled, true)
  assert.equal(app.field('extent').hidden, false)
  app.set('line-label-position', 'parameter')
  app.set('label-visible', true)
  assert.equal(app.field('line-label-position-row').hidden, false)
  assert.equal(app.field('line-label-position').disabled, false)
  assert.equal(app.field('line-label-position').value, 'screen')
  app.set('line-label-position', 'parameter')
  app.set('label-visible', false)
  assert.equal(app.field('line-label-position-row').hidden, true)
  app.set('label-visible', true)
  assert.equal(app.field('line-label-position-row').hidden, false)
  assert.equal(app.field('line-label-position').value, 'parameter')
  app.set('visible', false)
  assert.equal(app.field('line-label-position').disabled, true)
  app.set('visible', true)
  assert.equal(app.field('line-label-position').disabled, false)
  app.open(2)
  assert.equal(app.field('line-label-position-row').hidden, true)
})

test('batch label position follows the selected lines label visibility', t => {
  const app = attributeApp(t, 'P=(0,0)\ng=Graph("y=0")\nh=Graph("x=0")')
  const select = rows => rows.forEach((row, index) =>
    emit(app.elements['.editor-line-numbers'].children[row - 1], 'click', { metaKey: index > 0 }))
  select([2, 3])
  app.open(2)
  assert.equal(app.field('line-label-position-row').hidden, true)
  app.set('label-visible', true)
  assert.equal(app.field('line-label-position-row').hidden, false)
  app.set('label-visible', false)
  assert.equal(app.field('line-label-position-row').hidden, true)
  select([1, 2, 3])
  app.open(1)
  assert.equal(app.field('label-visible').checked, true)
  assert.equal(app.field('line-label-position-row').hidden, true, 'point labels do not reveal line controls')
  app.set('label-visible', true)
  assert.equal(app.field('line-label-position-row').hidden, false)
  app.set('line-label-position', 'parameter')
  app.set('label-visible', false)
  assert.equal(app.field('line-label-position-row').hidden, true)
  for (const row of [2, 3]) {
    select([row])
    app.open(row)
    app.set('label-visible', true)
    assert.equal(app.field('line-label-position-row').hidden, false)
    assert.equal(app.field('line-label-position').value, 'parameter')
  }
})

test('typing the three-point circle keeps its default label filled in but hidden', t => {
  const prefix = 'A=(0,0)\nB=(1,0)\nC=(2,1)\n'
  const app = attributeApp(t, prefix)
  const definition = 'abc=Circle(A,B,C)'
  for (let end = 1; end <= definition.length; end++) app.edit(prefix + definition.slice(0, end))
  app.calls.length = 0
  app.browser.flush()
  assert.deepEqual(app.calls.filter(([name]) => name === 'strokeText').map(([, text]) => text), ['A', 'B', 'C'])
  app.open(4)
  assert.equal(app.field('label').value, 'abc')
  assert.equal(app.field('label-visible').checked, false)
  assert.equal(app.field('label').disabled, true)
  app.set('label-visible', true)
  app.calls.length = 0
  app.browser.flush()
  assert.ok(app.calls.some(([name, text]) => name === 'strokeText' && text === 'abc'))
  app.undo()
  app.open(4)
  assert.equal(app.field('label').value, 'abc')
  assert.equal(app.field('label-visible').checked, false)
})

test('selected points keep their row highlight and canvas glow through attribute edits', t => {
  const source = 'P=(0,0)\nQ=(2,0)'
  const app = attributeApp(t, source)
  app.pointer('pointerdown', 500)
  app.pointer('pointerup', 500)
  const selected = () => app.elements['.editor-highlight-lines'].children.flatMap((row, index) =>
    row.classList.contains('is-selected') ? [index + 1] : [])
  const checkHighlight = (radius = 12, visible = true) => {
    assert.deepEqual(selected(), [1])
    app.calls.length = 0
    app.browser.flush()
    assert.equal(app.calls.some(([name, x, y, r]) => name === 'arc' && x === 400 && y === 300 && r === radius), visible)
  }
  checkHighlight()
  app.open(1)
  app.color(3)
  checkHighlight()
  app.set('size', '20')
  checkHighlight(18)
  app.set('label', 'Center', 'input')
  checkHighlight(18)
  app.set('label-visible', false)
  checkHighlight(18)
  app.set('label-visible', true)
  checkHighlight(18)
  app.set('visible', false)
  checkHighlight(18, false)
  app.set('visible', true)
  checkHighlight(18)
  emit(app.input.ownerDocument, 'keydown', { key: 'Escape' })
  assert.deepEqual(selected(), [1])
  assertEditorSource(app.input, source)
  app.pointer('pointerdown', 850, 520)
  app.pointer('pointerup', 850, 520)
  assert.deepEqual(selected(), [], 'a canvas click can still change selection normally')
})

test('appearance changes apply to every selected curve without clearing the selection', t => {
  const app = attributeApp(t, 'g=Line((-1,0),(1,0))\nh=Graph("y=0")')
  const ctx = app.canvas.getContext()
  ctx.isPointInStroke = () => true
  ctx.stroke = () => app.calls.push(['stroke-width', ctx.lineWidth])
  app.pointer('pointerdown', 500)
  app.pointer('pointerup', 500)
  emit(app.elements['.editor-line-numbers'].children[0], 'click', { metaKey: true })
  const selected = () => app.elements['.editor-highlight-lines'].children.flatMap((row, index) =>
    row.classList.contains('is-selected') ? [index + 1] : [])
  assert.deepEqual(selected(), [1, 2])
  app.open(1)
  assert.equal(app.popup.hidden, false)
  app.set('thickness', '6')
  app.color(1)
  app.set('label-visible', true)
  assert.deepEqual(selected(), [1, 2])
  app.calls.length = 0
  app.browser.flush()
  assert.equal(app.calls.filter(([name, width]) => name === 'stroke-width' && width === 12).length, 2)
  assert.ok(!app.calls.some(([name, width]) => name === 'stroke-width' && width === 8))
})

test('rays and reflected ray aliases have ray appearance controls and bounded result tags', t => {
  const app = attributeApp(t, 'A=(0,0)\nB=(1,0)\nr=Ray(A,B)\ns=Reflect(r,(0,0))\nq=s')
  for (const [row, name] of [[3, 'r'], [4, 's'], [5, 'q']]) {
    app.open(row)
    assert.equal(app.field('title').textContent, `Ray ${name}`)
    assert.equal(app.field('thickness-row').hidden, false)
    assert.equal(app.field('size-row').hidden, true)
    const tag = app.elements['.editor-result-lines'].children[row - 1].children[0].textContent
    assert.ok(tag.includes(row === 3 ? 'x>=0' : 'x<=0'), tag)
  }
})

test('canvas deletion remembers appearance across name reuse, undo/redo, and refresh', t => {
  let saved
  const storage = { getItem: () => saved ?? null, setItem: (_key, value) => { saved = value } }
  const app = attributeApp(t, 'P=Point()\nQ=(3,0)', storage)
  app.open(1)
  app.color(3)
  app.set('size', '28')
  app.set('label', 'Old point', 'input')
  app.drag(500, 560)
  app.open(2)
  app.color(2)
  app.pointer('pointerdown', 560)
  app.pointer('pointerup', 560)
  emit(app.panel.ownerDocument, 'keydown', { key: 'Delete' })
  assertEditorSource(app.input, 'Q=(3,0)')
  assert.equal(app.button(1).style['--object-color'], '#8055ad')
  app.undo()
  app.open(1)
  assert.equal(app.field('label').value, 'Old point')
  assert.equal(app.field('size').value, '28')
  app.undo(true)
  app.dispose()

  const restored = attributeApp(t, '', storage)
  restored.edit('Q=(3,0)\nP=Point()')
  restored.open(2)
  assert.equal(restored.field('label').value, 'Old point')
  assert.equal(restored.field('size').value, '28')
  assert.equal(restored.button(2).style['--object-color'], '#c74440')
  assert.equal(restored.button(1).style['--object-color'], '#8055ad')
  restored.calls.length = 0
  restored.browser.flush()
  assert.ok(restored.calls.some(([method, x, y, radius]) => method === 'arc' && x === 460 && y === 300 && radius === 14))
})

test('pasting a deleted definition in the editor recalls its style only once complete', t => {
  const app = attributeApp(t, 'A = (0,0)')
  app.open(1)
  app.color(3)
  app.set('size', '18')
  app.edit('', { start: 0, end: 'A = (0,0)'.length })
  app.input.selectionStart = app.input.selectionEnd = 0
  emit(app.input, 'beforeinput', { inputType: 'insertFromPaste' })
  app.input.value = 'n=2\nA = (0,0'
  emit(app.input, 'input', { inputType: 'insertFromPaste' })
  app.open(2)
  assert.equal(app.button(2).style['--object-color'], '#333333')
  assert.equal(app.field('size').value, '8')
  app.edit('n=2\nA = (0,0)')
  app.open(2)
  assert.equal(app.button(2).style['--object-color'], '#c74440')
  assert.equal(app.field('size').value, '18')
})

test('recreated lines and segments with the same name remember separate styles', t => {
  const line = 'g=Line((0,0),(2,0))'
  const segment = 'g=Segment((0,0),(2,0))'
  const app = attributeApp(t, line)
  app.open(1)
  app.color(3)
  app.edit(segment, { start: 0, end: line.length })
  app.open(1)
  assert.equal(app.button(1).style['--object-color'], '#333333')
  app.color(2)
  app.edit(line, { start: 0, end: segment.length })
  assert.equal(app.button(1).style['--object-color'], '#c74440')
  app.edit(segment, { start: 0, end: line.length })
  assert.equal(app.button(1).style['--object-color'], '#8055ad')
})

test('right clicking the line number or visibility gutter opens that row attributes without toggling visibility', t => {
  const app = attributeApp(t, 'A=(0,0)\ng=Graph("y=0")\n7')
  for (const column of ['.editor-line-numbers', '.editor-visibility-lines']) {
    for (const row of [1, 2]) {
      const target = app.elements[column].children[row - 1]
      const menu = new Event('contextmenu', { cancelable: true })
      target.dispatchEvent(menu)
      assert.equal(menu.defaultPrevented, true)
      assert.equal(app.popup.hidden, false)
      assert.equal(app.field('title').textContent, row === 1 ? 'Point A' : 'Line g')
      assert.equal(app.field('visible').checked, true)
      assert.equal(app.button(row).attributes['aria-pressed'], 'true')
      emit(app.panel.ownerDocument, 'keydown', { key: 'Escape' })
      assert.equal(app.popup.hidden, true)
    }
    emit(app.elements[column].children[2], 'contextmenu')
    assert.equal(app.popup.hidden, true, 'scalar rows have no appearance panel')
  }
})
