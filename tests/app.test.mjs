/* Tests startup, viewport lifecycle, selection, editor diagnostics, and history shortcuts. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startApp, canvasFixture, emit, browserFixture, pointApp } from './helpers/app-fixture.mjs'
import { editorFixture, assertEditorSource } from './helpers/editor-fixture.mjs'
import { moduleUrl } from './helpers/load-source.mjs'

const { createViewport } = await import(moduleUrl('src/canvas/viewport.ts'))
const { bindInteraction } = await import(moduleUrl('src/canvas/interaction.ts'))
const { emptyWorkspace } = await import(moduleUrl('src/project-storage.ts'))

test('project sessions reuse the page and keep region color controls working after disposal', t => {
  const browser = browserFixture(t)
  const { canvas } = canvasFixture()
  const fixture = editorFixture('')
  canvas.ownerDocument = fixture.panel.ownerDocument
  const elements = {
    canvas, '.object-attributes': fixture.popup, '.toolbar': fixture.toolbar,
    '.number-input': fixture.numberInput, '.axes-toggle': fixture.axesToggle,
    '.canvas-menu': fixture.canvasMenu, '.configuration-wizard': fixture.wizard,
    '.configuration-open': fixture.wizardToggle,
    '.canvas-sliders': canvas.ownerDocument.createElement('div'),
  }
  const root = { querySelector: selector => elements[selector] ?? fixture.panel }
  let session
  t.after(() => session?.())
  for (const source of ['c=Circle((0,0),1)', 'c=Circle((1,0),2)', 'c=Circle((0,0),1)']) {
    const initial = emptyWorkspace()
    initial.document.source = source
    let saved
    session = startApp(root, { initial, save(state) { saved = state } })
    assertEditorSource(fixture.input, source)
    emit(fixture.elements['.editor-visibility-lines'].children[0].children[0], 'contextmenu')
    const field = name => fixture.popupElements[`.attributes-${name}`]
    assert.equal(field('opacity').disabled, true)
    emit(field('color-boundary'), 'click')
    assert.equal(field('opacity').disabled, false)
    session.flush()
    assert.equal(saved.attributes.named.get('c').fillColor, 'boundary')
    emit(field('color-none'), 'click')
    assert.equal(field('opacity').disabled, true)
    session.flush()
    assert.equal(saved.attributes.named.get('c').fillColor, 'none')
    session()
    session = undefined
    assert.equal(browser.frames.size, 0)
  }
})

test('row circles toggle drawing and picking independently without disabling definitions', t => {
  const browser = browserFixture(t)
  const { canvas, calls } = canvasFixture()
  const { panel, input, elements } = editorFixture('p=(1,0)\nq=p\nc=Graph("x^2+y^2=1")\np.x\nmissing\n')
  canvas.ownerDocument = panel.ownerDocument
  const dispose = startApp({ querySelector: selector => selector === 'canvas' ? canvas : selector === '.object-attributes' ? panel.popup : selector === '.toolbar' ? panel.toolbar : selector === '.number-input' ? panel.numberInput : selector === '.axes-toggle' ? panel.axesToggle : panel })
  const rows = () => elements['.editor-visibility-lines'].children
  const button = row => rows()[row - 1].children[0]
  const selected = () => elements['.editor-highlight-lines'].children.flatMap((row, index) => row.classList.contains('is-selected') ? [index + 1] : [])
  const clickCanvas = () => {
    emit(canvas, 'pointerdown', { button: 0, pointerId: 1, clientX: 560, clientY: 320 })
    emit(canvas, 'pointerup', { button: 0, pointerId: 1, clientX: 560, clientY: 320 })
  }
  const redraw = () => { calls.length = 0; browser.flush() }
  assert.deepEqual(rows().map(row => row.children.length), [1, 1, 1, 0, 0, 0])
  assert.equal(button(1).attributes['aria-pressed'], 'true')
  assert.equal(button(1).attributes['aria-label'], 'Show geometry on line 1')
  canvas.getContext().isPointInPath = () => true
  canvas.getContext().isPointInStroke = () => true
  clickCanvas()
  assert.deepEqual(selected(), [2])

  emit(button(1), 'click')
  assert.equal(button(1).attributes['aria-pressed'], 'false')
  assert.deepEqual(selected(), [2])
  redraw()
  assert.equal(calls.filter(([name, , , radius]) => name === 'arc' && radius === 4).length, 1)
  assert.deepEqual(calls.filter(([name]) => name === 'strokeText').map(([, label]) => label), ['q'])
  clickCanvas()
  assert.deepEqual(selected(), [2])
  emit(button(2), 'click')
  redraw()
  assert.ok(!calls.some(([name]) => name === 'arc'))
  clickCanvas()
  assert.deepEqual(selected(), [3])
  emit(button(3), 'click')
  redraw()
  assert.ok(!calls.some(([name]) => name === 'ellipse'))
  assert.ok(!calls.some(([name]) => name === 'strokeText'))
  clickCanvas()
  assert.deepEqual(selected(), [])
  assert.equal(elements['.editor-result-lines'].children[3].children[0].textContent, '≈ 1')

  elements['.editor-input-scroll'].scrollTop = 24
  emit(elements['.editor-input-scroll'], 'scroll')
  assert.equal(elements['.editor-visibility-lines'].style.transform, 'translateY(-24px)')
  const detachedButton = button(1)
  input.value = input.value.replace('missing', '2+2')
  emit(input, 'input')
  assert.equal(button(1).attributes['aria-pressed'], 'false')
  redraw()
  assert.ok(!calls.some(([name]) => name === 'arc' || name === 'ellipse'))
  emit(detachedButton, 'click')
  assert.equal(browser.frames.size, 0)
  emit(button(1), 'click')
  assert.equal(button(1).attributes['aria-pressed'], 'true')
  redraw()
  assert.equal(calls.filter(([name, , , radius]) => name === 'arc' && radius === 4).length, 1)
  input.value = input.value.replace('q=p', 'q=(2,0)')
  emit(input, 'input')
  assert.equal(button(2).attributes['aria-pressed'], 'false')
  assert.equal(button(3).attributes['aria-pressed'], 'false')
  dispose()
  emit(button(1), 'click')
  assert.equal(browser.frames.size, 0)
})

test('hidden geometry keeps its visibility through temporary dependency errors in source edits', t => {
  const app = pointApp(t, 'r=1\nw=Circle((0,0),r)\nP=Point(w)')
  const button = row => app.elements['.editor-visibility-lines'].children[row - 1].children[0]
  emit(button(2), 'click')
  emit(button(3), 'click')
  app.edit('r=-1\nw=Circle((0,0),r)\nP=Point(w)')
  assert.equal(button(2), undefined)
  assert.equal(button(3), undefined)
  app.edit('r=2\nw=Circle((0,0),r)\nP=Point(w)')
  assert.equal(button(2).attributes['aria-pressed'], 'false')
  assert.equal(button(3).attributes['aria-pressed'], 'false')
  assert.deepEqual(app.dots(), [])
  assert.ok(!app.calls.some(([name]) => name === 'ellipse'))
  app.undo()
  app.undo(true)
  assert.equal(button(2).attributes['aria-pressed'], 'false')
  assert.equal(button(3).attributes['aria-pressed'], 'false')
})

test('app connects equation input to rendering and detaches on disposal', t => {
  const browser = browserFixture(t)
  const { canvas, calls } = canvasFixture()
  const { panel, input, errors, elements } = editorFixture('Graph("x+y=3")')
  const attributes = input.attributes
  const root = { querySelector: selector => selector === 'canvas' ? canvas : selector === '.object-attributes' ? panel.popup : selector === '.toolbar' ? panel.toolbar : selector === '.number-input' ? panel.numberInput : selector === '.axes-toggle' ? panel.axesToggle : panel }
  canvas.ownerDocument = panel.ownerDocument
  const dispose = startApp(root)
  assert.equal(browser.frames.size, 1)
  browser.flush()
  assert.ok(calls.some(([name]) => name === 'stroke'))

  input.value = 'Graph("y=x^2")\ninvalid'
  emit(input, 'input')
  assert.equal(attributes['aria-invalid'], 'true')
  assert.equal(errors.textContent, "Row 2: Value error: Undefined variable 'invalid'.")
  browser.flush()
  assert.ok(calls.some(([name]) => name === 'quadraticCurveTo'))

  calls.length = 0
  input.value = 'a = 1/0\nGraph("x^2+y^2=1")\nb = a+1'
  emit(input, 'input')
  assert.equal(errors.textContent, "Row 1: Value error: Undefined.\nRow 3: Value error: Variable 'a' is unavailable because its definition failed.")
  browser.flush()
  assert.ok(calls.some(([name]) => name === 'ellipse'))

  calls.length = 0
  input.value = 'c=Graph("x^2+y^2=1")'
  emit(input, 'input')
  browser.flush()
  assert.equal(errors.textContent, '')
  assert.ok(calls.some(([name]) => name === 'ellipse'))

  input.value = 'a=2\n\na+sqrt(9)\n1/0'
  input.selectionEnd = input.value.indexOf('a+sqrt') + 2
  emit(input, 'input')
  assert.equal(elements['.editor-line-numbers'].children.length, 5)
  assert.equal(elements['.editor-line-numbers'].children[3].dataset.error, 'Undefined.')
  assert.equal(elements['.editor-result-lines'].children[0].children[0].textContent, '≈ 2')
  assert.equal(elements['.editor-result-lines'].children[2].children[0].textContent, '≈ 5')
  assert.equal(elements['.editor-result-lines'].children[3].children.length, 0)
  assert.equal(elements['.editor-position'].textContent, 'Ln 3, Col 3')
  elements['.editor-input-scroll'].scrollTop = 48
  emit(elements['.editor-input-scroll'], 'scroll')
  assert.equal(elements['.editor-line-numbers'].style.transform, 'translateY(-48px)')
  assert.equal(elements['.editor-result-lines'].style.transform, 'translateY(-48px)')
  emit(elements['.editor-toggle'], 'click')
  assert.equal(elements['.editor-content'].hidden, true)
  assert.equal(elements['.editor-toggle'].attributes['aria-expanded'], 'false')
  emit(elements['.editor-toggle'], 'click')
  assert.equal(elements['.editor-content'].hidden, false)
  assertEditorSource(input, 'a=2\n\na+sqrt(9)\n1/0')
  assert.equal(input.focused, true)

  input.value = ''
  emit(input, 'input')
  assert.equal(errors.textContent, '')
  assert.equal(attributes['aria-invalid'], 'false')
  dispose()
  assert.equal(browser.frames.size, 0)
  input.value = 'bad'
  emit(input, 'input')
  assert.equal(errors.textContent, '')
  assert.equal(browser.frames.size, 0)
})

test('viewport handles CSS resize, DPR changes, coalescing, and cleanup', t => {
  const browser = browserFixture(t)
  const { canvas, calls } = canvasFixture()
  const viewport = createViewport(canvas, () => [])
  viewport.invalidate()
  viewport.invalidate()
  assert.equal(browser.frames.size, 1)
  browser.flush()
  assert.equal(canvas.width, 1600)
  assert.equal(canvas.height, 1200)
  assert.deepEqual(calls[0], ['setTransform', 2, 0, 0, 2, 0, 0])

  canvas.rect.width = 500
  browser.observers[0].callback()
  browser.flush()
  assert.equal(canvas.width, 1000)
  browser.window.devicePixelRatio = 3
  emit(browser.queries[0], 'change')
  browser.flush()
  assert.equal(canvas.width, 1500)
  assert.equal(canvas.height, 1800)
  assert.equal(browser.queries.length, 2)
  viewport.dispose()
  assert.equal(browser.observers[0].disconnected, true)
  assert.equal(browser.frames.size, 0)
  emit(browser.window, 'resize')
  emit(browser.queries[1], 'change')
  emit(canvas, 'wheel', { clientX: 200, clientY: 100, deltaY: 100, deltaMode: 0 })
  assert.equal(browser.frames.size, 0)
})

test('canvas resizing keeps the previous image until its replacement frame and skips unchanged bitmap resets', t => {
  const browser = browserFixture(t)
  const { canvas } = canvasFixture()
  let painted = false, resets = 0
  let width = 0, height = 0
  Object.defineProperties(canvas, {
    width: { get: () => width, set(value) { width = value; painted = false; resets++ } },
    height: { get: () => height, set(value) { height = value; painted = false; resets++ } },
  })
  canvas.getContext().fill = () => { painted = true }
  const viewport = createViewport(canvas, () => [{ row: 1, equation: { kind: 'point', point: { x: 1, y: 1 } } }])
  assert.equal(resets, 0, 'startup sizing waits for the first draw')
  browser.flush()
  assert.equal(painted, true)
  assert.equal(resets, 2)

  canvas.rect.width = 700
  browser.observers[0].callback()
  canvas.rect.width = 600
  browser.observers[0].callback()
  emit(browser.window, 'resize')
  assert.equal(browser.frames.size, 1, 'resize notifications share one frame')
  assert.equal(painted, true, 'the current image survives until the next draw')
  assert.equal(resets, 2)
  browser.flush()
  assert.equal(canvas.width, 1200)
  assert.equal(resets, 3, 'only the changed dimension resets the bitmap')
  assert.equal(painted, true, 'the replacement image is drawn in the resizing frame')

  browser.observers[0].callback()
  viewport.invalidate()
  browser.flush()
  assert.equal(resets, 3, 'unchanged dimensions never reset the bitmap')
  browser.window.devicePixelRatio = 3
  emit(browser.queries[0], 'change')
  assert.equal(painted, true, 'DPR changes also retain the current image until drawing')
  browser.flush()
  assert.deepEqual([canvas.width, canvas.height], [1800, 1800])
  assert.equal(painted, true)

  canvas.rect.width = 500
  browser.observers[0].callback()
  viewport.dispose()
  browser.flush()
  assert.equal(canvas.width, 1800, 'disposal cancels a pending bitmap resize')
  assert.equal(painted, true)
})

test('interaction preserves pan and zoom behavior and releases pointer capture on cleanup', () => {
  const { canvas, classes, captured } = canvasFixture()
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  let draws = 0
  const dispose = bindInteraction(canvas, view, () => draws++)
  emit(canvas, 'pointerdown', { button: 0, pointerId: 1, clientX: 100, clientY: 100 })
  emit(canvas, 'pointermove', { pointerId: 1, clientX: 160, clientY: 130 })
  assert.deepEqual(view.center, { x: -1, y: 0.5 })
  assert.ok(classes.has('dragging'))
  // Zoom at the view center must keep the world center fixed.
  emit(canvas, 'wheel', { clientX: 500, clientY: 320, deltaY: -100, deltaMode: 0 })
  assert.ok(view.scale > 60)
  assert.deepEqual(view.center, { x: -1, y: 0.5 })
  assert.equal(draws, 2)
  dispose()
  assert.equal(captured.size, 0)
  assert.equal(classes.size, 0)
  emit(canvas, 'pointermove', { pointerId: 1, clientX: 220, clientY: 150 })
  assert.equal(draws, 3)
  assert.deepEqual(view.center, { x: 0, y: 0 })
  assert.equal(view.scale, 60)
})

test('hovering visible points and curves changes the cursor, while panning and leaving clear it', t => {
  const browser = browserFixture(t)
  const { canvas, classes } = canvasFixture()
  const { panel, input, elements } = editorFixture('p=(1,0)\nGraph("x=0")')
  canvas.ownerDocument = panel.ownerDocument
  const dispose = startApp({ querySelector: selector => selector === 'canvas' ? canvas : selector === '.object-attributes' ? panel.popup : selector === '.toolbar' ? panel.toolbar : selector === '.number-input' ? panel.numberInput : selector === '.axes-toggle' ? panel.axesToggle : panel })
  const ctx = canvas.getContext()
  let arc
  ctx.arc = (...args) => { arc = args }
  ctx.isPointInPath = (x, y) => Math.hypot(x - arc[0], y - arc[1]) <= arc[2]
  ctx.isPointInStroke = x => Math.abs(x - 400) <= 6
  const pointer = (type, x) => emit(canvas, type, { button: 0, pointerId: 1, clientX: x, clientY: 320 })
  const hovering = () => classes.has('hovering')
  const move = x => { pointer('pointermove', x); browser.flush() }

  move(560)
  assert.equal(hovering(), true)
  move(600)
  assert.equal(hovering(), false)
  move(505)
  assert.equal(hovering(), true)
  move(507)
  assert.equal(hovering(), false)
  move(560)
  emit(elements['.editor-visibility-lines'].children[0].children[0], 'click')
  browser.flush()
  assert.equal(hovering(), false)
  move(500)
  assert.equal(hovering(), true)
  pointer('pointerdown', 500)
  assert.equal(hovering(), false)
  move(560)
  assert.equal(hovering(), false)
  pointer('pointerup', 560)
  move(500)
  assert.equal(hovering(), true)
  emit(canvas, 'pointerleave')
  assert.equal(hovering(), false)
  move(500)
  input.value = ''
  emit(input, 'input')
  browser.flush()
  assert.equal(hovering(), false)
  input.value = 'Graph("x=0")'
  emit(input, 'input')
  browser.flush()
  assert.equal(hovering(), true)
  dispose()
  assert.equal(hovering(), false)
  move(500)
  assert.equal(hovering(), false)
  assert.equal(browser.frames.size, 0)
})

test('canvas selections map to source rows, replace prior highlights, and clear after edits', t => {
  browserFixture(t)
  const { canvas } = canvasFixture()
  const { panel, input, elements } = editorFixture('a=2\n\nc=Graph("x=0")\nmissing\nGraph("y=0")\nh=c')
  const root = { querySelector: selector => selector === 'canvas' ? canvas : selector === '.object-attributes' ? panel.popup : selector === '.toolbar' ? panel.toolbar : selector === '.number-input' ? panel.numberInput : selector === '.axes-toggle' ? panel.axesToggle : panel }
  canvas.ownerDocument = panel.ownerDocument
  const dispose = startApp(root)
  const selected = () => elements['.editor-highlight-lines'].children.flatMap((row, index) => row.classList.contains('is-selected') ? [index + 1] : [])
  const pick = hits => {
    canvas.getContext().isPointInStroke = () => hits.shift()
    emit(canvas, 'pointerdown', { button: 0, pointerId: 1, clientX: 500, clientY: 320 })
    emit(canvas, 'pointerup', { button: 0, pointerId: 1, clientX: 500, clientY: 320 })
  }
  pick([true, true, true])
  assert.deepEqual(selected(), [6])
  assert.ok(elements['.editor-line-numbers'].children[5].classList.contains('is-selected'))
  pick([false, true, false])
  assert.deepEqual(selected(), [5])
  pick([false, false, false])
  assert.deepEqual(selected(), [])
  pick([true, false, true])
  assert.deepEqual(selected(), [6])
  pick([false, false, true])
  assert.deepEqual(selected(), [3])
  input.value = 'Graph("x=0")'
  emit(input, 'input')
  assert.deepEqual(selected(), [])
  dispose()
})

test('clicks tolerate small pointer jitter, while panning, cancellation, and capture loss do not select', () => {
  const { canvas } = canvasFixture()
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  const clicks = []
  const dispose = bindInteraction(canvas, view, () => {}, point => clicks.push(point))
  const pointer = (type, x, y) => emit(canvas, type, { button: 0, pointerId: 1, clientX: x, clientY: y })
  pointer('pointerdown', 200, 100)
  pointer('pointermove', 202, 101)
  pointer('pointerup', 202, 101)
  assert.deepEqual(clicks, [{ x: 102, y: 81 }])
  assert.deepEqual(view.center, { x: 0, y: 0 })
  pointer('pointerdown', 200, 100)
  pointer('pointermove', 260, 130)
  pointer('pointermove', 200, 100)
  pointer('pointerup', 200, 100)
  assert.equal(clicks.length, 1)
  pointer('pointerdown', 200, 100)
  pointer('pointercancel', 200, 100)
  pointer('pointerdown', 200, 100)
  pointer('lostpointercapture', 200, 100)
  assert.equal(clicks.length, 1)
  dispose()
})

test('point selection highlights its row and glow, takes priority over curves, and clears on edits', t => {
  const browser = browserFixture(t)
  const { canvas, calls } = canvasFixture()
  const { panel, input, elements } = editorFixture('a=(1,0)\nGraph("y=0")\nb=a\na.x')
  canvas.ownerDocument = panel.ownerDocument
  const dispose = startApp({ querySelector: selector => selector === 'canvas' ? canvas : selector === '.object-attributes' ? panel.popup : selector === '.toolbar' ? panel.toolbar : selector === '.number-input' ? panel.numberInput : selector === '.axes-toggle' ? panel.axesToggle : panel })
  const ctx = canvas.getContext()
  let arc
  ctx.arc = (...args) => { arc = args; calls.push(['arc', ...args]) }
  ctx.isPointInPath = (x, y) => Math.hypot(x - arc[0], y - arc[1]) <= arc[2]
  let curveChecks = 0
  ctx.isPointInStroke = () => { curveChecks++; return true }
  const selected = () => elements['.editor-highlight-lines'].children.flatMap((row, index) => row.classList.contains('is-selected') ? [index + 1] : [])
  const click = x => {
    emit(canvas, 'pointerdown', { button: 0, pointerId: 1, clientX: x, clientY: 320 })
    emit(canvas, 'pointerup', { button: 0, pointerId: 1, clientX: x, clientY: 320 })
  }
  browser.flush()
  assert.ok(calls.some(([name, x, y, radius]) => name === 'arc' && x === 460 && y === 300 && radius === 4))
  assert.ok(calls.some(([name]) => name === 'fill'))
  assert.equal(elements['.editor-result-lines'].children[3].children[0].textContent, '≈ 1')
  click(560)
  assert.deepEqual(selected(), [3])
  assert.equal(curveChecks, 0)
  calls.length = 0
  browser.flush()
  assert.ok(calls.some(([name, , , radius]) => name === 'arc' && radius === 12))
  curveChecks = 0
  click(600)
  assert.deepEqual(selected(), [2])
  assert.equal(curveChecks, 1)
  calls.length = 0
  browser.flush()
  assert.ok(!calls.some(([name, , , radius]) => name === 'arc' && radius === 12))
  click(560)
  input.value = 'a=(1,0)'
  emit(input, 'input')
  assert.deepEqual(selected(), [])
  calls.length = 0
  browser.flush()
  assert.ok(!calls.some(([name, , , radius]) => name === 'arc' && radius === 12))
  // A drag starting on a free point updates its source without panning.
  emit(canvas, 'pointerdown', { button: 0, pointerId: 1, clientX: 560, clientY: 320 })
  emit(canvas, 'pointermove', { pointerId: 1, clientX: 620, clientY: 320 })
  emit(canvas, 'pointerup', { pointerId: 1, clientX: 620, clientY: 320 })
  calls.length = 0
  browser.flush()
  assert.ok(calls.some(([name, x, y, radius]) => name === 'arc' && x === 520 && y === 300 && radius === 4))
  assertEditorSource(input, 'a=(2,0)')
  dispose()
})

test('history shortcuts respect composition and keyboard events already handled by controls', t => {
  const app = pointApp(t, 'a=1')
  app.edit('a=2')
  const doc = app.input.ownerDocument
  const composing = Object.assign(new Event('keydown', { cancelable: true }), { key: 'z', ctrlKey: true, isComposing: true })
  doc.dispatchEvent(composing)
  assert.equal(composing.defaultPrevented, false)
  assertEditorSource(app.input, 'a=2')

  const handled = Object.assign(new Event('keydown', { cancelable: true }), { key: 'z', ctrlKey: true })
  handled.preventDefault()
  doc.dispatchEvent(handled)
  assertEditorSource(app.input, 'a=2')

  app.undo()
  assertEditorSource(app.input, 'a=1')
  app.undo(true)
  assertEditorSource(app.input, 'a=2')
})

test('editor distinguishes syntax and value diagnostics and clears markers after correction', t => {
  browserFixture(t)
  const { canvas } = canvasFixture()
  const { panel, input, errors, elements } = editorFixture('a=2+\nb=a+1\nGraph("x+=0")\n1/0\n7')
  canvas.ownerDocument = panel.ownerDocument
  const dispose = startApp({ querySelector: selector => selector === 'canvas' ? canvas : selector === '.object-attributes' ? panel.popup : selector === '.toolbar' ? panel.toolbar : selector === '.number-input' ? panel.numberInput : selector === '.axes-toggle' ? panel.axesToggle : panel })
  const numbers = elements['.editor-line-numbers']
  for (const [row, kind] of [[1, 'syntax'], [2, 'value'], [3, 'syntax'], [4, 'value']]) {
    const marker = numbers.children[row - 1]
    assert.equal(marker.tag, 'button')
    assert.ok(marker.className.includes(`has-${kind}-error`))
    assert.equal(marker.dataset.errorKind, kind)
    assert.match(marker.attributes['aria-label'], new RegExp(`${kind === 'syntax' ? 'Syntax' : 'Value'} error:`))
  }
  assert.equal(numbers.children[4].tag, 'button')
  assert.equal(numbers.children[4].attributes['aria-label'], 'Select line 5')
  assert.match(errors.textContent, /^Row 1: Syntax error:/)
  assert.match(errors.textContent, /Row 2: Value error:/)

  input.value = 'a=2\nb=a+1\nGraph("x=0")\n1/2\n7'
  emit(input, 'input')
  assert.equal(errors.textContent, '')
  assert.equal(input.attributes['aria-invalid'], 'false')
  for (const marker of numbers.children) {
    assert.equal(marker.tag, 'button')
    assert.equal(marker.dataset.errorKind, undefined)
  }
  dispose()
})

test('list tags show nested values and precision, while extracted geometry has its own visibility', t => {
  const app = pointApp(t, 'a=[1/3,[(2,3)],Graph("x=1")]\n[]\na\nP=a[1][0]\na[2]\na[0]')
  const rows = () => app.elements['.editor-result-lines'].children
  const labels = () => rows().map(row => row.children[0]?.textContent ?? '')
  assert.deepEqual(labels(), ['[0.33,[(2,3)],x = 1]', '[]', '[0.33,[(2,3)],x = 1]', '(2,3)', 'x = 1', '≈ 0.33', ''])
  assert.equal(rows()[0].children[0].title, `[${1 / 3},[(2,3)],x = 1]`)
  assert.deepEqual(app.elements['.editor-visibility-lines'].children.map(row => row.children.length), [0, 0, 0, 1, 1, 0, 0])
  app.edit('a=[1/0]\na[0]\n[]')
  assert.deepEqual(labels(), ['', '', '[]', ''])
  app.edit('a=[2]\na[0]\n[]')
  assert.deepEqual(labels(), ['[2]', '≈ 2', '[]', ''])
})
