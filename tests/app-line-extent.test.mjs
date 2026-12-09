/* The compact line extent controls integrate with drawing, history and local saving. */
import assert from 'node:assert/strict'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { test } from 'node:test'
import { attributeApp, emit } from './helpers/app-fixture.mjs'

function linePaths(app) {
  const ctx = app.canvas.getContext()
  const paths = []
  let path
  ctx.beginPath = () => { path = [] }
  ctx.moveTo = (x, y) => path.push([x, y])
  ctx.lineTo = (x, y) => path.push([x, y])
  ctx.stroke = () => { if (ctx.strokeStyle === '#333333' && ctx.lineWidth === 2) paths.push(path) }
  app.browser.flush()
  return paths
}
const outermostPaths = (left, right) => [
  [[left - 14, 300], [right + 14, 300]],
  [[left - 6, 296.4], [left - 14, 300], [left - 6, 303.6]],
  [[right + 6, 303.6], [right + 14, 300], [right + 6, 296.4]],
]
const source = 'A=(-2,0)\nB=(2,0)\ng=Line(A,B)\nP=Point(g)\nQ=(4,0)'
const select = (app, rows) => rows.forEach((row, index) =>
  emit(app.elements['.editor-line-numbers'].children[row - 1], 'click', { metaKey: index > 0 }))
const endpointField = (app, name, property) => app.field('line-endpoint-groups').children
  .find(section => section.firstElementChild.textContent === name).querySelector(`.attributes-extent-${property}`)

test('batch extent modes use each line endpoints, preserve endpoint edits, and undo together', t => {
  let saved
  const storage = { getItem: () => saved ?? null, setItem: (_key, value) => { saved = value } }
  const text = 'A=(-2,0)\nB=(2,0)\nC=(0,-2)\nD=(0,2)\ng=Line(A,B)\nh=Line(C,D)\nP=Point(g)\nQ=Point(h)'
  const app = attributeApp(t, text, storage)
  select(app, [5, 6])
  app.open(6)
  assert.equal(app.field('extent').hidden, false)
  assert.equal(app.field('line-label-position-row').hidden, true)
  app.set('extent-mode', 'points')
  assert.deepEqual(endpointField(app, 'g', 'from').children.map(option => option.textContent), ['A', 'B', 'P'])
  assert.deepEqual(endpointField(app, 'h', 'from').children.map(option => option.textContent), ['C', 'D', 'Q'])
  assert.equal(endpointField(app, 'g', 'from').value, 'name:A')
  assert.equal(endpointField(app, 'h', 'from').value, 'name:C')
  assert.deepEqual(linePaths(app), [[[280, 300], [520, 300]], [[400, 420], [400, 180]]])
  app.undo()
  for (const row of [5, 6]) {
    select(app, [row])
    app.open(row)
    assert.equal(app.field('extent-mode').value, 'screen')
  }
  app.undo(true)
  select(app, [5, 6])
  app.open(5)
  const from = endpointField(app, 'g', 'from')
  from.value = 'name:P'
  emit(from, 'change')
  assert.equal(endpointField(app, 'g', 'from').value, 'name:P')
  assert.equal(endpointField(app, 'h', 'from').value, 'name:C')
  app.set('extent-mode', 'outermost')
  assert.equal(app.field('line-endpoint-groups').children.every(section => section.hidden), true)
  app.set('extent-mode', 'screen')
  app.set('extent-mode', 'points')
  assert.equal(endpointField(app, 'g', 'from').value, 'name:P')
  assert.equal(endpointField(app, 'h', 'from').value, 'name:C')
  app.set('visible', false)
  assert.equal(app.field('extent-mode').disabled, true)
  assert.equal(endpointField(app, 'g', 'from').disabled, true)
  assert.equal(endpointField(app, 'h', 'to').disabled, true)
  assertEditorSource(app.input, text)
  app.set('visible', true)
  emit(app.browser.window, 'pagehide')
  app.dispose()
  const restored = attributeApp(t, '', storage)
  select(restored, [5, 6])
  restored.open(5)
  assert.equal(restored.field('extent-mode').value, 'points')
  assert.equal(endpointField(restored, 'g', 'from').value, 'name:P')
  assert.equal(endpointField(restored, 'h', 'from').value, 'name:C')
  restored.dispose()
})

test('line controls remain available in mixed curve selections and do not edit other types', t => {
  const app = attributeApp(t, 'A=(-2,0)\nB=(2,0)\ng=Line(A,B)\nh=g\ns=Segment(A,B)\nc=Circle(A,1)')
  select(app, [3, 4, 5, 6])
  app.open(5)
  assert.equal(app.field('extent').hidden, true)
  assert.equal(app.field('extent', 'Line').hidden, false)
  app.set('extent-mode', 'outermost', 'change', 'Line')
  app.set('label-visible', true)
  app.set('line-label-position', 'parameter')
  for (const row of [3, 4]) {
    select(app, [row])
    app.open(row)
    assert.equal(app.field('extent-mode').value, 'outermost')
    assert.equal(app.field('line-label-position').value, 'parameter')
  }
  for (const row of [5, 6]) {
    select(app, [row])
    app.open(row)
    assert.equal(app.field('extent').hidden, true)
    assert.equal(app.field('line-label-position-row').hidden, true)
  }
})

test('batch endpoint controls keep line-local errors and release detached listeners', t => {
  const app = attributeApp(t, 'A=(-2,0)\nB=(2,0)\ng=Line(A,B)\nh=Graph("x=0")\ng\nP=Point(g)')
  select(app, [3, 4, 5])
  app.open(3)
  app.set('extent-mode', 'points')
  const sections = app.field('line-endpoint-groups').children
  assert.equal(sections[0].querySelector('.attributes-extent-status').hidden, true)
  assert.equal(sections[1].querySelector('.attributes-extent-status').hidden, false)
  assert.equal(sections[2].firstElementChild.textContent, 'Line (row 5)')
  assert.equal(endpointField(app, 'h', 'from').disabled, true)
  const detached = endpointField(app, 'g', 'from')
  app.open(3)
  detached.value = 'name:P'
  emit(detached, 'change')
  assert.equal(endpointField(app, 'g', 'from').value, 'name:A')
  const disposed = endpointField(app, 'g', 'from')
  app.dispose()
  disposed.value = 'name:P'
  emit(disposed, 'change')
  assert.equal(app.field('line-endpoint-groups').children.length, 0)
  assert.equal(app.browser.frames.size, 0)
})

test('outermost extent includes intersections constructed with a separate inline line', t => {
  const app = attributeApp(t, 'A=(-2,0)\nI=(1,0)\nI_b=(3,-1)\nJ_c=(3,1)\nX=Intersect(Line(A,I),Line(I_b,J_c))\nai=Line(A,I)')
  app.open(6)
  app.set('extent-mode', 'outermost')
  assert.deepEqual(linePaths(app), outermostPaths(280, 580))
  app.set('extent-mode', 'points')
  assert.deepEqual(app.field('extent-to').children.map(option => option.textContent), ['A', 'I', 'X'])
})

test('extent uses one row by default and reveals only eligible endpoint choices when requested', t => {
  const app = attributeApp(t, source)
  app.open(3)
  assert.equal(app.field('extent').hidden, false)
  assert.equal(app.field('extent-mode').value, 'screen')
  assert.equal(app.field('endpoints').hidden, true)
  app.set('extent-mode', 'points')
  assert.equal(app.field('endpoints').hidden, false)
  assert.deepEqual(app.field('extent-from').children.map(option => option.textContent), ['A', 'B', 'P'])
  assert.equal(app.field('extent-from').value, 'name:A')
  assert.equal(app.field('extent-to').value, 'name:B')
  assert.equal(app.field('extent-from').children[1].disabled, true)
  assert.deepEqual(linePaths(app), [[[280, 300], [520, 300]]])
  app.set('extent-from', 'name:P')
  assert.deepEqual(linePaths(app), [[[400, 300], [520, 300]]])
  assertEditorSource(app.input, source)
  app.undo()
  app.open(3)
  assert.equal(app.field('extent-from').value, 'name:A')
  app.undo()
  app.open(3)
  assert.equal(app.field('extent-mode').value, 'screen')
  assert.deepEqual(linePaths(app), [[[0, 300], [800, 300]]])
  app.undo(true)
  app.open(3)
  assert.equal(app.field('extent-mode').value, 'points')
  app.set('visible', false)
  assert.equal(app.field('extent-mode').disabled, true)
  assert.equal(app.field('extent-from').disabled, true)
  app.open(1)
  assert.equal(app.field('extent').hidden, true)
})

test('outermost points update through dragging, cancellation and undo while hidden points still bound the line', t => {
  const app = attributeApp(t, source)
  app.open(3)
  app.set('extent-mode', 'outermost')
  assert.equal(app.field('endpoints').hidden, true)
  app.drag(500, 740)
  assert.deepEqual(linePaths(app), outermostPaths(280, 640))
  app.drag(740, 800, 320, 'pointercancel')
  assert.deepEqual(linePaths(app), outermostPaths(280, 640))
  app.undo()
  assert.deepEqual(linePaths(app), outermostPaths(280, 520))
  app.open(1)
  app.set('visible', false)
  assert.deepEqual(linePaths(app), outermostPaths(280, 520))
})

test('insufficient points show a concise status and mixed selections scope extent controls to lines', t => {
  const app = attributeApp(t, 'g=Graph("y=0")\nP=Point(g)\ns=Segment((0,0),(1,0))\nr=Ray((0,0),(1,0))\nc=Circle((0,0),1)')
  app.open(1)
  app.set('extent-mode', 'points')
  assert.equal(app.field('extent-status').hidden, false)
  assert.equal(app.field('extent-from').disabled, true)
  assert.deepEqual(linePaths(app).length, 3) // Segment, ray and circle remain visible.
  for (const row of [2, 3, 4, 5]) {
    app.open(row)
    assert.equal(app.field('extent').hidden, true)
  }
  emit(app.elements['.editor-line-numbers'].children[0], 'click')
  emit(app.elements['.editor-line-numbers'].children[1], 'click', { shiftKey: true })
  app.open(1)
  assert.equal(app.field('extent').hidden, true)
  assert.equal(app.field('extent', 'Line').hidden, false)
  assert.equal(app.field('extent-mode', 'Line').value, 'points')
})

test('line aliases keep independent extents and settings survive local workspace restoration', t => {
  let saved
  const storage = { getItem: () => saved ?? null, setItem: (_key, value) => { saved = value } }
  const app = attributeApp(t, `${source}\nh=g`, storage)
  app.open(3)
  app.set('extent-mode', 'points')
  app.set('extent-from', 'name:P')
  app.open(6)
  assert.equal(app.field('extent-mode').value, 'screen')
  emit(app.browser.window, 'pagehide')
  app.dispose()
  const restored = attributeApp(t, '', storage)
  restored.open(3)
  assert.equal(restored.field('extent-mode').value, 'points')
  assert.equal(restored.field('extent-from').value, 'name:P')
  assert.equal(restored.field('extent-to').value, 'name:B')
  restored.open(6)
  assert.equal(restored.field('extent-mode').value, 'screen')
  restored.dispose()
})

test('arrow extensions retain world distances through point movement, undo, cancellation, and saving', t => {
  let saved
  const storage = { getItem: () => saved ?? null, setItem: (_key, value) => { saved = value } }
  const text = 'A=(-2,0)\nB=(2,0)\ng=Line(A,B)'
  const app = attributeApp(t, text, storage)
  app.open(3); app.set('extent-mode', 'outermost')
  assert.deepEqual(linePaths(app), outermostPaths(280, 520))
  app.drag(634, 694)
  assert.deepEqual(linePaths(app)[0], [[266, 300], [594, 300]])
  assertEditorSource(app.input, text, 'extending an arrow does not edit geometry')
  select(app, [2])
  app.drag(620, 740)
  assert.deepEqual(linePaths(app)[0], [[266, 300], [714, 300]])
  app.undo()
  assert.deepEqual(linePaths(app)[0], [[266, 300], [594, 300]])
  app.undo()
  assert.deepEqual(linePaths(app), outermostPaths(280, 520))
  app.undo(true)
  assert.deepEqual(linePaths(app)[0], [[266, 300], [594, 300]])
  for (const finish of ['pointercancel', 'lostpointercapture']) {
    app.drag(694, 754, 320, finish)
    assert.deepEqual(linePaths(app)[0], [[266, 300], [594, 300]])
    assert.equal(app.captured.size, 0)
  }
  app.drag(366, 336)
  assert.deepEqual(linePaths(app)[0], [[236, 300], [594, 300]])
  emit(app.browser.window, 'pagehide'); app.dispose()
  const restored = attributeApp(t, '', storage)
  assert.deepEqual(linePaths(restored)[0], [[236, 300], [594, 300]])
  restored.dispose()
})

for (const side of [-1, 1]) {
  test(`hovering over the ${side < 0 ? 'start' : 'end'} extension highlights the line and its intersection targets`, t => {
    const app = attributeApp(t, `A=(-2,0)\nB=(2,0)\ng=Line(A,B)\nh=Graph("x=${side * 3}")`)
    app.open(3); app.set('extent-mode', 'outermost')
    app.drag(500 + side * 134, 500 + side * 194)
    emit(app.tools.point, 'click')
    const highlights = distance => {
      app.calls.length = 0
      app.pointer('pointermove', 500 + side * distance, 317)
      app.browser.flush()
      return app.calls.filter(([name, style]) => name === 'stroke' && style === '#33333320').length
    }
    assert.equal(highlights(155), 3, 'the shaft and both arrows use the standard hover highlight')
    assert.equal(app.classes.has('hovering'), true)
    assert.equal(highlights(180), 4, 'both curves highlight at an intersection on the extension')
    assert.equal(highlights(210), 0, 'the hover highlight stops at the arrow tip')
    app.open(3); app.set('extent-mode', 'points')
    emit(app.tools.point, 'click')
    assert.equal(highlights(60), 1, 'chosen display bounds highlight their original line too')
    assert.equal(highlights(155), 0)
  })

  test(`point placement uses the default and dragged ${side < 0 ? 'start' : 'end'} arrow extension`, t => {
    const text = 'A=(-2,0)\nB=(2,0)\ng=Line(A,B)'
    const app = attributeApp(t, text)
    app.open(3); app.set('extent-mode', 'outermost')
    const place = x => {
      emit(app.tools.point, 'click')
      app.pointer('pointerdown', x, 316)
      app.pointer('pointerup', x, 316)
    }
    place(500 + side * 130)
    assertEditorSource(app.input, `${text}\nC = Point(g)`)
    assert.deepEqual(app.dots().at(-1), [400 + side * 130, 300])
    app.undo()
    emit(app.tools.pointer, 'click')
    app.drag(500 + side * 134, 500 + side * 194)
    place(500 + side * 165)
    assertEditorSource(app.input, `${text}\nC = Point(g)`)
    assert.deepEqual(app.dots().at(-1), [400 + side * 165, 300])
    app.undo()
    app.undo(true)
    assert.deepEqual(app.dots().at(-1), [400 + side * 165, 300])
    app.edit(app.input.value.replace('A=(-2,0)', 'A=(-2,1)').replace('B=(2,0)', 'B=(2,1)'))
    assert.deepEqual(app.dots().at(-1), [400 + side * 165, 240])
    assert.equal(app.errors.textContent, '')
  })

  test(`intersection placement uses the dragged ${side < 0 ? 'start' : 'end'} extension and stops at the arrow`, t => {
    const text = `A=(-2,0)\nB=(2,0)\ng=Line(A,B)\nh=Graph("x=${side * 3}")\nj=Graph("x=${side * 4}")`
    const app = attributeApp(t, text)
    app.open(3); app.set('extent-mode', 'outermost')
    app.drag(500 + side * 134, 500 + side * 194)
    const extended = linePaths(app)
    emit(app.tools.point, 'click')
    app.pointer('pointerdown', 500 + side * 240, 317)
    app.pointer('pointerup', 500 + side * 240, 317)
    assertEditorSource(app.input, `${text}\nC = Point(j)`)
    app.undo()
    emit(app.tools.point, 'click')
    app.pointer('pointerdown', 500 + side * 180, 317)
    app.pointer('pointerup', 500 + side * 180, 317)
    assertEditorSource(app.input, `${text}\nC = Intersect(g, h, 1)`)
    assert.deepEqual(linePaths(app), extended)
    app.edit(app.input.value.replace(`x=${side * 3}`, `x=${side * 3.1}`))
    assert.deepEqual(app.dots().at(-1), [400 + side * 186, 300])
    assert.equal(app.errors.textContent, '')
  })

  test(`creating points within the ${side < 0 ? 'start' : 'end'} extension keeps the arrow in place through history and saving`, t => {
    let saved
    const storage = { getItem: () => saved ?? null, setItem: (_key, value) => { saved = value } }
    const text = 'A=(-2,0)\nB=(2,0)\ng=Line(A,B)'
    const app = attributeApp(t, text, storage)
    app.open(3); app.set('extent-mode', 'outermost')
    const initial = linePaths(app)
    const place = distance => {
      emit(app.tools.point, 'click')
      app.pointer('pointerdown', 500 + side * distance, 317)
      app.pointer('pointerup', 500 + side * distance, 317)
      assertEditorSource(app.input, `${text}\nC = Point(g)`)
    }
    place(134)
    assert.deepEqual(linePaths(app), initial)
    app.undo()
    assert.deepEqual(linePaths(app), initial)
    app.undo(true)
    assert.deepEqual(linePaths(app), initial)
    app.undo()
    emit(app.tools.pointer, 'click')
    app.drag(500 + side * 134, 500 + side * 194)
    const extended = linePaths(app)
    place(165)
    assert.deepEqual(linePaths(app), extended)
    app.undo()
    assert.deepEqual(linePaths(app), extended)
    emit(app.tools.segment, 'click')
    app.pointer('pointerdown', 500 + side * 165, 317)
    app.pointer('pointerup', 500 + side * 165, 317)
    assert.deepEqual(linePaths(app), extended)
    emit(app.input.ownerDocument, 'keydown', { key: 'Escape' })
    assertEditorSource(app.input, text)
    assert.deepEqual(linePaths(app), extended)
    place(194)
    assert.deepEqual(linePaths(app), extended)
    emit(app.browser.window, 'pagehide'); app.dispose()
    const restored = attributeApp(t, '', storage)
    assert.deepEqual(linePaths(restored), extended)
    restored.dispose()
  })

  test(`deleting a ${side < 0 ? 'start' : 'end'} outermost point preserves the arrow through undo, redo, and re-creation`, t => {
    const text = 'A=(-2,0)\nB=(2,0)\ng=Line(A,B)\nP=Point(g)'
    const app = attributeApp(t, text)
    app.drag(500, 500 + side * 180)
    app.open(3); app.set('extent-mode', 'outermost')
    const initial = linePaths(app)
    select(app, [4])
    app.canvas.focus()
    emit(app.input.ownerDocument, 'keydown', { key: 'Delete' })
    assertEditorSource(app.input, text.replace('\nP=Point(g)', ''))
    assert.deepEqual(linePaths(app), initial)
    app.undo()
    assert.deepEqual(linePaths(app), initial)
    app.undo(true)
    assert.deepEqual(linePaths(app), initial)
    emit(app.tools.point, 'click')
    app.pointer('pointerdown', 500 + side * 180, 317)
    app.pointer('pointerup', 500 + side * 180, 317)
    assert.match(app.input.value, /C = Point\(g\)/)
    assert.deepEqual(linePaths(app), initial)
  })
}

test('typed point creation and deletion retain line tips when rows shift or both outermost points are removed', t => {
  const source = 'A=(-2,0)\nB=(2,0)\nC=(0,3)\nP=Intersect(Line(A,B),Line((4,-1),(4,1)))\nLine(A,B)\nQ=Intersect(Line(A,B),Line((-4,-1),(-4,1)))'
  const app = attributeApp(t, source)
  app.open(5); app.set('extent-mode', 'outermost')
  const initial = linePaths(app)
  select(app, [4, 6])
  app.canvas.focus()
  emit(app.input.ownerDocument, 'keydown', { key: 'Delete' })
  assertEditorSource(app.input, 'A=(-2,0)\nB=(2,0)\nC=(0,3)\nLine(A,B)')
  assert.deepEqual(linePaths(app), initial)
  app.undo()
  assert.deepEqual(linePaths(app), initial)
  app.edit(source.replace('P=Intersect(Line(A,B),Line((4,-1),(4,1)))\n', ''))
  assert.deepEqual(linePaths(app), initial)
  app.edit(source)
  assert.deepEqual(linePaths(app), initial)
})


test('outermost arrow visibility preserves draggable endpoints, undo, cancellation, and saving', t => {
  let saved
  const storage = { getItem: () => saved ?? null, setItem: (_key, value) => { saved = value } }
  const text = 'A=(-2,0)\nB=(2,0)\ng=Line(A,B)'
  const app = attributeApp(t, text, storage)
  app.open(3)
  assert.equal(app.field('extent-arrows-row').hidden, true)
  app.set('extent-mode', 'outermost')
  assert.equal(app.field('extent-arrows-row').hidden, false)
  assert.equal(app.field('extent-arrows').checked, true)
  app.set('extent-arrows', false)
  assert.deepEqual(linePaths(app), [outermostPaths(280, 520)[0]])
  app.undo()
  assert.deepEqual(linePaths(app), outermostPaths(280, 520))
  app.undo(true)
  app.drag(634, 694)
  assert.deepEqual(linePaths(app), [[[266, 300], [594, 300]]])
  app.drag(366, 336, 320, 'pointercancel')
  assert.deepEqual(linePaths(app), [[[266, 300], [594, 300]]])
  app.drag(366, 336)
  assert.deepEqual(linePaths(app), [[[236, 300], [594, 300]]])
  app.undo()
  assert.deepEqual(linePaths(app), [[[266, 300], [594, 300]]])
  app.open(3)
  app.set('extent-mode', 'points')
  assert.equal(app.field('extent-arrows-row').hidden, true)
  app.set('extent-mode', 'outermost')
  assert.equal(app.field('extent-arrows').checked, false)
  assert.deepEqual(linePaths(app), [[[266, 300], [594, 300]]])
  assertEditorSource(app.input, text)
  emit(app.browser.window, 'pagehide'); app.dispose()
  const restored = attributeApp(t, '', storage)
  restored.open(3)
  assert.equal(restored.field('extent-arrows').checked, false)
  assert.deepEqual(linePaths(restored), [[[266, 300], [594, 300]]])
  restored.dispose()
})
