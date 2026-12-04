/* Tests Trace evaluation, retained world-space ink, and access to drag handles. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { browserFixture, canvasFixture, emit, pointApp } from './helpers/app-fixture.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { createTraceLayer } = await import(moduleUrl('src/canvas/rendering/traces.ts'))
const { createViewport } = await import(moduleUrl('src/canvas/viewport.ts'))
const { defaultAttributes, defaultTraceAttributes } = await import(moduleUrl('src/presentation/attributes.ts'))

test('trace lookup follows fixed point aliases and list outputs without matching coincident points', () => {
  const document = createDocument('A=(1+0,0)\nB=A\nT=Trace(B)\ncopy=T\nitems=[Trace(A)]\nitems[0]\nQ=(1,0)\nTrace(Q)')
  assert.deepEqual([...document.traceRows(1)], [3, 4, 6])
  assert.deepEqual([...document.traceRows(2)], [3, 4, 6])
  assert.deepEqual([...document.traceRows(7)], [8])
  assert.deepEqual([...document.traceRows(3)], [])
})

test('trace lookup recognizes inline unnamed curves and their trace aliases', () => {
  const document = createDocument('Circle((0,0), 2)\nT=Trace(Circle((0,0),2))\ncopy=T\nc=Circle((0,0),2)\nTrace(c)')
  assert.deepEqual([...document.traceRows(1)], [2, 3])
  assert.deepEqual([...document.traceRows(4)], [5])
})

test('Trace displays one geometric object, including polygon outputs, without exposing nested intermediates', () => {
  for (const object of ['(1,2)', 'Line((0,0),(1,2))', 'Segment((0,0),(1,2))',
    'Ray((0,0),(1,2))', 'Circle((0,0),2)', 'Graph("y=x^2")',
    'Arc((1,0),(0,1),(-1,0))', 'Region((0,0),(1,0),(0,1))',
    'Angle((1,0),(0,0),(0,1))', 'Polygon((0,0),(1,0),(0,1))']) {
    const result = runProgram(`T=Trace(${object})\ncopy=T\nitems=[Trace(${object})]\nitems[0]`)
    assert.deepEqual(result.errors, [], object)
    assert.equal(result.variables.get('T').kind, 'trace')
    const count = object.startsWith('Polygon') ? 4 : 1
    assert.equal(result.graphs.length, count * 3, object)
    assert.deepEqual(result.graphs.map(graph => graph.trace), [
      ...Array(count).fill('name:T'), ...Array(count).fill('name:copy'), ...Array(count).fill('row:4'),
    ])
    assert.deepEqual([...result.traces], [[1, 'name:T'], [2, 'name:copy'], [4, 'row:4']])
    assert.equal(result.graphs.filter(graph => graph.name === 'T').length, 1)
  }
})

test('Trace validates arity and object types with row-local errors', () => {
  for (const invalid of ['Trace()', 'Trace((0,0),(1,1))', 'Trace(3)', 'Trace([Point()])',
    'Trace(IsDistinct((0,0),(1,1)))', 'Trace(Trace(Point()))']) {
    const result = runProgram(`bad=${invalid}\ncopy=bad\n(2,3)`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2], invalid)
    assert.equal(result.errors[0].message, 'Trace() expects one geometric object.')
    assert.deepEqual(result.graphs.map(graph => graph.row), [3])
  }
})

test('trace values are fixed visual outputs and preserve active traces through undefined dependencies', () => {
  const document = createDocument('A=(1,0)\nc=Circle((0,0),A.x)\nT=Trace(c)\ncopy=T')
  assert.deepEqual([...document.translationTargets.keys()], [1])
  assert.equal(document.beginPointMove(3), undefined)
  assert.equal(document.beginTranslation([3, 4]), undefined)
  const move = document.beginPointMove(1)
  move.move({ x: -1, y: 0 })
  assert.deepEqual(document.result.errors.map(error => error.row), [2, 3, 4])
  assert.deepEqual([...document.result.traces], [[3, 'name:T'], [4, 'name:copy']])
  move.move({ x: 2, y: 0 })
  assert.deepEqual(document.result.errors, [])
  assert.equal(document.result.graphs.filter(graph => graph.trace).length, 2)
})

const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
const dot = (x, trace = 'trail', attributes) => ({ trace, equation: { kind: 'point', point: { x, y: 0 } }, attributes })
const dots = calls => calls.filter(([name, , , radius]) => name === 'arc' && radius === 4).map(([, x, y]) => [x, y])

function layerFixture() {
  const fixture = canvasFixture()
  const layer = createTraceLayer({ createElement: () => fixture.canvas })
  const update = (objects, currentView = view, dpr = 2, keys) => layer.update(objects, currentView,
    currentView.width * dpr, currentView.height * dpr, keys)
  return { ...fixture, layer, update }
}

test('trace stamps accumulate without clearing or repeating ink on unrelated redraws', () => {
  const { calls, update, layer } = layerFixture()
  const object = x => dot(x, 'trail', { ...defaultAttributes })
  update([object(0)])
  calls.length = 0
  update([object(1)])
  update([object(2)])
  assert.deepEqual(dots(calls), [[400, 300], [460, 300]])
  assert.ok(!calls.some(([name]) => name === 'clearRect' || name === 'strokeText' || name === 'fillText'))
  calls.length = 0
  update([object(2), { equation: { kind: 'point', point: { x: 5, y: 5 } } }])
  update([dot(2, 'trail', { ...defaultAttributes, label: 'Renamed', labelVisible: false })])
  update([dot(2, 'trail', { ...defaultAttributes, label: 'Another label', labelVisible: true })])
  assert.deepEqual(dots(calls), [])
  assert.ok(!calls.some(([name]) => name === 'clearRect'))
  layer.dispose()
  calls.length = 0
  update([dot(3)])
  assert.deepEqual(dots(calls), [], 'disposing releases old samples')
})

test('pan, zoom, resize, and DPR changes reproject every retained position', () => {
  const { calls, canvas, update } = layerFixture()
  update([dot(0)])
  update([dot(1)])
  update([dot(2)])
  for (const [currentView, dpr] of [
    [{ ...view, center: { x: 1, y: 2 } }, 2],
    [{ ...view, center: { x: 1, y: 2 }, scale: 120 }, 2],
    [{ ...view, width: 1000, height: 700 }, 2],
    [view, 3],
  ]) {
    calls.length = 0
    update([dot(2)], currentView, dpr)
    assert.deepEqual(dots(calls), [0, 1].map(x => [
      currentView.width / 2 + (x - currentView.center.x) * currentView.scale,
      currentView.height / 2 + currentView.center.y * currentView.scale,
    ]))
    assert.equal(canvas.width, currentView.width * dpr)
    assert.equal(canvas.height, currentView.height * dpr)
    assert.deepEqual(calls.find(([name]) => name === 'setTransform'), ['setTransform', dpr, 0, 0, dpr, 0, 0])
  }
})

test('undefined positions preserve ink, recovery resumes tracing, and removal clears only that trace', () => {
  const { calls, update } = layerFixture()
  const active = new Set(['a', 'b'])
  update([dot(0, 'a'), dot(2, 'b')], view, 2, active)
  update([dot(1, 'a'), dot(3, 'b')], view, 2, active)
  calls.length = 0
  update([dot(3, 'b')], view, 2, active)
  assert.deepEqual(dots(calls), [[460, 300]])
  assert.ok(!calls.some(([name]) => name === 'clearRect'))
  calls.length = 0
  update([dot(4, 'a'), dot(3, 'b')], view, 2, active)
  update([dot(5, 'a'), dot(3, 'b')], view, 2, active)
  assert.deepEqual(dots(calls), [[640, 300]])
  calls.length = 0
  update([dot(3, 'b')])
  assert.deepEqual(dots(calls), [[520, 300]])
  assert.ok(calls.some(([name]) => name === 'clearRect'))
  assert.equal(update([]), undefined)
})

test('curve, region, angle, and polygon trails use the normal geometry paths without retaining labels', () => {
  for (const object of ['Line(A,(0,2))', 'Segment(A,(0,2))', 'Circle(A,1)',
    'Region(A,(0,2),(2,0))', 'Polygon(A,(0,2),(2,0))', 'Angle(A,(0,2),(2,0))']) {
    const { calls, update } = layerFixture()
    const document = createDocument(`A=(1,0)\nT=Trace(${object})`)
    update(document.result.graphs)
    calls.length = 0
    document.beginPointMove(1).move({ x: 1.5, y: 0 })
    update(document.result.graphs)
    assert.ok(calls.some(([name]) => name === 'stroke'), object)
    assert.ok(!calls.some(([name]) => name === 'clearRect' || name === 'fillText' || name === 'strokeText'), object)
  }
})

function installLayerCanvas(document) {
  const layers = []
  const createElement = document.createElement.bind(document)
  document.createElement = tag => {
    if (tag !== 'canvas') return createElement(tag)
    const fixture = canvasFixture()
    layers.push(fixture)
    return fixture.canvas
  }
  return layers
}

test('a trace over its original point leaves the point draggable and survives unrelated dragging', t => {
  const app = pointApp(t, 'A=(0,0)\nQ=(3,0)\nT=Trace(A)')
  const layers = installLayerCanvas(app.input.ownerDocument)
  app.browser.flush()
  app.pointer('pointerdown', 500)
  app.pointer('pointermove', 560)
  app.browser.flush()
  app.pointer('pointermove', 620)
  app.browser.flush()
  app.pointer('pointerup', 620)
  app.browser.flush()
  assert.match(app.input.value, /A=\(2,0\)/)
  assert.deepEqual(layers[0].calls.filter(([name, , , radius]) => name === 'arc' && radius === 1.5).map(([, x, y]) => [x, y]), [[400, 300], [460, 300]])
  layers[0].calls.length = 0
  app.drag(680, 740)
  app.browser.flush()
  assert.deepEqual(dots(layers[0].calls), [])
  assert.ok(!layers[0].calls.some(([name]) => name === 'clearRect'))
  assert.ok(app.calls.some(([name, canvas]) => name === 'drawImage' && canvas === layers[0].canvas))
  app.undo()
  app.browser.flush()
  assert.ok(!layers[0].calls.some(([name]) => name === 'clearRect'))
})

test('viewport pan, wheel zoom, resize, and display changes preserve accumulated trace samples', t => {
  let viewport
  t.after(() => viewport?.dispose())
  const browser = browserFixture(t)
  const { canvas } = canvasFixture()
  const layers = []
  canvas.ownerDocument = { createElement() { const fixture = canvasFixture(); layers.push(fixture); return fixture.canvas } }
  let objects = [{ ...dot(0), row: 1 }]
  viewport = createViewport(canvas, () => objects)
  browser.flush()
  objects = [{ ...dot(1), row: 1 }]
  viewport.invalidate()
  browser.flush()
  const layer = layers[0]
  for (const change of [
    () => {
      emit(canvas, 'pointerdown', { button: 0, pointerId: 1, clientX: 200, clientY: 100 })
      emit(canvas, 'pointermove', { pointerId: 1, clientX: 260, clientY: 100 })
      emit(canvas, 'pointerup', { pointerId: 1, clientX: 260, clientY: 100 })
    },
    () => emit(canvas, 'wheel', { clientX: 500, clientY: 320, deltaY: -100, deltaMode: 0 }),
    () => { canvas.rect.width = 1000; browser.observers[0].callback() },
    () => { browser.window.devicePixelRatio = 3; browser.queries.at(-1).dispatchEvent(new Event('change')) },
  ]) {
    layer.calls.length = 0
    change()
    browser.flush()
    const current = viewport.view
    assert.deepEqual(dots(layer.calls), [[canvas.rect.width / 2 - current.center.x * current.scale,
      canvas.rect.height / 2 + current.center.y * current.scale]])
    assert.ok(layer.calls.some(([name]) => name === 'clearRect'))
  }
  viewport.dispose()
  viewport = undefined
  assert.equal(browser.frames.size, 0)
})

test('trace defaults follow object colors with thin solid ink independent of presets', async () => {
  const { createAttributeStore } = await import(moduleUrl('src/presentation/attribute-store.ts'))
  const { attributeTargets, attributeObject } = await import(moduleUrl('src/presentation/objects.ts'))
  const { appearanceAttributes } = await import(moduleUrl('src/settings/appearance.ts'))
  const { appearancePresets } = await import(moduleUrl('src/settings/model.ts'))
  const result = runProgram('A=(0,0)\nT=Trace(A)\ncopy=T\ng=Trace(Line(A,(1,1)))')
  for (const preset of Object.values(appearancePresets)) {
    const store = createAttributeStore(target => appearanceAttributes(preset, target))
    const targets = attributeTargets(result)
    store.resolve(targets)
    store.applyStyle(target => appearanceAttributes(preset, target))
    for (const row of [2, 3, 4]) {
      assert.equal(store.rows.get(row).color, row === 4 ? '#666666' : store.rows.get(1).color)
      assert.equal(store.rows.get(row).thickness, 1)
      assert.equal(store.rows.get(row).size, 3)
      assert.equal(store.rows.get(row).lineStyle, 'solid')
      assert.equal(store.rows.get(row).labelVisible, false)
      assert.equal(attributeObject(result, row).label, false)
      assert.equal(store.update(row, { ...store.rows.get(row), labelVisible: true, label: 'Forbidden' }, ['label', 'labelVisible']), false)
      assert.equal(store.rows.get(row).label, undefined)
    }
    assert.equal(store.rows.get(2).pointStyle, 'dot')
    store.update(4, { ...store.rows.get(4), color: '#ff0000', lineStyle: 'dashed' })
    store.rebaseDefaults()
    store.applyStyle(target => appearanceAttributes(preset, target))
    assert.equal(store.rows.get(4).color, '#ff0000', 'explicit trace styling is retained')
    assert.equal(store.rows.get(4).lineStyle, 'dashed')
  }
})

test('Sketch traces leave solid ink and expose no label controls, including restored labels', async t => {
  const { appearancePresets } = await import(moduleUrl('src/settings/model.ts'))
  const { attributeApp } = await import('./helpers/app-fixture.mjs')
  const app = attributeApp(t, 'A=(0,0)\nT=Trace(A)')
  app.setAppearance(appearancePresets.Sketch)
  const layers = installLayerCanvas(app.input.ownerDocument)
  app.browser.flush()
  app.drag(500, 560)
  app.browser.flush()
  const ctx = layers[0].canvas.getContext()
  assert.equal(ctx.fillStyle, appearancePresets.Sketch.pointColor)
  assert.ok(layers[0].calls.some(([name, , , radius]) => name === 'arc' && radius === 1.5))
  assert.equal(layers[0].calls.filter(([name]) => name === 'fill').length, 1, 'no white centers erase the trail')
  app.open(2)
  assert.equal(app.field('label-row').hidden, true)
  assert.equal(app.field('label-visible').disabled, true)
  app.set('label-visible', true)
  app.set('label', 'Never drawn', 'input')
  app.calls.length = 0
  app.browser.flush()
  assert.ok(!app.calls.some(([name, text]) => ['fillText', 'strokeText'].includes(name) && ['T', 'Never drawn'].includes(text)))
})

test('trace colors follow the referenced alias or polygon through updates and restore', async () => {
  const { createAttributeStore } = await import(moduleUrl('src/presentation/attribute-store.ts'))
  const { attributeTargets } = await import(moduleUrl('src/presentation/objects.ts'))
  const result = runProgram('A=(0,0)\nB=A\nT=Trace(B)\ncopy=T\nt=Polygon(A,(1,0),(0,1))\nu=Trace(t)')
  const targets = attributeTargets(result), store = createAttributeStore()
  store.resolve(targets)
  const color = (row, value) => store.update(row, { ...store.rows.get(row), color: value }, ['color'])
  color(1, '#ff0000')
  color(2, '#3565b0')
  color(5, '#38834a')
  assert.equal(store.rows.get(3).color, '#3565b0')
  assert.equal(store.rows.get(4).color, '#3565b0')
  assert.equal(store.rows.get(6).color, '#38834a')
  color(2, '#8055ad')
  assert.equal(store.rows.get(3).color, '#8055ad')
  const snapshot = store.snapshot()
  store.restore(snapshot)
  store.resolve(targets)
  assert.equal(store.rows.get(3).color, '#8055ad')
  assert.equal(store.rows.get(4).color, '#8055ad')
  assert.equal(store.rows.get(6).color, '#38834a')
  color(3, '#bc701b')
  color(2, '#167d9a')
  assert.equal(store.rows.get(3).color, '#bc701b', 'explicit trace overrides stay independent')
  assert.equal(store.rows.get(4).color, '#167d9a')
})

test('restored trace labels and temporary Sketch export styles cannot label or hollow out traces', async () => {
  const { labelLayouts } = await import(moduleUrl('src/canvas/rendering/labels.ts'))
  const { asymptoteObjects } = await import(moduleUrl('src/canvas/asymptote/source.ts'))
  const { appearancePresets } = await import(moduleUrl('src/settings/model.ts'))
  const { layer, update, canvas } = layerFixture()
  const objects = runProgram('T=Trace((0,0))').graphs.map(object => ({ ...object,
    attributes: { ...defaultTraceAttributes, color: '#c74440', labelVisible: true, label: 'Old label' } }))
  assert.deepEqual(labelLayouts(canvas.getContext(), view, objects), [])
  update(objects)
  update([{ ...objects[0], equation: { kind: 'point', point: { x: 1, y: 0 } } }])
  const retained = asymptoteObjects(layer.objects()[0], { appearance: appearancePresets.Sketch })
  assert.equal(retained[0].attributes.pointStyle, 'dot')
  assert.equal(retained[0].attributes.color, '#c74440')
  assert.equal(retained[0].attributes.size, 3)
  assert.equal(retained[0].attributes.thickness, 1)
  assert.deepEqual(labelLayouts(canvas.getContext(), view, retained), [])
})
