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
  [[left - 7, 296.85], [left - 14, 300], [left - 7, 303.15]],
  [[right + 7, 303.15], [right + 14, 300], [right + 7, 296.85]],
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
