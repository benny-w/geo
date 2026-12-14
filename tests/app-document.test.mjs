/* Tests source updates, dragging, stored inputs, annotations, and undo/redo. */
import assert from 'node:assert/strict'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { test } from 'node:test'
import { emit, pointApp } from './helpers/app-fixture.mjs'

test('diagram labels follow point dragging, cancellation, undo, and variable renaming', t => {
  const app = pointApp(t, 'A=Point()\nB=A')
  const labels = () => {
    app.calls.length = 0
    app.browser.flush()
    return app.calls.filter(([name, , , , maxWidth]) => name === 'strokeText' && maxWidth === undefined).map(([, ...label]) => label)
  }
  const initial = labels()
  assert.deepEqual(initial.map(label => label[0]), ['A', 'B'])
  assert.deepEqual(initial, [['A', 404, 296], ['B', 404, 296]])
  const moved = initial.map(([name, x, y]) => [name, x + 60, y])
  app.drag(500, 560)
  assert.deepEqual(labels(), moved)
  app.undo()
  assert.deepEqual(labels(), initial)
  app.undo(true)
  assert.deepEqual(labels(), moved)
  app.drag(560, 620, 320, 'pointercancel')
  assert.deepEqual(labels(), moved)
  app.edit('A=Point()\nC=A')
  assert.deepEqual(labels(), moved.map(([name, x, y]) => [name === 'B' ? 'C' : name, x, y]))
  app.edit('A=Point()\nC=missing')
  assert.deepEqual(labels(), [['A', 464, 296]])
})

test('deleting a selected point removes its row, retains dependents, and supports undo and redo', t => {
  const app = pointApp(t, 'A=Point()\nB=(A.x+1,0)\n(3,0)')
  app.drag(500, 560)
  emit(app.input.ownerDocument, 'keydown', { key: 'Delete' })
  assertEditorSource(app.input, 'B=(A.x+1,0)\n(3,0)')
  assert.match(app.errors.textContent, /Undefined variable 'A'/)
  assert.deepEqual(app.dots(), [[580, 300]])
  app.undo()
  assertEditorSource(app.input, 'A=Point()\nB=(A.x+1,0)\n(3,0)')
  assert.deepEqual(app.dots(), [[460, 300], [520, 300], [580, 300]])
  app.undo(true)
  assertEditorSource(app.input, 'B=(A.x+1,0)\n(3,0)')
})

test('Backspace deletes only the selected alias and leaves editor typing alone', t => {
  const app = pointApp(t, 'A=(0,0)\nB=A')
  app.pointer('pointerdown', 500)
  app.pointer('pointerup', 500)
  app.input.ownerDocument.activeElement = app.input
  emit(app.input.ownerDocument, 'keydown', { key: 'Backspace' })
  assertEditorSource(app.input, 'A=(0,0)\nB=A')
  app.canvas.focus()
  emit(app.input.ownerDocument, 'keydown', { key: 'Backspace', metaKey: true })
  assertEditorSource(app.input, 'A=(0,0)\nB=A')
  emit(app.input.ownerDocument, 'keydown', { key: 'Backspace' })
  assertEditorSource(app.input, 'A=(0,0)')
  emit(app.input.ownerDocument, 'keydown', { key: 'Delete' })
  assertEditorSource(app.input, 'A=(0,0)')
})

test('deleting the top overlapping curve preserves lower curves and shifted visibility in one undo step', t => {
  const source = 'Graph("y=0")\n(2,1)\nGraph("x=0")\n(3,2)'
  const app = pointApp(t, source)
  emit(app.elements['.editor-visibility-lines'].children[3].children[0], 'click')
  app.canvas.getContext().isPointInStroke = () => true
  app.pointer('pointerdown', 500)
  app.pointer('pointerup', 500)
  emit(app.input.ownerDocument, 'keydown', { key: 'Delete' })
  assertEditorSource(app.input, 'Graph("y=0")\n(2,1)\n(3,2)')
  assert.deepEqual(app.dots(), [[520, 240]])
  app.undo()
  assertEditorSource(app.input, source)
  assert.equal(app.elements['.editor-visibility-lines'].children[3].children[0].attributes['aria-pressed'], 'false')
  app.undo(true)
  assertEditorSource(app.input, 'Graph("y=0")\n(2,1)\n(3,2)')
})

test('dragging an alias preserves grab offset, updates dependents, visibility, and grouped undo', t => {
  const app = pointApp(t, '  A = (-1,0)  \nB=A\nC=(A.x+1,A.y)\nA.x\nGraph("x=A.x")')
  const button = app.elements['.editor-visibility-lines'].children[0].children[0]
  emit(button, 'click') // The original stays hidden while its alias is dragged.
  app.input.selectionStart = app.input.selectionEnd = app.input.value.length
  app.elements['.editor-input-scroll'].scrollLeft = 12
  app.pointer('pointerdown', 445) // Five pixels from B: no snapping to the pointer.
  app.pointer('pointermove', 505, 260)
  app.pointer('pointermove', 565, 200)
  app.pointer('pointerup', 565, 200)
  assertEditorSource(app.input, '  A = (1,2)  \nB=A\nC=(A.x+1,A.y)\nA.x\nGraph("x=A.x")')
  assert.equal(app.input.selectionEnd, app.input.value.length)
  assert.equal(app.elements['.editor-input-scroll'].scrollLeft, 12)
  assert.equal(app.elements['.editor-visibility-lines'].children[0].children[0].attributes['aria-pressed'], 'false')
  assert.equal(app.elements['.editor-result-lines'].children[3].children[0].textContent, '≈ 1')
  assert.deepEqual(app.dots(), [[460, 180], [520, 180]])
  assert.ok(app.elements['.editor-highlight-lines'].children[1].classList.contains('is-selected'))
  app.undo()
  assert.match(app.input.value, /A = \(-1,0\)/)
  assert.deepEqual(app.dots(), [[340, 300], [400, 300]])
  app.undo(true)
  assert.match(app.input.value, /A = \(1,2\)/)
  assert.deepEqual(app.dots(), [[460, 180], [520, 180]])
})

test('result tags show dependent geometry, aliases, and graph references, and remove failed results', t => {
  const source = 'A=(1,1)\nc=Circle(A,1)\n(A.x+1,1)\nB=A\nd=c\nGraph("x=A.x")\n2+3\n(2,1)\nCircle((0,0),1)'
  const app = pointApp(t, source)
  const rows = () => app.elements['.editor-result-lines'].children
  const labels = () => rows().map(row => row.children[0]?.textContent ?? '')
  emit(app.elements['.editor-visibility-lines'].children[1].children[0], 'click')
  assert.deepEqual(labels(), ['', '(x-1)^2+(y-1)^2 = 1', '(2,1)', '(1,1)',
    '(x-1)^2+(y-1)^2 = 1', 'x = 1', '≈ 5', '', '', ''])
  assert.equal(rows()[2].children[0].dataset.tooltip, '(2,1)')
  assert.equal(rows()[1].children[0].attributes['aria-label'], 'Line 2 result: (x-1)^2+(y-1)^2 = 1')
  app.edit(source.replace('A=(1,1)', 'A=1/0'))
  assert.deepEqual(labels(), ['', '', '', '', '', '', '≈ 5', '', '', ''])
  app.edit('A=(1/3,0)\nA')
  assert.equal(labels()[1], '(0.33,0)')
  assert.equal(rows()[1].children[0].dataset.tooltip, `(${1 / 3},0)`)
})

test('annotation scroll clearance follows full tag widths, resizing, and source edits', t => {
  const app = pointApp(t, 'A=(1,1)\nCircle(A,1)\n')
  const scroller = app.elements['.editor-input-scroll']
  const size = app.elements['.editor-input-size']
  const tag = app.elements['.editor-result-lines'].children[1].children[0]
  const body = tag.firstElementChild
  const label = body.firstElementChild
  Object.assign(tag, { offsetWidth: 406, clientWidth: 406 })
  body.offsetWidth = 406
  label.offsetWidth = label.clientWidth = label.scrollWidth = 400
  scroller.scrollTop = 24
  scroller.scrollLeft = 60
  emit(scroller, 'scroll')
  assert.equal(size.style.paddingRight, '438px')
  assert.equal(size.textContent, `${app.input.value}\u200b`)
  assert.equal(app.elements['.editor-result-lines'].style.transform, 'translateY(-24px)')
  emit(scroller, 'scroll')
  assert.equal(size.style.paddingRight, '438px')
  assert.equal(scroller.scrollLeft, 60)
  scroller.clientWidth = 200
  app.browser.observers.at(-1).callback()
  assert.equal(size.style.paddingRight, '438px')
  assert.equal(app.elements['.editor-results'].style.width, '200px')
  scroller.scrollLeft = 10
  scroller.scrollTop = 20
  emit(app.elements['.editor-results'], 'wheel', {
    deltaX: 5, deltaY: 7, deltaMode: 0, shiftKey: false, ctrlKey: false,
  })
  assert.equal(scroller.scrollLeft, 15)
  assert.equal(scroller.scrollTop, 27)
  app.edit('Graph("x+y=1")\n')
  assert.equal(size.style.paddingRight, '24px')
  assert.equal(size.textContent, 'Graph("x+y=1")\n\u200b')
  assertEditorSource(app.input, 'Graph("x+y=1")\n')
})

test('annotation placement follows original source rows and horizontal scrolling', t => {
  const app = pointApp(t, `n=2\n\nn+${'1+'.repeat(30)}1`)
  const scroller = app.elements['.editor-input-scroll']
  const size = app.elements['.editor-input-size']
  size.firstChild = {}
  scroller.getBoundingClientRect = () => ({ left: 50 })
  let offset
  app.panel.ownerDocument.createRange = () => ({
    setStart(node, value) { assert.equal(node, size.firstChild); offset = value },
    collapse() {},
    getBoundingClientRect() {
      const lineStart = app.input.value.lastIndexOf('\n', offset - 1) + 1
      return { left: 50 + (offset - lineStart) * 8 - scroller.scrollLeft }
    },
  })
  const resultRow = app.elements['.editor-result-lines'].children[2]
  const tag = resultRow.firstElementChild
  tag.clientWidth = tag.offsetWidth = 120
  const end = app.input.value.split('\n')[2].length * 8
  emit(scroller, 'scroll')
  assert.equal(tag.style.left, `${end + 8}px`)
  assert.equal(resultRow.classList.contains('is-right-clipped'), true)
  scroller.scrollLeft = 280
  emit(scroller, 'scroll')
  assert.equal(tag.style.left, `${end - 280 + 8}px`)
  assert.equal(resultRow.classList.contains('is-right-clipped'), true)
  scroller.scrollLeft = 400
  emit(scroller, 'scroll')
  assert.equal(tag.style.left, '173px')
  assert.equal(resultRow.classList.contains('is-right-clipped'), false)
  scroller.clientWidth = 250
  scroller.scrollLeft = 500
  app.browser.observers.at(-1).callback()
  assert.equal(tag.style.left, '123px')
  assert.equal(resultRow.classList.contains('is-right-clipped'), false)
})

test('annotations stay right-aligned across overlay and native scrollbar changes', t => {
  const app = pointApp(t, 'n=2\nn+1')
  const scroller = app.elements['.editor-input-scroll']
  const size = app.elements['.editor-input-size']
  Object.assign(scroller, { clientWidth: 300, offsetWidth: 300, clientHeight: 500, offsetHeight: 500,
    scrollWidth: 400, scrollHeight: 600 })
  size.firstChild = {}
  scroller.getBoundingClientRect = () => ({ left: 50 })
  app.input.ownerDocument.createRange = () => ({
    setStart() {}, collapse() {},
    getBoundingClientRect: () => ({ left: 210 - scroller.scrollLeft }),
  })
  const row = app.elements['.editor-result-lines'].children[1]
  const tag = row.firstElementChild
  tag.offsetWidth = 120
  const results = app.elements['.editor-results']
  emit(scroller, 'scroll')
  assert.equal(results.style.width, '300px')
  for (const selector of ['.editor-results', '.editor-highlights', '.editor-gutter', '.editor-visibility']) {
    assert.equal(app.elements[selector].style.height, '500px')
  }
  assert.equal(tag.style.left, '173px')
  assert.equal(row.classList.contains('is-right-clipped'), false)
  scroller.scrollLeft = 100
  emit(scroller, 'scroll')
  assert.equal(tag.style.left, '173px')
  assert.equal(row.classList.contains('is-right-clipped'), false)

  // Native scrollbars already reduce the client area.
  Object.assign(scroller, { offsetWidth: 315, offsetHeight: 515 })
  app.browser.observers.at(-1).callback()
  assert.equal(results.style.width, '300px')
  assert.equal(results.style.height, '500px')
  assert.equal(tag.style.left, '173px')

  // The tags keep their position when the scrollbars disappear.
  Object.assign(scroller, { offsetWidth: 300, offsetHeight: 500, scrollWidth: 300, scrollHeight: 500 })
  app.browser.observers.at(-1).callback()
  assert.equal(results.style.width, '300px')
  assert.equal(results.style.height, '500px')
  assertEditorSource(app.input, 'n=2\nn+1')
})

test('row selection uses the full viewport with overlay scrollbars', t => {
  const app = pointApp(t, 'n=2\nn+1\nn+2\nn+3\nn+4\nn+5')
  const scroller = app.elements['.editor-input-scroll']
  Object.assign(scroller, { clientWidth: 300, offsetWidth: 300, clientHeight: 100, offsetHeight: 100,
    scrollWidth: 400, scrollHeight: 168 })
  const numbers = app.elements['.editor-line-numbers'].children
  numbers[0].offsetHeight = 24
  emit(numbers[3], 'click')
  assert.equal(scroller.scrollTop, 0)
  assert.equal(app.elements['.editor-result-lines'].style.transform, 'translateY(0px)')
})

test('dependent point and curve tags follow dragging, cancellation, and history', t => {
  const app = pointApp(t, 'A=Point()\nB=(A.x+1,A.y)\nCircle(A,1)\nLine(A,(0,2))')
  const labels = () => app.elements['.editor-result-lines'].children.map(row => row.children[0]?.textContent ?? '')
  const initial = ['', '(1,0)', 'x^2+y^2 = 1', 'x = 0', '']
  const moved = ['', '(3,1)', '(x-2)^2+(y-1)^2 = 1', 'x+2y = 4', '']
  assert.deepEqual(labels(), initial)
  app.pointer('pointerdown', 500)
  app.pointer('pointermove', 620, 260)
  assert.deepEqual(labels(), moved)
  app.pointer('pointercancel', 620, 260)
  assert.deepEqual(labels(), initial)
  app.drag(500, 620, 260)
  assert.deepEqual(labels(), moved)
  app.undo()
  assert.deepEqual(labels(), initial)
  app.undo(true)
  assert.deepEqual(labels(), moved)
})

test('constrained aliases drag to the mouse projection and retain selection, undo, and rollback', t => {
  const source = 'w=Circle((0,0),1)\nP=Point(w)\nQ=P\nP.y'
  const app = pointApp(t, source)
  const nearDots = expected => {
    const dots = app.dots()
    assert.equal(dots.length, 2)
    for (const [x, y] of dots) assert.ok(Math.hypot(x - expected[0], y - expected[1]) < 1e-9)
  }
  nearDots([460, 300])
  // Grab five pixels away from Q; constrained points project the mouse itself.
  app.pointer('pointerdown', 565)
  emit(app.canvas, 'wheel', { clientX: 565, clientY: 320, deltaY: -100, deltaMode: 0 })
  app.pointer('pointermove', 620, 200)
  app.pointer('pointermove', 500, 200)
  app.pointer('pointerup', 500, 200)
  assertEditorSource(app.input, source)
  nearDots([400, 240])
  assert.ok(app.elements['.editor-highlight-lines'].children[2].classList.contains('is-selected'))
  assert.equal(app.elements['.editor-result-lines'].children[3].children[0].textContent, '≈ 1')
  app.undo()
  nearDots([460, 300])
  app.undo(true)
  nearDots([400, 240])
  for (const finish of ['pointercancel', 'lostpointercapture']) {
    app.pointer('pointerdown', 500, 260)
    app.pointer('pointermove', 620, 320)
    app.pointer(finish, 620, 320)
    nearDots([400, 240])
    assert.equal(app.captured.size, 0)
  }
  app.pointer('pointerdown', 500, 260)
  app.pointer('pointermove', 620, 320)
  app.edit(`${source}\nt=2`)
  nearDots([400, 240])
  assert.equal(app.captured.size, 0)
})

test('dragging a circle center transports its parameterized point and history restores both', t => {
  const source = 'O=(0,0)\nP=Point(Circle(O,1))\nP.x\nP.y'
  const app = pointApp(t, source)
  const nearDots = expected => {
    const dots = app.dots()
    assert.equal(dots.length, expected.length)
    dots.forEach(([x, y], i) => assert.ok(Math.hypot(x - expected[i][0], y - expected[i][1]) < 1e-9))
  }
  app.drag(560, 500, 200)
  nearDots([[400, 300], [400, 240]])
  app.drag(500, 620, 260)
  nearDots([[520, 240], [520, 180]])
  assertEditorSource(app.input, source.replace('O=(0,0)', 'O=(2,1)'))
  app.pointer('pointerdown', 620, 260)
  app.pointer('pointermove', 500, 320)
  app.pointer('pointerup', 500, 320)
  nearDots([[400, 300], [400, 240]])
  app.undo()
  nearDots([[520, 240], [520, 180]])
  app.undo(true)
  nearDots([[400, 300], [400, 240]])
  app.drag(500, 620, 260, 'pointercancel')
  nearDots([[400, 300], [400, 240]])
})

test('named Point positions survive deletion, name reuse, relocation, and unrelated edits', t => {
  const app = pointApp(t, 'A=Point()\nA.x')
  app.drag(500, 620, 260)
  assertEditorSource(app.input, 'A=Point()\nA.x')
  assert.deepEqual(app.dots(), [[520, 240]])
  assert.equal(app.elements['.editor-result-lines'].children[1].children[0].textContent, '≈ 2')
  app.undo()
  assert.deepEqual(app.dots(), [[400, 300]])
  app.undo(true)
  assert.deepEqual(app.dots(), [[520, 240]])
  app.edit('A=7')
  app.edit('')
  app.edit('t=3\n\nA=Point()\nB=A')
  assert.deepEqual(app.dots(), [[520, 240], [520, 240]])
  app.edit('t=4\n\nA=Point()\nB=A')
  assert.deepEqual(app.dots(), [[520, 240], [520, 240]])
})

test('anonymous Point positions follow untouched rows and are forgotten after deletion', t => {
  const app = pointApp(t, 'Point()')
  app.drag(500, 560)
  assertEditorSource(app.input, 'Point()')
  app.edit('a=1\nPoint()')
  assert.deepEqual(app.dots(), [[460, 300]])
  app.edit('a=2\nPoint()')
  assert.deepEqual(app.dots(), [[460, 300]])
  app.edit('a=2')
  app.edit('a=2\nPoint()')
  assert.deepEqual(app.dots(), [[400, 300]])
})

test('fixed points stay fixed; literal standalone points drag; independent overlaps choose the last row', t => {
  const app = pointApp(t, 'a=1\nP=(a,0)\nQ=P')
  app.drag(560, 620)
  assertEditorSource(app.input, 'a=1\nP=(a,0)\nQ=P')
  assert.deepEqual(app.dots(), [[460, 300], [460, 300]])
  app.edit('(0,0)\n(0,0)')
  app.drag(500, 560)
  assertEditorSource(app.input, '(0,0)\n(1,0)')
  assert.deepEqual(app.dots(), [[400, 300], [460, 300]])
})

test('cancellation rolls back coordinates and pointer capture, and text history restores inputs', t => {
  const app = pointApp(t, 'A=(0,0)')
  for (const finish of ['pointercancel', 'lostpointercapture']) {
    app.drag(500, 560, 320, finish)
    assertEditorSource(app.input, 'A=(0,0)')
    assert.equal(app.captured.size, 0)
    assert.deepEqual(app.dots(), [[400, 300]])
  }
  app.edit('A=Point()')
  app.drag(500, 560, 320, 'pointercancel')
  assert.deepEqual(app.dots(), [[400, 300]])
  app.drag(500, 560)
  app.edit('B=A\nA=Point()')
  assert.ok(app.errors.textContent.includes('Undefined variable'))
  app.undo()
  assertEditorSource(app.input, 'A=Point()')
  assert.deepEqual(app.dots(), [[460, 300]])
  app.pointer('pointerdown', 560)
  app.pointer('pointermove', 620)
  app.edit('A=(3,0)') // Editing cancels a gesture before accepting the new source.
  assertEditorSource(app.input, 'A=(3,0)')
  assert.equal(app.captured.size, 0)
  assert.deepEqual(app.dots(), [[580, 300]])
})

test('dragging recovers value errors while retaining syntax errors and independent geometry', t => {
  const app = pointApp(t, 'A=(1,0)\nr=sqrt(A.x)\ns=r+1\nGraph("x+=0")\nGraph("y=2")')
  app.drag(560, 440)
  assert.equal(app.input.value.split('\n')[0], 'A=(-1,0)')
  assert.match(app.errors.textContent, /Row 2: Value error: Undefined\./)
  assert.match(app.errors.textContent, /Row 3: Value error:/)
  assert.match(app.errors.textContent, /Row 4: Syntax error:/)
  app.drag(440, 620)
  assert.equal(app.input.value.split('\n')[0], 'A=(2,0)')
  assert.match(app.errors.textContent, /^Row 4: Syntax error:/)
  assert.equal(app.errors.textContent.split('\n').length, 1)
})

test('point gestures retain their pointer, suppress wheel zoom, and preserve later zoom and pan', t => {
  const app = pointApp(t, 'A=(0,0)')
  app.pointer('pointerdown', 500)
  app.pointer('pointermove', 800, 320, 2)
  app.pointer('pointerup', 800, 320, 2)
  assertEditorSource(app.input, 'A=(0,0)')
  emit(app.canvas, 'wheel', { clientX: 500, clientY: 320, deltaY: -100, deltaMode: 0 })
  app.pointer('pointermove', 560)
  app.pointer('pointerup', 560)
  assertEditorSource(app.input, 'A=(1,0)')
  assert.deepEqual(app.dots(), [[460, 300]])
  emit(app.canvas, 'wheel', { clientX: 560, clientY: 320, deltaY: -100, deltaMode: 0 })
  assert.deepEqual(app.dots(), [[460, 300]]) // Pointer-centered zoom keeps A under the pointer.
  app.drag(800, 860)
  assertEditorSource(app.input, 'A=(1,0)')
  const [[x, y]] = app.dots()
  assert.ok(Math.abs(x - 520) < 1e-9)
  assert.equal(y, 300)
})

test('Point line history survives renaming, temporary invalid syntax, and temporary non-point values', t => {
  const app = pointApp(t, 'A=Point()')
  app.drag(500, 620, 260)
  app.edit('=Point()', { start: 0, end: 1 })
  assert.ok(app.errors.textContent)
  app.edit('B=Point()', { start: 0, end: 0 })
  assert.deepEqual(app.dots(), [[520, 240]])
  app.edit('B=7', { start: 2, end: 9 })
  app.edit('C=7', { start: 0, end: 1 })
  app.edit('C=Point()', { start: 2, end: 3 })
  assert.deepEqual(app.dots(), [[520, 240]])
  app.edit('Point()', { start: 0, end: 2 })
  assert.deepEqual(app.dots(), [[520, 240]])
  app.edit('D=Point()', { start: 0, end: 0 })
  assert.deepEqual(app.dots(), [[520, 240]])
})

test('remembered names take priority over line history and refresh the line fallback', t => {
  const app = pointApp(t, 'A=Point()\nB=Point()')
  app.drag(500, 560) // Bottom-most B moves to (1,0).
  app.drag(500, 620) // A moves to (2,0).
  app.edit('B=Point()', { start: 0, end: 10 }) // Keep the original B row.
  app.edit('A=Point()', { start: 0, end: 1 })
  assert.deepEqual(app.dots(), [[520, 300]]) // Name A wins over B's old row position.
  app.edit('C=Point()', { start: 0, end: 1 })
  assert.deepEqual(app.dots(), [[520, 300]]) // New name inherits the last position on this line.
  app.undo()
  app.undo()
  assertEditorSource(app.input, 'B=Point()')
  assert.deepEqual(app.dots(), [[460, 300]])
  app.undo(true)
  app.undo(true)
  assert.deepEqual(app.dots(), [[520, 300]])
})

test('deleting or fully replacing a line clears its fallback while name history persists', t => {
  const app = pointApp(t, 'A=Point()')
  app.drag(500, 560)
  app.edit('B=Point()', { start: 0, end: app.input.value.length })
  assert.deepEqual(app.dots(), [[400, 300]]) // Same suffix does not make a full replacement a rename.
  app.drag(500, 620)
  app.edit('', { start: 0, end: app.input.value.length })
  app.edit('C=Point()', { start: 0, end: 0 })
  assert.deepEqual(app.dots(), [[400, 300]])
  app.edit('A=Point()', { start: 0, end: app.input.value.length })
  assert.deepEqual(app.dots(), [[460, 300]]) // The primary name cache still survives replacement.
})

test('line fallback follows insertions and deletions above a temporarily invalid Point row', t => {
  const app = pointApp(t, 'A=Point()')
  app.drag(500, 560)
  app.edit('A=Point(', { start: 8, end: 9 })
  app.edit('t=1\nA=Point(', { start: 0, end: 0 })
  app.edit('t=1\nB=Point(', { start: 4, end: 5 })
  app.edit('B=Point(', { start: 0, end: 4 })
  app.edit('B=Point()', { start: 8, end: 8 })
  assert.deepEqual(app.dots(), [[460, 300]])
})

test('dragged literal coordinates and calculations consistently use the rounded source', t => {
  const app = pointApp(t, 'A=(0,0)\nA.x*60')
  app.drag(500, 507, 321)
  assertEditorSource(app.input, 'A=(0.1167,-0.01667)\nA.x*60')
  assert.equal(app.elements['.editor-result-lines'].children[1].children[0].textContent, '≈ 7')
  assert.equal(app.elements['.editor-result-lines'].children[1].children[0].dataset.tooltip, '7.002')
  const [[x, y]] = app.dots()
  assert.ok(Math.abs(x - 407.002) < 1e-9)
  assert.ok(Math.abs(y - 301.0002) < 1e-9)
  app.undo()
  assertEditorSource(app.input, 'A=(0,0)\nA.x*60')
})
