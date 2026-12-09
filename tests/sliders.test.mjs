/* Exercises slider numbers, persistent inputs, layout, and control gestures. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { sliderRange, sliderValue } = await import(moduleUrl('src/language/slider.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { createHistory } = await import(moduleUrl('src/document/history.ts'))
const { createSliders } = await import(moduleUrl('src/ui/sliders/index.ts'))
const { placeSlider, clampPosition, sliderSize } = await import(moduleUrl('src/ui/sliders/layout.ts'))

const number = (document, name = 'a') => document.result.variables.get(name).value

test('Slider produces regular numbers, supports numeric expressions, and displays only top-level calls', () => {
  const result = runProgram('lo=1\na=Slider(lo,5)\nb=a\nc=2*a+1\nSlider(-1,1,0.1)\n[Slider(2,3)][0]\nP=(Slider(1,2),0)\nGraph("y=a*x+b")')
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.variables.get('a'), { kind: 'number', value: 1 })
  assert.equal(result.variables.get('b').value, 1)
  assert.equal(result.variables.get('c').value, 3)
  assert.deepEqual(result.sliders.map(slider => [slider.row, slider.name, slider.value]), [[2, 'a', 1], [5, undefined, -1]])
  assert.equal(result.lineValues.get(6).value, 2)
  assert.equal(result.graphs.length, 2)
  assert.deepEqual([...result.dependencyGraph.dependencies.get(2)], [1])
})

test('Slider validates bounds, increments, argument types, arity, and its reserved name locally', () => {
  const rows = ['Slider()', 'Slider(1)', 'Slider(1,2,3,4)', 'Slider((0,0),2)', 'Slider(0,1,[])',
    'Slider(1,1)', 'Slider(2,1)', 'Slider(0,1,0)', 'Slider(0,1,-1)', 'Slider(0,1,1/0)',
    'Slider(1e20,2e20,1)', 'Slider=1', 'a=Slider(0,0)', 'a+1', 'Slider(0,1)']
  const result = runProgram(rows.join('\n'))
  assert.deepEqual(result.errors.map(error => error.row), Array.from({ length: 14 }, (_, index) => index + 1))
  assert.equal(result.sliders.length, 1)
  assert.equal(result.lineValues.get(15).value, 0)
  assert.match(result.errors[5].message, /Min < Max/)
  assert.match(result.errors[7].message, /positive finite increment/)
  assert.equal(result.errors[11].kind, 'syntax')
})

test('snapping includes both endpoints, avoids decimal noise, and chooses scale-aware defaults', () => {
  const range = sliderRange(0.1, 1, 0.3)
  assert.equal(sliderValue(range, 0.71), 0.7)
  assert.equal(sliderValue(range, -100), 0.1)
  assert.equal(sliderValue(range, 100), 1)
  assert.equal(sliderValue(sliderRange(0, 1, 0.3), 0.99), 1)
  assert.equal(sliderValue(sliderRange(-2, 2, 10), 1.9), 2)
  assert.equal(sliderValue(sliderRange(0.1, 1, 0.1), 0.3), 0.3)
  assert.equal(sliderRange(1, 5).increment, 0.01)
  assert.equal(sliderRange(0, 0.001).increment, 0.000001)
  assert.equal(sliderRange(1234, 1235).increment, 1)
  assert.ok(sliderRange(0, Number.MIN_VALUE).increment > 0)
})

test('default increments are powers of ten with finer steps while explicit increments are preserved', () => {
  for (const [min, max, increment] of [
    [0, 1, 0.001], [0, 2, 0.01], [-5, 5, 0.01],
    [-0.02, 0.02, 0.0001], [0, 100, 0.1], [0, 2000, 10],
    [0, 1e-7, 1e-10], [0, 1e-300, 1e-303], [0, 1e300, 1e297],
  ]) {
    assert.equal(sliderRange(min, max).increment, increment)
  }
  const document = createDocument('a=Slider(1,5)')
  document.beginSliderMove(1).move(1.013)
  assert.equal(number(document), 1.01)
  assert.equal(sliderRange(1, 5, 0.025).increment, 0.025)
})

test('slider moves reevaluate dependencies, recover row errors, and leave source and parsing intact', () => {
  const source = 'a=Slider(-1,1,0.1)\nb=a\nr=sqrt(b)\nP=(a,0)\nGraph("y=a*x")\nGraph("x+=0")\n7'
  const document = createDocument(source)
  const dependencies = document.result.dependencyGraph
  const before = document.snapshot()
  const previous = document.result
  const move = document.beginSliderMove(1)
  move.move(0.31)
  assert.equal(number(document), 0.3)
  assert.equal(number(document, 'b'), 0.3)
  assert.equal(number(document, 'r'), Math.sqrt(0.3))
  assert.equal(document.result.variables.get('P').point.x, 0.3)
  assert.deepEqual(document.result.errors.map(error => error.row), [6])
  assert.equal(document.source, source)
  assert.equal(document.result.dependencyGraph, dependencies)
  move.cancel()
  assert.equal(document.result, previous)
  assert.deepEqual(document.snapshot(), before)
  assert.equal(document.beginSliderMove(2), undefined)
  assert.equal(move.move(NaN), false)
  document.updateSource('a=Slider(4,8)')
  assert.equal(move.move(0.5), false)
  move.cancel()
  assert.equal(number(document), 4)
})

test('slider inputs survive name reuse, line moves, temporary errors, snapshots, and history', () => {
  const document = createDocument('a=Slider(0,10)\nSlider(0,10)')
  const initial = document.snapshot()
  const history = createHistory(initial)
  document.beginSliderMove(1).move(7.2)
  document.beginSliderMove(2).move(3.4)
  const saved = document.snapshot()
  history.record(saved)
  const ids = document.sliders.map(slider => slider.id)
  document.updateSource('t=2\na=Slider(0,10)\nSlider(0,10)')
  assert.deepEqual(document.sliders.map(slider => slider.value), [7.2, 3.4])
  assert.deepEqual(document.sliders.map(slider => slider.id), ids)
  document.deleteRows(new Set([1, 2]))
  assert.equal(document.result.lineValues.get(1).value, 3.4)
  document.updateSource('')
  document.updateSource('a=Slider(0,10)\nSlider(0,10)')
  assert.deepEqual(document.sliders.map(slider => slider.value), [7.2, 0])
  document.restore(saved)
  document.updateSource('a=Slider(0,0)\nSlider(0,10)')
  assert.equal(document.sliders.length, 1)
  document.updateSource('a=Slider(0,10)\nSlider(0,10)')
  assert.equal(number(document), 7.2)
  document.restore(history.step(-1))
  assert.deepEqual(document.sliders.map(slider => slider.value), [0, 0])
  document.restore(history.step(1))
  assert.deepEqual(document.sliders.map(slider => slider.value), [7.2, 3.4])
  document.updateSource('b=Slider(0,10)\nSlider(0,10)', { start: 0, end: 1 })
  assert.equal(number(document, 'b'), 7.2)
  document.updateSource(`${document.source}\na=Slider(0,10)`)
  assert.equal(new Set(document.sliders.map(slider => slider.id)).size, 3)
  document.beginSliderMove(1).move(2)
  assert.equal(number(document, 'a'), 7.2)
  assert.equal(number(document, 'b'), 2)
})

test('dependent slider bounds resnap or clamp saved numbers and recover after invalid bounds', () => {
  const document = createDocument('m=Slider(-1,10,1)\na=Slider(0,m,0.3)')
  assert.deepEqual(document.result.errors.map(error => error.row), [2])
  document.beginSliderMove(1).move(10)
  document.beginSliderMove(2).move(8.1)
  document.beginSliderMove(1).move(4)
  assert.equal(number(document), 4)
  document.beginSliderMove(1).move(-1)
  document.beginSliderMove(1).move(10)
  assert.equal(number(document), 3.9)
})

test('reusing an old slider name above a renamed control preserves the surviving control identity', () => {
  const document = createDocument('a=Slider(0,10)')
  document.beginSliderMove(1).move(4)
  const id = document.sliders[0].id
  document.updateSource('b=Slider(0,10)', { start: 0, end: 1 })
  document.updateSource('a=Slider(0,10)\nb=Slider(0,10)', { start: 0, end: 0 })
  assert.equal(document.sliders[1].id, id)
  assert.notEqual(document.sliders[0].id, id)
  assert.deepEqual(document.sliders.map(slider => slider.value), [4, 4])
})

test('layout fills gaps on the left, avoids moved controls, falls back at bottom, and clamps resize', () => {
  const size = { width: 800, height: 600 }
  const first = placeSlider(size, [])
  const second = placeSlider(size, [first])
  assert.deepEqual(first, { x: 16, y: 16 })
  assert.equal(second.y, first.y + sliderSize.height + sliderSize.gap)
  assert.deepEqual(placeSlider(size, [{ x: 400, y: 16 }]), first)
  assert.deepEqual(placeSlider(size, [second]), first)
  const occupied = Array.from({ length: 8 }, (_, index) => ({ x: 16, y: 16 + index * 72 }))
  assert.deepEqual(placeSlider(size, occupied), { x: 16, y: 524 })
  assert.deepEqual(clampPosition({ x: 100, y: 50 }, { width: 700, height: 300 }), { x: 100, y: 50 })
  assert.deepEqual(clampPosition({ x: 700, y: 550 }, size), { x: 596, y: 540 })
  assert.deepEqual(clampPosition(first, { width: 10, height: 10 }), { x: 0, y: 0 })
})

function emit(target, type, properties = {}, eventTarget = target) {
  const event = Object.assign(new Event(type, { cancelable: true }), properties)
  Object.defineProperty(event, 'target', { value: eventTarget })
  target.dispatchEvent(event)
  return event
}

function controls(t) {
  let observer
  const original = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver')
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    value: class {
      constructor(callback) { observer = this; this.callback = callback }
      observe() {}
      disconnect() { this.disconnected = true }
    },
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'ResizeObserver', original)
    else delete globalThis.ResizeObserver
  })
  const { panel } = editorFixture()
  const layer = panel.ownerDocument.createElement('div')
  const canvas = panel.ownerDocument.createElement('canvas')
  const bounds = { left: 100, top: 20, width: 800, height: 600 }
  canvas.getBoundingClientRect = () => bounds
  const events = []
  let changes = 0
  const document = createDocument('a=Slider(0,1,0.3)\nSlider(-1,1)')
  let move
  const ui = createSliders(layer, canvas, {
    change() { changes++ },
    start(row) { events.push(['start', row]); move = document.beginSliderMove(row) },
    move(value) { move.move(value); ui.render(document.sliders) },
    finish(cancelled) { events.push(['finish', cancelled]); if (cancelled) move.cancel(); ui.render(document.sliders) },
  })
  ui.render(document.sliders)
  const widget = layer.children[0]
  const thumb = widget.children[1]
  const pointer = (type, x, y = 77, id = 1, target = thumb) => emit(widget, type, { button: 0, pointerId: id, clientX: x, clientY: y }, target)
  t.after(() => ui.dispose())
  return { ui, document, layer, canvas, widget, thumb, pointer, events, bounds, observer, get changes() { return changes } }
}

test('controls update numbers only from dot dragging, preserve grab offsets, and release pointer capture', t => {
  const { ui, document, layer, widget, thumb, pointer, events } = controls(t)
  assert.deepEqual(ui.getLabels(), [
    { row: 1, color: '#333333', text: 'a=0', offset: 8, anchor: { x: 28, y: 57 } },
    { row: 2, color: '#333333', text: '-1', offset: 8, anchor: { x: 28, y: 129 } },
  ])
  assert.equal(widget.children.length, 2)
  assert.equal(layer.children[1].children.length, 2)
  assert.equal(thumb.dataset.tooltip, 'a=0')
  assert.equal(thumb.attributes['aria-valuenow'], '0')
  pointer('pointerdown', 131) // Grab three pixels to the right of the dot center.
  pointer('pointermove', 221, 77, 2) // A second pointer is ignored.
  assert.equal(number(document), 0)
  pointer('pointermove', 239)
  assert.equal(number(document), 0.6)
  assert.deepEqual(ui.getLabels(), [
    { row: 1, color: '#333333', text: 'a=0.6', offset: 8, anchor: { x: 136, y: 57 } },
    { row: 2, color: '#333333', text: '-1', offset: 8, anchor: { x: 28, y: 129 } },
  ])
  assert.equal(thumb.dataset.tooltip, 'a=0.6')
  assert.equal(layer.children[0], widget)
  assert.equal(thumb.attributes['aria-valuenow'], '0.6')
  assert.equal(ui.isDragging, true)
  assert.equal(emit(widget, 'wheel').defaultPrevented, true)
  pointer('pointerup', 239)
  assert.equal(widget.captured.size, 0)
  assert.equal(ui.isDragging, false)
  assert.deepEqual(events, [['start', 1], ['finish', false]])
  const before = number(document)
  pointer('pointerdown', 220, 40, 1, widget.children[0])
  pointer('pointermove', 420, 140)
  pointer('pointerup', 420, 140)
  assert.equal(widget.style.left, '216px')
  assert.equal(widget.style.top, '116px')
  assert.equal(number(document), before)
})

test('cancel, capture loss, resize, removal, and disposal roll back active numeric gestures', t => {
  const { ui, document, layer, widget, thumb, pointer, observer, bounds } = controls(t)
  for (const type of ['pointercancel', 'lostpointercapture']) {
    pointer('pointerdown', 128)
    pointer('pointermove', 308)
    assert.equal(number(document), 1)
    pointer(type, 308)
    assert.equal(number(document), 0)
    assert.equal(widget.captured.size, 0)
  }
  pointer('pointerdown', 128)
  pointer('pointermove', 308)
  bounds.width = 600
  observer.callback()
  assert.equal(number(document), 0)
  assert.equal(widget.style.left, '16px')
  pointer('pointerdown', 128)
  pointer('pointermove', 308)
  ui.cancelDrag()
  assert.equal(number(document), 0)
  pointer('pointerdown', 128)
  pointer('pointermove', 308)
  ui.dispose()
  assert.equal(number(document), 0)
  assert.equal(observer.disconnected, true)
  assert.equal(layer.children.length, 0)
  assert.equal(widget.captured.size, 0)
  emit(thumb, 'keydown', { key: 'End' })
  assert.equal(number(document), 0)
})

test('keyboard visits adjacent steps including the shorter last interval and exposes numeric limits', t => {
  const { document, thumb } = controls(t)
  emit(thumb, 'keydown', { key: 'End' })
  assert.equal(number(document), 1)
  emit(thumb, 'keydown', { key: 'ArrowLeft' })
  assert.equal(number(document), 0.9)
  emit(thumb, 'keydown', { key: 'ArrowLeft' })
  assert.equal(number(document), 0.6)
  emit(thumb, 'keydown', { key: 'ArrowRight' })
  assert.equal(number(document), 0.9)
  emit(thumb, 'keydown', { key: 'ArrowRight' })
  assert.equal(number(document), 1)
  emit(thumb, 'keydown', { key: 'Home' })
  assert.equal(number(document), 0)
  assert.equal(thumb.attributes['aria-valuemin'], '0')
  assert.equal(thumb.attributes['aria-valuemax'], '1')
})

test('small pointer jitter leaves slider values, control positions, and history alone', t => {
  const { document, widget, thumb, pointer, events } = controls(t)
  for (const target of [thumb, widget]) {
    pointer('pointerdown', 128, 77, 1, target)
    pointer('pointermove', 130, 79)
    pointer('pointerup', 130, 79)
    assert.equal(number(document), 0)
    assert.deepEqual([widget.style.left, widget.style.top], ['16px', '16px'])
    assert.equal(widget.captured.size, 0)
  }
  assert.deepEqual(events, [])
})

test('slider keyboard input respects composition, handled events, modifiers, and suspension', t => {
  const { ui, document, thumb, canvas, events } = controls(t)
  for (const properties of [{ isComposing: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
    assert.equal(emit(thumb, 'keydown', { key: 'End', ...properties }).defaultPrevented, false)
  }
  const handled = Object.assign(new Event('keydown', { cancelable: true }), { key: 'End' })
  handled.preventDefault(); thumb.dispatchEvent(handled)
  thumb.focus()
  assert.equal(ui.contains(thumb), true)
  ui.setSuspended(true)
  assert.equal(thumb.ownerDocument.activeElement, canvas)
  assert.equal(ui.contains(thumb), false)
  assert.equal(emit(thumb, 'keydown', { key: 'End' }).defaultPrevented, false)
  assert.equal(number(document), 0)
  assert.deepEqual(events, [])
  ui.setSuspended(false)
  assert.equal(emit(thumb, 'keydown', { key: 'End' }).defaultPrevented, true)
  assert.equal(number(document), 1)
  ui.render([])
  assert.equal(thumb.ownerDocument.activeElement, canvas)
  assert.equal(ui.contains(thumb), false)
  emit(thumb, 'keydown', { key: 'Home' })
  assert.equal(number(document), 1, 'removed widgets release their listeners')
})

test('control positions stay canvas-relative, clamp on shrink, and placement skips dragged widgets', t => {
  const { ui, document, layer, widget, pointer, observer, bounds } = controls(t)
  pointer('pointerdown', 140, 45, 1, widget)
  pointer('pointermove', 710, 245)
  pointer('pointerup', 710, 245)
  assert.equal(widget.style.left, '586px')
  bounds.left = 20
  bounds.width = 1000
  observer.callback()
  assert.equal(widget.style.left, '586px')
  bounds.left = 300
  bounds.width = 600
  observer.callback()
  assert.equal(widget.style.left, '396px')
  pointer('pointerdown', 710, 245, 1, widget)
  pointer('pointermove', 320, 45)
  pointer('pointercancel', 320, 45)
  assert.equal(widget.style.left, '396px')
  document.updateSource(`${document.source}\nc=Slider(0,1)`)
  ui.render(document.sliders)
  assert.equal(layer.children[2].style.left, '16px')
  assert.equal(layer.children[2].style.top, '16px')
  const removed = layer.children[1]
  document.deleteRows(new Set([2]))
  ui.render(document.sliders)
  assert.equal(layer.children.length, 2)
  assert.equal(removed.parentElement, null)
})

test('selector label anchors follow control movement, resize, cancellation, renaming, and disposal', t => {
  const fixture = controls(t)
  const { ui, document, widget, pointer, observer, bounds } = fixture
  const initialChanges = fixture.changes
  pointer('pointerdown', 140, 45, 1, widget)
  pointer('pointermove', 710, 245)
  pointer('pointerup', 710, 245)
  assert.ok(fixture.changes > initialChanges)
  assert.deepEqual(ui.getLabels(), [
    { row: 1, color: '#333333', text: 'a=0', offset: 8, anchor: { x: 598, y: 257 } },
    { row: 2, color: '#333333', text: '-1', offset: 8, anchor: { x: 28, y: 129 } },
  ])
  bounds.width = 600
  observer.callback()
  assert.deepEqual(ui.getLabels(), [
    { row: 1, color: '#333333', text: 'a=0', offset: 8, anchor: { x: 408, y: 257 } },
    { row: 2, color: '#333333', text: '-1', offset: 8, anchor: { x: 28, y: 129 } },
  ])
  pointer('pointerdown', 510, 245, 1, widget)
  pointer('pointermove', 310, 145)
  assert.deepEqual(ui.getLabels(), [
    { row: 1, color: '#333333', text: 'a=0', offset: 8, anchor: { x: 208, y: 157 } },
    { row: 2, color: '#333333', text: '-1', offset: 8, anchor: { x: 28, y: 129 } },
  ])
  pointer('pointercancel', 310, 145)
  assert.deepEqual(ui.getLabels(), [
    { row: 1, color: '#333333', text: 'a=0', offset: 8, anchor: { x: 408, y: 257 } },
    { row: 2, color: '#333333', text: '-1', offset: 8, anchor: { x: 28, y: 129 } },
  ])
  document.updateSource('b=Slider(0,1,0.3)\nSlider(-1,1)', { start: 0, end: 1 })
  ui.render(document.sliders)
  assert.deepEqual(ui.getLabels(), [
    { row: 1, color: '#333333', text: 'b=0', offset: 8, anchor: { x: 408, y: 257 } },
    { row: 2, color: '#333333', text: '-1', offset: 8, anchor: { x: 28, y: 129 } },
  ])
  ui.dispose()
  assert.deepEqual(ui.getLabels(), [])
})

test('slider labels retain their previous precision and scientific notation rules', t => {
  const { ui, document, thumb } = controls(t)
  document.updateSource('a=Slider(1/3,1)\nSlider(-0.001234567890123456,1)\nb=Slider(1e6,2e6)\nc=Slider(0,1)\nd=Slider(1e-7,1)')
  ui.render(document.sliders)
  assert.deepEqual(ui.getLabels().map(label => label.text).sort(), [
    'a=0.333333333333333', '-0.00123456789012346', 'b=1e6', 'c=0', 'd=1e-7',
  ].sort())
  assert.equal(thumb.dataset.tooltip, `a=${1 / 3}`)
})
