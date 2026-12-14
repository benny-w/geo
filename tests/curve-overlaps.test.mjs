/* Coincident paths keep distinct colors legible without changing nearby geometry. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { canvasFixture } from './helpers/app-fixture.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { objectBasePaths } = await import(moduleUrl('src/canvas/rendering/paths.ts'))
const { curveStrokeRuns } = await import(moduleUrl('src/canvas/rendering/curve-overlaps.ts'))
const { draw } = await import(moduleUrl('src/canvas/rendering/renderer.ts'))
const { createTraceLayer } = await import(moduleUrl('src/canvas/rendering/traces.ts'))
const { hitTestEquations } = await import(moduleUrl('src/canvas/rendering/hit-test.ts'))
const { defaultAttributes } = await import(moduleUrl('src/presentation/attributes.ts'))
const { defaultSettings, getSettings, updateSettings, validateSettings, saveSettings, loadSettings } = await import(moduleUrl('src/settings/model.ts'))
const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
const palette = ['#c74440', '#3565b0', '#38834a']

function objects(source, colors = palette) {
  const document = createDocument(source)
  assert.deepEqual(document.result.errors, [])
  return document.result.graphs.map((graph, index) => ({ ...graph,
    attributes: { ...defaultAttributes, color: colors[index % colors.length], labelVisible: false } }))
}
function runs(objects, currentView = view) {
  return curveStrokeRuns(objects, objects.map(object => objectBasePaths(object.equation, currentView, object.attributes)), currentView)
}
function style(t, value) {
  t.after(() => updateSettings(defaultSettings()))
  const next = defaultSettings(); next.canvas.curveOverlap = value; updateSettings(next)
}
function strokes(objects, currentView = view, selected = new Set(), dpr = 1) {
  const { canvas } = canvasFixture(), ctx = canvas.getContext(), marks = []
  let path = []
  canvas.width = currentView.width * dpr; canvas.height = currentView.height * dpr
  ctx.beginPath = () => { path = [] }
  ctx.moveTo = (x, y) => path.push([x, y])
  ctx.lineTo = (x, y) => path.push([x, y])
  ctx.stroke = () => marks.push({ color: ctx.strokeStyle, width: ctx.lineWidth, dash: ctx.dash, offset: ctx.lineDashOffset, path: [...path] })
  ctx.setLineDash = dash => { ctx.dash = dash }
  draw(ctx, currentView, objects, selected, [], new Set(), undefined, undefined, false)
  return marks
}

test('partial segments, rays, and full lines split only along their shared extents', () => {
  const result = runs(objects('Segment((-3,0),(1,0))\nSegment((3,0),(-1,0))\nRay((0,0),(1,0))'))
  const summary = result.map(run => [run.path.points.map(point => point.x), run.indices]).sort((a, b) => a[0][0] - b[0][0])
  assert.deepEqual(summary, [
    [[-3, -1], [0]], [[-1, 0], [0, 1]], [[0, 1], [0, 1, 2]], [[1, 3], [1, 2]], [[3, 800 / 120], [2]],
  ])
  const full = runs(objects('Line((0,0),(1,0))\nSegment((1,0),(-1,0))'))
  assert.equal(full.filter(run => run.indices.length === 2).length, 1)
  assert.deepEqual(full.find(run => run.indices.length === 2).path.points, [{ x: -1, y: 0 }, { x: 1, y: 0 }])
})

test('crossings, tangencies, adjacent endpoints, and nearby parallel curves do not become bands', () => {
  for (const source of [
    'Line((0,0),(1,0))\nLine((0,0),(0,1))',
    'Segment((-1,0),(0,0))\nSegment((0,0),(1,0))',
    'Graph("y=0")\nGraph("y=0.0001")',
    'Circle((0,0),1)\nCircle((2,0),1)',
    'Circle((0,0),1)\nCircle((0,0),1.0001)',
  ]) assert.ok(runs(objects(source)).every(run => run.indices.length === 1), source)
})

test('shared segments retain real endpoint caps without protruding caps at interior splits', () => {
  for (const reverse of [false, true]) {
    const items = objects(`Segment(${reverse ? '(3,0),(-3,0)' : '(-3,0),(3,0)'})\nSegment((-1,0),(1,0))`)
    const result = runs(items).sort((a, b) => a.path.points[0].x - b.path.points[0].x)
    assert.deepEqual(result.map(run => run.caps), [
      { start: true, end: false }, { start: false, end: false }, { start: false, end: true },
    ])
    assert.deepEqual(result.map(run => run.indices), [[0], [0, 1], [0]])
    assert.ok(result.every(run => run.support === result[0].support))
  }
  const disconnected = runs(objects('Segment((-3,0),(3,0))\nSegment((-1,0),(1,0))\nSegment((4,0),(5,0))'))
    .find(run => run.indices.includes(2))
  assert.deepEqual(disconnected.caps, { start: true, end: true })
  assert.deepEqual(disconnected.support, disconnected.path)
})

test('circular overlap splits stay continuous through the angle wraparound', () => {
  const result = runs(objects('Circle((0,0),1)\nArc((0,1),(1,0),(0,-1))'))
  assert.ok(result.length > 1)
  assert.ok(result.every(run => !run.caps.start && !run.caps.end))
})

test('circles and clockwise arcs share just their common angular ranges across wraparound', () => {
  const result = runs(objects('Circle((0,0),1)\nArc((0,1),(1,0),(0,-1))'))
  const shared = result.filter(run => run.indices.length === 2)
  assert.equal(shared.length, 2)
  assert.ok(shared.every(run => run.path.kind === 'arc'))
  assert.ok(Math.abs(shared.reduce((sum, run) => sum + run.path.sweep, 0) - Math.PI) < 1e-12)
  const complements = runs(objects('Arc((1,0),(0,1),(-1,0))\nComplementArc((1,0),(0,1),(-1,0))'))
  assert.ok(complements.every(run => run.indices.length === 1))
})

test('scaled conics, aliases, and degenerate conic components use shared paths', () => {
  for (const equation of ['x^2+2*y^2=4', 'x*y=1', 'y=x^2']) {
    const result = runs(objects(`a=Graph("${equation}")\nb=a`))
    assert.ok(result.length > 0)
    assert.ok(result.every(run => run.indices.length === 2), equation)
  }
  const scaled = runs(objects('Graph("x*y=1")\nGraph("-2*x*y=-2")'))
  assert.equal(scaled.length, 2)
  assert.ok(scaled.every(run => run.indices.length === 2))
  const components = runs(objects('Graph("x*y=0")\nLine((0,0),(1,0))'))
  assert.equal(components.filter(run => run.indices.length === 2).length, 1)
})

test('large translated ellipses remain distinct despite nearly proportional coefficients', () => {
  const items = objects('Graph("(x-1000000)^2+2*y^2=10000")\nGraph("(x-1000000)^2+2*y^2=10201")')
  assert.ok(runs(items, { ...view, center: { x: 1000000, y: 0 }, scale: 2 }).every(run => run.indices.length === 1))
})

test('bands show each distinct color once, respect custom thickness, and retain selection halos at every DPR', t => {
  style(t, 'bands')
  for (const scale of [30, 120]) for (const dpr of [1, 3]) {
    const items = objects('a=Segment((-2,0),(2,0))\nb=a\nc=a', [palette[0], palette[1], palette[0]])
    items[1].attributes.thickness = 4
    const marks = strokes(items, { ...view, scale }, new Set([0]), dpr)
    assert.deepEqual(marks.map(mark => mark.width), [12, 6])
    assert.equal(marks[0].color, `${palette[0]}40`)
    assert.equal(marks[1].color.kind, 'createLinearGradient')
    assert.deepEqual(marks[1].color.stops, [[0, palette[0]], [1 / 3, palette[0]], [1 / 3, palette[1]], [1, palette[1]]])
  }
})

test('blending is independent of object order and repeated aliases, with no transparency on the background', t => {
  style(t, 'blend')
  for (const colors of [[palette[0], palette[1]], [palette[1], palette[0]], [palette[0], palette[1], palette[0]]]) {
    const items = objects(colors.map((_, i) => `${String.fromCharCode(97 + i)}=Circle((0,0),2)`).join('\n'), colors)
    assert.deepEqual(strokes(items).map(mark => [mark.color, mark.width]), [['#7e5578', 2]])
  }
})

test('original layering paints the uppermost shared stroke once', t => {
  style(t, 'layered')
  const items = objects('a=Segment((-2,0),(2,0))\nb=a')
  assert.deepEqual(strokes(items).map(mark => [mark.color, mark.width]), [[palette[1], 2]])
})

test('a thick overlapping stroke leaves the selection glow visible in layered and blended modes', t => {
  const items = objects('a=Segment((-2,0),(2,0))\nb=a')
  items[1].attributes.thickness = 12
  for (const mode of ['layered', 'blend']) {
    style(t, mode)
    const [glow, stroke] = strokes(items, view, new Set([0]))
    assert.equal(glow.color, `${palette[0]}40`)
    assert.equal(glow.width - stroke.width, 6)
  }
})

test('dash phase follows original segment direction through partial overlaps', t => {
  style(t, 'bands')
  for (const reverse of [false, true]) {
    const items = objects(`Segment(${reverse ? '(3,0),(-3,0)' : '(-3,0),(3,0)'})\nSegment((-1,0),(1,0))`)
    items[0].attributes.lineStyle = 'dashed'
    const red = strokes(items).filter(mark => mark.color === palette[0] || mark.color.stops?.some(([, value]) => value === palette[0]))
    assert.equal(red.length, 3)
    for (const mark of red) assert.ok(Math.abs(mark.offset - (reverse ? 580 - mark.path[0][0] : mark.path[0][0] - 220)) < 1e-10)
    assert.ok(red.every(mark => JSON.stringify(mark.dash) === '[8,6]'))
  }
})

test('wide bands can be picked at their visible edge, retaining later-definition priority', t => {
  style(t, 'bands')
  const items = objects('a=Line((0,0),(1,0))\nb=a')
  items.forEach(item => { item.attributes.thickness = 10 })
  const ctx = canvasFixture().canvas.getContext()
  ctx.isPointInStroke = (_x, y) => Math.abs(y - 300) <= ctx.lineWidth / 2
  ctx.isPointInPath = () => false
  const pick = y => hitTestEquations(ctx, view, items.map(item => item.equation), { x: 400, y }, i => items[i].attributes)
  assert.deepEqual(pick(311), [1])
  assert.deepEqual(pick(315), [])
})

test('overlap settings migrate older preferences, reject invalid options, and persist all styles', t => {
  t.after(() => updateSettings(defaultSettings()))
  const legacy = defaultSettings(); delete legacy.canvas.curveOverlap
  assert.equal(validateSettings(legacy).canvas.curveOverlap, 'bands')
  for (const value of ['bands', 'blend', 'layered']) {
    const next = defaultSettings(); next.canvas.curveOverlap = value
    assert.equal(updateSettings(next), true)
    let saved
    saveSettings({ setItem(_key, value) { saved = value } })
    updateSettings(defaultSettings()); loadSettings({ getItem: () => saved })
    assert.equal(getSettings().canvas.curveOverlap, value)
  }
  const invalid = defaultSettings(); invalid.canvas.curveOverlap = 'invalid'
  assert.equal(validateSettings(invalid), undefined)
})

test('changing overlap settings redraws retained trace samples without adding samples', t => {
  style(t, 'bands')
  const fixture = canvasFixture(), ctx = fixture.canvas.getContext(), marks = []
  ctx.stroke = () => marks.push([ctx.strokeStyle, ctx.lineWidth])
  const layer = createTraceLayer({ createElement: () => fixture.canvas })
  t.after(() => layer.dispose())
  const sample = y => objects(`a=Segment((-2,${y}),(2,${y}))\nb=a`).map(object => ({ ...object, trace: 'shared' }))
  const update = y => layer.update(sample(y), view, 1600, 1200)
  update(0); update(1)
  assert.equal(layer.objects().length, 1)
  const next = defaultSettings(); next.canvas.curveOverlap = 'blend'; updateSettings(next)
  marks.length = 0; fixture.calls.length = 0
  update(1)
  assert.deepEqual(marks, [['#7e5578', 2]])
  assert.equal(layer.objects().length, 1)
  assert.ok(fixture.calls.some(([name]) => name === 'clearRect'))
})
