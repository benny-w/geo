/* Tests additive selection, construction selection, and right-button rectangles. */
import assert from 'node:assert/strict'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { test } from 'node:test'
import { emit, pointApp, attributeApp } from './helpers/app-fixture.mjs'

const selected = app => app.elements['.editor-highlight-lines'].children.flatMap((row, index) =>
  row.classList.contains('is-selected') ? [index + 1] : [])
function click(app, x, y = 320, modifiers = {}) {
  for (const type of ['pointerdown', 'pointerup']) emit(app.canvas, type, { button: 0, pointerId: 1, clientX: x, clientY: y, ...modifiers })
}
function right(app, type, x, y, modifiers = {}) {
  emit(app.canvas, type, { button: 2, pointerId: 2, clientX: x, clientY: y, ...modifiers })
}

for (const definition of ['P=(0,0)', 'P=Point()', 'P=Point(Line((-2,0),(2,0)))',
  'P=(0,0)\nQ=P', 'P=Point(Line((-2,0),(2,0)))\nQ=P']) {
  test(`draggable points beat later fixed points for clicks and drags: ${definition}`, t => {
    const source = `${definition}\nF=(0+0,0)\nG=F`
    const app = pointApp(t, source)
    const row = definition.split('\n').length
    for (const x of [500, 515]) {
      click(app, x)
      assert.deepEqual(selected(app), [row], 'the later draggable alias wins even within point padding')
      click(app, x, 320, { shiftKey: true })
      assert.deepEqual(selected(app), [], 'modifier clicks toggle the same winning point')
    }
    app.drag(500, 560)
    assert.deepEqual(selected(app), [row], 'drag starts use the same priority as clicks')
    assert.deepEqual(app.dots(), [
      ...Array.from({ length: row }, () => [460, 300]), [400, 300], [400, 300],
    ], 'the original editable definition moves while fixed points stay put')
    app.undo()
    assertEditorSource(app.input, source)
    assert.deepEqual(app.dots(), Array.from({ length: row + 2 }, () => [400, 300]))
  })
}

test('draggable point padding beats a fixed point center, within tolerance', t => {
  const app = pointApp(t, 'P=(0.2,0)\nF=(0+0,0)')
  click(app, 500)
  assert.deepEqual(selected(app), [1])
  click(app, 495)
  assert.deepEqual(selected(app), [2], 'fixed points win when the draggable point is out of reach')
})

test('fixed points stay selectable when a coincident draggable point is hidden', t => {
  const app = attributeApp(t, 'P=(0,0)\nF=(0+0,0)\nG=F')
  emit(app.button(1), 'click')
  click(app, 500)
  assert.deepEqual(selected(app), [3], 'later fixed definitions still break ties')
  app.drag(500, 560)
  assert.deepEqual(app.dots(), [[400, 300], [400, 300]], 'fixed-point drags do not pan')
})

for (const definition of ['(0,0)', 'Point()', 'Point(Line((0,0),(1,0)))']) {
  for (const finish of ['pointerup', 'pointercancel']) {
    test(`dragging a selected ${definition} preserves editor scrolling through ${finish}`, t => {
      const app = pointApp(t, `A=${definition}\nB=(4,0)\n${'// annotation\n'.repeat(30)}A.x`)
      const scroller = app.elements['.editor-input-scroll']
      // Supply row heights for both the initial rows and rows rebuilt during dragging.
      const doc = app.input.ownerDocument
      const createElement = doc.createElement
      doc.createElement = tag => Object.assign(createElement(tag), { offsetHeight: 24 })
      app.elements['.editor-line-numbers'].children[0].offsetHeight = 24
      scroller.scrollTop = 480
      click(app, 500)
      assert.equal(scroller.scrollTop, 0, 'selecting a new point reveals its definition')

      scroller.scrollTop = 480
      scroller.scrollLeft = 35
      emit(scroller, 'scroll')
      app.pointer('pointerdown', 500)
      assert.equal(scroller.scrollTop, 480)
      for (const x of [560, 620]) {
        app.pointer('pointermove', x)
        assert.equal(scroller.scrollTop, 480, 'drag updates preserve the annotation in view')
        assert.equal(scroller.scrollLeft, 35)
        assert.deepEqual(selected(app), [1])
      }
      app.pointer(finish, 620)
      assert.equal(scroller.scrollTop, 480)
      assert.equal(scroller.scrollLeft, 35)
      assert.deepEqual(selected(app), [1])
      assert.equal(app.elements['.editor-result-lines'].children.at(-2).textContent,
        finish === 'pointerup' ? '≈ 2' : '≈ 0', 'annotations follow the drag or rollback')

      click(app, 740)
      assert.equal(scroller.scrollTop, 24, 'selecting another point still reveals its definition')
      assert.deepEqual(selected(app), [2])
    })
  }
}

for (const modifier of ['ctrlKey', 'metaKey']) {
  test(`${modifier}+A selects visible canvas objects for deletion as one undo step`, t => {
    const source = 'A=(0,0)\nB=(2,0)\nQ=A\ng=Line(A,B)\nc=Circle(A,2)\np=Polygon(A,B,(0,2))\ns=Slider(0,10)\nH=(3,1)\nF=(100,100)\nn=2\nbad=missing'
    const app = attributeApp(t, source)
    emit(app.button(8), 'click')
    click(app, 500)
    const shortcut = Object.assign(new Event('keydown', { cancelable: true }), { key: 'a', [modifier]: true })
    app.input.ownerDocument.dispatchEvent(shortcut)
    assert.equal(shortcut.defaultPrevented, true)
    assert.deepEqual(selected(app), [1, 2, 3, 4, 5, 6, 7, 9])
    assertEditorSource(app.input, source)
    emit(app.input.ownerDocument, 'keydown', { key: 'Delete' })
    assertEditorSource(app.input, 'H=(3,1)\nn=2\nbad=missing')
    app.undo()
    assertEditorSource(app.input, source)
    assert.equal(app.button(8).attributes['aria-pressed'], 'false')
  })

  test(`${modifier}+A leaves native selection intact outside the canvas`, t => {
    const source = 'A=(0,0)\nB=(2,0)\ns=Slider(0,10)'
    const app = attributeApp(t, source)
    const doc = app.input.ownerDocument
    for (const focused of [
      ...Object.values(app.tools), app.toolbar, app.panel, app.elements['.editor-toggle'],
      app.elements['.editor-line-numbers'],
      app.popup, app.field('label'), app.field('size'),
      doc.createElement('textarea'), doc.createElement('input'),
      Object.assign(doc.createElement('div'), { isContentEditable: true }), null,
    ]) {
      click(app, 500)
      if (focused && app.popup.contains(focused)) app.open(1)
      doc.activeElement = focused
      const event = Object.assign(new Event('keydown', { cancelable: true }), { key: 'a', [modifier]: true })
      doc.dispatchEvent(event)
      assert.equal(event.defaultPrevented, false)
      assert.deepEqual(selected(app), [1])
      assert.equal(doc.activeElement, focused)
      assertEditorSource(app.input, source)
    }
  })
}

test('select-all respects focus, composition, handled events, and disposal', t => {
  const app = pointApp(t, 'A=(0,0)\nB=(2,0)')
  click(app, 500)
  const doc = app.input.ownerDocument
  doc.activeElement = app.input
  for (const modifier of ['ctrlKey', 'metaKey']) {
    for (const end of [0, app.input.value.length]) {
      app.input.selectionStart = 0
      app.input.selectionEnd = end
      const event = Object.assign(new Event('keydown', { cancelable: true }), { key: 'a', [modifier]: true })
      doc.dispatchEvent(event)
      assert.equal(event.defaultPrevented, false)
      assert.deepEqual(selected(app), [1])
      assert.equal(doc.activeElement, app.input)
    }
  }
  doc.activeElement = app.tools.pointer
  for (const properties of [{ isComposing: true }, { altKey: true, shiftKey: true }]) {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key: 'a', ctrlKey: true, ...properties })
    doc.dispatchEvent(event)
    assert.equal(event.defaultPrevented, false)
    assert.deepEqual(selected(app), [1])
  }
  // An incomplete selection is cleared when activating the Angle tool.
  const shortcut = Object.assign(new Event('keydown', { cancelable: true }), { key: 'a' })
  doc.dispatchEvent(shortcut)
  assert.equal(shortcut.defaultPrevented, true)
  assert.equal(app.tools.angle.attributes['aria-pressed'], 'true')
  assert.deepEqual(selected(app), [])
  const handled = Object.assign(new Event('keydown', { cancelable: true }), { key: 'a', ctrlKey: true })
  handled.preventDefault()
  doc.dispatchEvent(handled)
  assert.deepEqual(selected(app), [])
  app.dispose()
  const event = Object.assign(new Event('keydown', { cancelable: true }), { key: 'a', ctrlKey: true })
  doc.dispatchEvent(event)
  assert.equal(event.defaultPrevented, false)
})

test('select-all cancels an unfinished construction before choosing the remaining objects', t => {
  const app = pointApp(t, 'P=(0,0)\nQ=(2,0)')
  emit(app.tools.line, 'click')
  click(app, 560, 200)
  assertEditorSource(app.input, 'P=(0,0)\nQ=(2,0)\nA = (1, 2)')
  app.input.ownerDocument.activeElement = app.canvas
  emit(app.input.ownerDocument, 'keydown', { key: 'a', ctrlKey: true })
  assertEditorSource(app.input, 'P=(0,0)\nQ=(2,0)')
  assert.deepEqual(selected(app), [1, 2])
  app.undo(true)
  assertEditorSource(app.input, 'P=(0,0)\nQ=(2,0)')
})

test('select-all rolls back an active point drag and releases pointer capture', t => {
  const app = pointApp(t, 'A=(0,0)\nB=(2,0)')
  app.pointer('pointerdown', 500)
  app.pointer('pointermove', 560)
  assertEditorSource(app.input, 'A=(1,0)\nB=(2,0)')
  emit(app.input.ownerDocument, 'keydown', { key: 'a', ctrlKey: true })
  assertEditorSource(app.input, 'A=(0,0)\nB=(2,0)')
  assert.deepEqual(selected(app), [1, 2])
  assert.equal(app.captured.size, 0)
  app.pointer('pointerup', 560)
  assert.deepEqual(selected(app), [1, 2])
})

test('points can be selected and dragged from the expanded hit area', t => {
  const app = pointApp(t, 'A=(0,0)\nB=(2,0)')
  click(app, 517)
  assert.deepEqual(selected(app), [])
  click(app, 515)
  assert.deepEqual(selected(app), [1])
  click(app, 635, 320, { shiftKey: true })
  assert.deepEqual(selected(app), [1, 2])
  app.drag(515, 575)
  assertEditorSource(app.input, 'A=(1,0)\nB=(3,0)')
  assert.deepEqual(app.dots(), [[460, 300], [580, 300]])
  app.undo()
  assertEditorSource(app.input, 'A=(0,0)\nB=(2,0)')
})

test('angle markers inside point padding select the angle and do not drag its vertex', t => {
  const source = 'A=(0,0)\na=Angle((0,-2),A,(-2,0))'
  const app = pointApp(t, source)
  const ctx = app.canvas.getContext(), arc = ctx.arc
  let circle, vertices = []
  ctx.beginPath = () => { circle = undefined; vertices = [] }
  ctx.arc = (...args) => { circle = args; arc(...args) }
  ctx.moveTo = ctx.lineTo = (x, y) => vertices.push([x, y])
  ctx.isPointInPath = (x, y) => {
    if (circle) return Math.hypot(x - circle[0], y - circle[1]) <= circle[2]
    let inside = false
    for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
      const [a, b] = vertices[i], [c, d] = vertices[j]
      if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) inside = !inside
    }
    return inside
  }
  click(app, 492, 328)
  assert.deepEqual(selected(app), [2])
  app.pointer('pointerdown', 492, 328)
  app.pointer('pointermove', 552, 328)
  app.pointer('pointerup', 552, 328)
  assertEditorSource(app.input, source)
  assert.deepEqual(app.dots(), [[460, 300]], 'dragging the immovable angle pans instead of moving its vertex')
  app.undo()
  click(app, 500)
  assert.deepEqual(selected(app), [1], 'the vertex remains selectable directly')
})

test('modifier clicks toggle points and multi-selection drags free points together while allowing panning', t => {
  const source = 'A=(0,0)\nB=(2,0)\nC=(3,1)'
  const app = pointApp(t, source)
  click(app, 500)
  click(app, 620, 320, { shiftKey: true })
  assert.deepEqual(selected(app), [1, 2])
  app.drag(500, 560, 380)
  const moved = 'A=(1,-1)\nB=(3,-1)\nC=(3,1)'
  assertEditorSource(app.input, moved)
  assert.deepEqual(app.dots(), [[460, 360], [580, 360], [580, 240]])
  assert.deepEqual(selected(app), [1, 2])
  app.drag(800, 860)
  assert.deepEqual(app.dots(), [[520, 360], [640, 360], [640, 240]])
  assert.deepEqual(selected(app), [1, 2])
  app.drag(860, 800)
  click(app, 680, 260, { ctrlKey: true })
  assert.deepEqual(selected(app), [1, 2, 3])
  click(app, 680, 380, { metaKey: true })
  assert.deepEqual(selected(app), [1, 3])
  emit(app.input.ownerDocument, 'keydown', { key: 'Delete' })
  assertEditorSource(app.input, 'B=(3,-1)')
  app.undo()
  assertEditorSource(app.input, moved)
})

test('right-drag selects visible points and crossing curves in either direction, supports adding, and suppresses context menus', t => {
  const app = attributeApp(t, 'A=(0,0)\nB=(2,0)\nC=(3,1)\nD=(0,0)\ng=Graph("y=0")')
  emit(app.button(4), 'click')
  right(app, 'pointerdown', 630, 340)
  right(app, 'pointermove', 490, 300)
  app.calls.length = 0
  app.browser.flush()
  assert.ok(app.calls.some(([name, x, y, width, height]) => name === 'strokeRect' && x === 390 && y === 280 && width === 140 && height === 40))
  right(app, 'pointerup', 490, 300)
  assert.deepEqual(selected(app), [1, 2, 5])
  assert.equal(app.captured.size, 0)
  const menu = new Event('contextmenu', { cancelable: true })
  app.canvas.dispatchEvent(menu)
  assert.equal(menu.defaultPrevented, true)
  right(app, 'pointerdown', 670, 250, { shiftKey: true })
  right(app, 'pointermove', 690, 270)
  right(app, 'pointerup', 690, 270)
  assert.deepEqual(selected(app), [1, 2, 3, 5])
  assertEditorSource(app.input, 'A=(0,0)\nB=(2,0)\nC=(3,1)\nD=(0,0)\ng=Graph("y=0")')
})

for (const finish of ['pointercancel', 'lostpointercapture', 'Escape']) {
  test(`rectangle selection clears on ${finish} without replacing the prior selection`, t => {
    const app = pointApp(t, 'A=(0,0)\nB=(2,0)')
    click(app, 500)
    right(app, 'pointerdown', 490, 300)
    right(app, 'pointermove', 640, 340)
    if (finish === 'Escape') emit(app.canvas, 'keydown', { key: 'Escape' })
    else right(app, finish, 640, 340)
    assert.deepEqual(selected(app), [1])
    assert.equal(app.captured.size, 0)
    app.calls.length = 0
    app.browser.flush()
    assert.ok(!app.calls.some(([name]) => name === 'strokeRect'))
  })
}

for (const reverse of [false, true]) {
  test(`right-drag selects the reported polygon with its vertices in ${reverse ? 'reverse' : 'forward'} direction`, t => {
    const source = 'A = (-3.236, 3.361)\nB = (-3.762, -2.059)\nC = (3.161, -1.981)\nc, a, b, t = Polygon(A, B, C)'
    const app = pointApp(t, source)
    const from = reverse ? [710, 460] : [260, 100]
    const to = reverse ? [260, 100] : [710, 460]
    right(app, 'pointerdown', ...from)
    right(app, 'pointermove', ...to)
    right(app, 'pointerup', ...to)
    assert.deepEqual(selected(app), [1, 2, 3, 4])
    // A shared vertex moves once even though both the point and polygon are selected.
    app.pointer('pointerdown', 305.84, 118.34)
    app.pointer('pointermove', 365.84, 58.34)
    app.pointer('pointerup', 365.84, 58.34)
    assertEditorSource(app.input, 'A = (-2.236,4.361)\nB = (-2.762,-1.059)\nC = (4.161,-0.981)\nc, a, b, t = Polygon(A, B, C)')
    app.undo()
    assertEditorSource(app.input, source)
  })
}

test('right-drag selects overlapping region and curve aliases, excludes hidden objects, and supports additive selection and undo', t => {
  const source = 'A=(3,3)\np=Polygon((-2,-2),(2,-2),(0,2))\nr=p[3]\ng=Graph("y=0")\nh=g\ns=Segment((-2,0),(2,0))\nn=2'
  const app = attributeApp(t, source)
  emit(app.button(5), 'click')
  // Entirely inside the polygon: no vertex or polygon edge lies in this box.
  right(app, 'pointerdown', 490, 310)
  right(app, 'pointermove', 510, 330)
  right(app, 'pointerup', 510, 330)
  assert.deepEqual(selected(app), [2, 3, 4, 6])
  right(app, 'pointerdown', 670, 130, { ctrlKey: true })
  right(app, 'pointermove', 690, 150)
  right(app, 'pointerup', 690, 150)
  assert.deepEqual(selected(app), [1, 2, 3, 4, 6])
  emit(app.input.ownerDocument, 'keydown', { key: 'Delete' })
  assertEditorSource(app.input, 'h=g\nn=2')
  app.undo()
  assertEditorSource(app.input, source)
  assert.equal(app.button(5).attributes['aria-pressed'], 'false')
})

test('line completion selects only new endpoints and the line, allowing group deletion', t => {
  const app = pointApp(t, 'P=(0,0)')
  emit(app.tools.line, 'click')
  click(app, 500)
  click(app, 620, 200)
  assert.deepEqual(selected(app), [2, 3])
  assertEditorSource(app.input, 'P=(0,0)\nA = (2, 2)\na = Line(P, A)')
  emit(app.input.ownerDocument, 'keydown', { key: 'Backspace' })
  assertEditorSource(app.input, 'P=(0,0)')
  app.undo()
  assertEditorSource(app.input, 'P=(0,0)\nA = (2, 2)\na = Line(P, A)')
})

test('a slider can replace a multi-selection and still permits shared appearance edits', t => {
  const app = attributeApp(t, 'A=(0,0)\nB=(2,0)\ns=Slider(0,10)')
  click(app, 500)
  click(app, 620, 320, { shiftKey: true })
  app.open(1)
  assert.equal(app.popup.hidden, false)
  emit(app.button(1), 'click', { detail: 0 })
  assert.equal(app.button(1).attributes['aria-pressed'], 'false')
  assert.equal(app.button(2).attributes['aria-pressed'], 'false')
  const widget = app.sliderLayer.children[0]
  const thumb = widget.children[1]
  emit(thumb, 'keydown', { key: 'End' })
  assert.equal(thumb.attributes['aria-valuenow'], '10')
  assert.deepEqual(selected(app), [3])
  emit(widget, 'pointerdown', { button: 0, pointerId: 3, clientX: 100, clientY: 100 })
  emit(widget, 'pointermove', { pointerId: 3, clientX: 200, clientY: 100 })
  emit(widget, 'pointerup', { pointerId: 3, clientX: 200, clientY: 100 })
  assertEditorSource(app.input, 'A=(0,0)\nB=(2,0)\ns=Slider(0,10)')
  assert.equal(widget.captured.size, 0)
  click(app, 850, 520)
  assert.deepEqual(selected(app), [])
  app.open(1)
  assert.equal(app.popup.hidden, false)
})

test('rectangle selection follows canvas offsets, pan, zoom, and high-DPI coordinates', t => {
  const app = pointApp(t, 'A=(0,0)\nB=(2,0)\ng=Graph("y=0")\nc=Circle((0,0),1)\np=Polygon(A,B,(0,2))')
  app.drag(800, 860)
  emit(app.canvas, 'wheel', { clientX: 500, clientY: 320, deltaY: -Math.log(2) / 0.001, deltaMode: 0 })
  app.canvas.rect = { left: 40, top: 45, width: 1000, height: 500 }
  emit(app.browser.window, 'resize')
  right(app, 'pointerdown', 650, 285)
  right(app, 'pointermove', 910, 305)
  right(app, 'pointerup', 910, 305)
  assert.deepEqual(selected(app), [1, 2, 3, 4, 5])
  app.browser.flush()
  assert.equal(app.canvas.width, 2000)
})

test('disposing an active rectangle releases capture and cancels its redraw', t => {
  const app = pointApp(t, 'A=(0,0)')
  right(app, 'pointerdown', 490, 300)
  right(app, 'pointermove', 640, 340)
  app.dispose()
  assert.equal(app.captured.size, 0)
  assert.equal(app.browser.frames.size, 0)
})
