/* Tests selection glows, shared curve paths, and variable-name labels across views. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { draw } = await import(moduleUrl('src/canvas/rendering/renderer.ts'))
const { drawLabels, labelLayouts, hitTestLabels } = await import(moduleUrl('src/canvas/rendering/labels.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { toScreen, toWorld, visibleBounds } = await import(moduleUrl('src/canvas/view.ts'))
const { clipLine } = await import(moduleUrl('src/geometry/lines.ts'))
const { pathIntersectsBounds } = await import(moduleUrl('src/geometry/path-bounds.ts'))
const { hitTestEquations, hitTestPoints, hitTestRectangle } = await import(moduleUrl('src/canvas/rendering/hit-test.ts'))
const { defaultAttributes } = await import(moduleUrl('src/presentation/attributes.ts'))
const { angleMarkerRadius, objectPaths, screenPath } = await import(moduleUrl('src/canvas/rendering/paths.ts'))
const fixedLabels = graphs => graphs.map(graph => ({ ...graph, attributes: { ...defaultAttributes, labelPosition: 'fixed' } }))

const { createThumbnail } = await import(moduleUrl('src/canvas/thumbnail.ts'))

function drawing() {
  let path = []
  const marks = []
  const text = []
  const states = [], clips = []
  const ctx = new Proxy({ canvas: { width: 1600, height: 1200 } }, {
    get(target, key) {
      if (key in target) return target[key]
      if (key === 'measureText') return name => ({ width: name.length * 7 })
      if (key === 'beginPath') return () => { path = [] }
      if (key === 'save') return () => states.push(Object.fromEntries(['strokeStyle', 'fillStyle', 'lineWidth', 'globalAlpha', 'lineCap', 'lineJoin', 'dash', 'font', 'textAlign', 'textBaseline'].map(key => [key, target[key]])))
      if (key === 'restore') return () => Object.assign(target, states.pop())
      if (key === 'setLineDash') return value => { target.dash = value }
      if (key === 'clip') return rule => clips.push({ path: [...path], rule })
      if (key === 'fillText' || key === 'strokeText') return (name, x, y) => text.push({
        kind: key, name, x, y, font: target.font,
        style: key === 'fillText' ? target.fillStyle : target.strokeStyle,
        width: target.lineWidth, geometryMarks: marks.length, textAlign: target.textAlign,
      })
      if (key === 'fill' || key === 'stroke') return rule => marks.push({
        kind: key, style: key === 'fill' ? target.fillStyle : target.strokeStyle,
        width: target.lineWidth, path: [...path], rule, alpha: target.globalAlpha ?? 1, dash: target.dash ?? [],
      })
      return (...args) => { path.push([key, ...args]) }
    },
  })
  return { ctx, marks, text, clips, getPath: () => path }
}

const glow = '#33333340'
const hoverGlow = '#33333320'
const ink = '#333333'

test('degree badges use CSS pixels across DPR, omit hidden and offscreen objects, and restore canvas state', () => {
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  for (const dpr of [1, 3]) {
    const { ctx, text } = drawing()
    ctx.canvas.width = 800 * dpr; ctx.canvas.height = 600 * dpr
    const objects = createDocument('A=(0,0)\nB=(50,50)\nC=(1,0)\ng=Line((-1,-1),(1,-1))').result.graphs
      .map((graph, i) => ({ ...graph, degreeBadge: i ? '≤ 3' : '2', attributes: { ...defaultAttributes, labelVisible: false, hidden: i === 2 } }))
    draw(ctx, view, objects, new Set(), [], new Set(), undefined, undefined, false)
    const badges = text.filter(mark => mark.kind === 'fillText')
    assert.deepEqual(badges.map(mark => mark.name), ['2', '≤ 3'])
    assert.deepEqual([badges[0].x, badges[0].y], [384, 318])
    assert.ok(badges.every(mark => mark.font === '12px system-ui, sans-serif'))
  }
})

test('equality decorations share drawing, selection glows, click picking, and rectangle picking at every DPR', () => {
  for (const source of ['Segment((-2,0),(2,0))', 'Angle((1,0),(0,0),(1,1))']) {
    for (const scale of [30, 120]) for (const dpr of [1, 3]) {
      const { ctx, marks, getPath } = drawing()
      const view = { center: { x: 0, y: 0 }, scale, width: 800, height: 600 }
      ctx.canvas.width = view.width * dpr
      ctx.canvas.height = view.height * dpr
      const graph = createDocument(source).result.graphs[0]
      const attributes = { ...defaultAttributes, markerStyle: 'ticks', markerCount: 2, markerSize: 24, lineStyle: 'dashed', labelVisible: false }
      draw(ctx, view, [{ ...graph, attributes }], new Set([0]), [], new Set(), undefined, undefined, false)
      const strokes = marks.filter(mark => mark.kind === 'stroke' && mark.style === ink)
      assert.equal(strokes.length, 3)
      assert.deepEqual(strokes.map(mark => mark.path), marks.filter(mark => mark.style === glow).map(mark => mark.path))
      assert.deepEqual(strokes[0].dash, [8, 6])
      for (const marker of strokes.slice(1)) {
        assert.deepEqual(marker.dash, [])
        const [, x, y] = marker.path[1]
        ctx.isPointInStroke = () => JSON.stringify(getPath()) === JSON.stringify(marker.path)
        assert.deepEqual(hitTestEquations(ctx, view, [graph.equation], { x, y }, () => attributes), [0])
        assert.deepEqual(hitTestRectangle(view, [graph.equation], { left: x - 0.2, right: x + 0.2, top: y - 0.2, bottom: y + 0.2 }, () => attributes), [0])
        assert.deepEqual(hitTestRectangle(view, [graph.equation], { left: x - 0.2, right: x + 0.2, top: y - 0.2, bottom: y + 0.2 }), [])
      }
    }
  }
})

test('angle captions clear the outermost equality arc and tick extent', () => {
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  const graph = createDocument('Angle((1,0),(0,0),(1,1))').result.graphs[0]
  const { ctx } = drawing()
  const base = labelLayouts(ctx, view, [graph])[0]
  for (const [markerStyle, extra] of [['arcs', angleMarkerRadius(graph.equation) * 0.2 + 18], ['ticks', 6]]) {
    const marked = labelLayouts(ctx, view, [{ ...graph, attributes: { ...defaultAttributes, markerStyle, markerCount: 4, markerSize: 12 } }])[0]
    assert.ok(Math.abs(Math.hypot(marked.origin.x - base.origin.x, marked.origin.y - base.origin.y) - extra) < 1e-9)
  }
})

test('labels keep fixed offsets even when automatic positioning is saved and nearby geometry overlaps', () => {
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  const graphs = createDocument('A=(0,0)\nB=A\nGraph("y=1/6")\ns=Segment((-1,0),(1,0))').result.graphs
    .map(graph => ({ ...graph, attributes: { ...defaultAttributes, labelPosition: 'automatic' } }))
  const { ctx } = drawing()
  const layouts = labelLayouts(ctx, view, graphs, [{ text: '4.00', anchor: { x: 400, y: 300 }, centered: true, offset: 8 }])
  assert.deepEqual(layouts.map(layout => layout.origin), [
    { x: 404, y: 296 }, { x: 404, y: 296 }, { x: 404, y: 296 }, { x: 386, y: 292 },
  ])
  const manual = { offset: { x: -30, y: 20 } }
  graphs[0].attributes.labelPlacements = { '': manual }
  assert.deepEqual(labelLayouts(ctx, view, graphs)[0].origin, { x: 370, y: 320 })
})

test('thumbnails frame the diagram, suppress all labels and axes, and keep strokes readable without mutating the canvas', () => {
  for (const view of [
    { center: { x: 0, y: 0 }, scale: 60, width: 1200, height: 800 },
    { center: { x: -30, y: 50 }, scale: 400, width: 600, height: 1000 },
  ]) {
    const result = drawing()
    const { ctx, marks, text } = result
    let ratio = 1
    const widths = []
    const stroke = ctx.stroke
    ctx.stroke = () => { widths.push(ctx.lineWidth * ratio / 6); stroke() }
    ctx.setTransform = x => { ratio = x }
    ctx.canvas.getContext = () => ctx
    ctx.canvas.toDataURL = (format, quality) => {
      assert.equal(format, 'image/png')
      assert.equal(quality, undefined)
      return 'preview'
    }
    const document = { createElement: tag => { assert.equal(tag, 'canvas'); return ctx.canvas } }
    const objects = createDocument('A=(300,-200)\nc=Circle(A,5)\ng=Line((295,-200),(305,-200))\nAngle((301,-200),A,(300,-199))').result.graphs
      .map(graph => ({ ...graph, degreeBadge: '≤ 3', attributes: { ...defaultAttributes, color: '#123456', label: 'Custom label' } }))
    objects.push({ equation: objects[0].equation, attributes: { ...defaultAttributes, color: '#123456', size: 16 } })
    objects.push({ equation: { kind: 'point', point: { x: -1e6, y: -1e6 } },
      attributes: { ...defaultAttributes, hidden: true, color: '#ff0000' } })
    const original = structuredClone({ view, objects })
    assert.equal(createThumbnail(document, view, objects), 'preview')
    assert.equal(ctx.canvas.width, 1440)
    assert.equal(ctx.canvas.height, 900)
    assert.deepEqual({ view, objects }, original)
    assert.deepEqual(text, [])
    assert.ok(marks.every(mark => mark.style === '#123456'), 'no axes or hidden points')
    assert.ok(widths.length >= 3 && widths.every(width => Math.abs(width - 1.4) < 1e-10),
      'thumbnail strokes are 30% thinner at every viewport size')
    const ellipse = marks.flatMap(mark => mark.path).find(part => part[0] === 'ellipse')
    const scale = Math.min(240 / view.width, 150 / view.height)
    const points = marks.filter(mark => mark.kind === 'fill').map(mark => mark.path.find(part => part[0] === 'arc'))
    assert.equal(points.length, 2)
    assert.ok(Math.abs(points[0][3] * scale * 2 - 4) < 1e-10, 'default point diameters are reduced by 50%')
    assert.ok(Math.abs(points[1][3] * scale * 2 - 8) < 1e-10, 'custom point diameters receive the same 50% reduction')
    assert.ok(Math.abs(ellipse[1] * scale - 120) < 1e-10)
    assert.ok(Math.abs(ellipse[2] * scale - 75) < 1e-10)
    assert.ok(Math.abs(ellipse[3] * scale - 60) < 1e-10, 'circle fits with a margin despite being offscreen in the main view')
    assert.ok(Math.abs(ellipse[4] * scale - 60) < 1e-10)
  }
})

test('thumbnails retain unbounded curve paths and handle empty or unavailable canvases', () => {
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  for (const source of ['', 'Graph("y=x^2")', 'Graph("x^2-y^2=1")', 'Graph("y=x")']) {
    const { ctx, marks, text } = drawing()
    ctx.canvas.getContext = () => ctx
    ctx.canvas.toDataURL = () => 'preview'
    assert.equal(createThumbnail({ createElement: () => ctx.canvas }, view, createDocument(source).result.graphs), 'preview')
    assert.deepEqual(text, [])
    assert.equal(marks.length > 0, !!source)
  }
  const noCanvas = { createElement: () => ({ getContext: () => null }) }
  assert.equal(createThumbnail(noCanvas, view, []), '')
  assert.equal(createThumbnail(noCanvas, { ...view, width: 0 }, []), '')
})

test('thumbnail strokes are solid for dotted and dashed lines, circles, and angles without changing the drawing', () => {
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  const objects = createDocument('Graph("y=0")\nCircle((0,0),2)\nSegment((-2,-1),(2,1))\nAngle((1,0),(0,0),(1,1))').result.graphs
    .map((object, index) => ({ ...object,
      attributes: { ...defaultAttributes, lineStyle: index % 2 ? 'dashed' : 'dotted' },
    }))
  const original = structuredClone(objects)
  const normal = drawing()
  draw(normal.ctx, view, objects)
  assert.ok(normal.marks.some(mark => mark.kind === 'stroke' && mark.dash.length > 0))
  const thumbnail = drawing()
  thumbnail.ctx.canvas.getContext = () => thumbnail.ctx
  thumbnail.ctx.canvas.toDataURL = () => 'preview'
  assert.equal(createThumbnail({ createElement: () => thumbnail.ctx.canvas }, view, objects), 'preview')
  const strokes = thumbnail.marks.filter(mark => mark.kind === 'stroke')
  assert.ok(strokes.length >= 4)
  assert.ok(strokes.every(mark => mark.dash.length === 0))
  assert.deepEqual(objects, original)
})

test('line textures keep CSS-pixel patterns across zoom and DPR and reset for solid curves', () => {
  for (const [thickness, spacing] of [[1, 2], [2, 3], [6, 7]]) for (const scale of [30, 120]) for (const dpr of [1, 3]) {
    const view = { center: { x: 0, y: 0 }, scale, width: 800, height: 600 }
    const { ctx, marks } = drawing()
    ctx.canvas.width = 800 * dpr; ctx.canvas.height = 600 * dpr
    const objects = createDocument('Graph("y=0")\nCircle((0,0),2)\nGraph("x=1")').result.graphs
      .map((graph, index) => ({ ...graph, attributes: { ...defaultAttributes, thickness, lineStyle: ['dotted', 'dashed', 'solid'][index] } }))
    draw(ctx, view, objects, new Set([0, 1]))
    const strokes = marks.filter(mark => mark.kind === 'stroke' && mark.style === ink)
    assert.deepEqual(strokes.map(mark => mark.dash), [[0, spacing], [8, 6], []])
    assert.ok(marks.filter(mark => mark.style === glow).every(mark => mark.dash.length === 0))
  }
})

test('striped regions clip the same even-odd path and restore curve styling', () => {
  for (const scale of [30, 120]) for (const dpr of [1, 3]) {
    const view = { center: { x: 0, y: 0 }, scale, width: 800, height: 600 }
    const graphs = createDocument('Region((-2,-1),(2,1),(-2,1),(2,-1))\nGraph("y=0")').result.graphs
    const solid = drawing()
    const objects = graphs.map((graph, index) => ({ ...graph, attributes: {
      ...defaultAttributes, fillColor: 'boundary', fillStyle: 'solid', opacity: 0.6, color: index ? '#3565b0' : '#c74440',
    } }))
    draw(solid.ctx, view, objects)
    const striped = drawing()
    striped.ctx.canvas.width = 800 * dpr; striped.ctx.canvas.height = 600 * dpr
    objects[0].attributes.fillStyle = 'striped'
    draw(striped.ctx, view, objects)
    assert.deepEqual(striped.clips[0], { path: solid.marks.find(mark => mark.rule === 'evenodd').path, rule: 'evenodd' })
    const fill = striped.marks.find(mark => mark.style === '#c74440')
    assert.equal(fill.kind, 'stroke')
    assert.equal(fill.alpha, 0.6)
    assert.equal(fill.width, 1.5)
    assert.equal(fill.path[2][1] - fill.path[0][1], 8)
    const curve = striped.marks.find(mark => mark.style === '#3565b0')
    assert.equal(curve.alpha, 1)
    assert.equal(curve.width, 2)
    assert.deepEqual(curve.dash, [])
  }
})

test('None suppresses fills at nonzero opacity and dotted/crosshatched patterns use independent region color', () => {
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  const graphs = createDocument('Region((-2,-1),(2,-1),(0,2))\nCircle((0,0),2)\nAngle((1,0),(0,0),(0,1))').result.graphs
  const none = drawing()
  draw(none.ctx, view, graphs.map(graph => ({ ...graph, attributes: { ...defaultAttributes, opacity: 1 } })))
  assert.ok(!none.marks.some(mark => mark.kind === 'fill'))
  const angle = drawing()
  draw(angle.ctx, view, [graphs[2]])
  assert.equal(angle.marks.find(mark => mark.kind === 'fill').alpha, 0.2, 'angles retain default sector shading')
  for (const fillStyle of ['dotted', 'crosshatched']) for (const scale of [30, 120]) for (const dpr of [1, 3]) {
    const result = drawing()
    result.ctx.canvas.width = view.width * dpr; result.ctx.canvas.height = view.height * dpr
    draw(result.ctx, { ...view, scale }, graphs.map(graph => ({ ...graph, attributes: {
      ...defaultAttributes, color: '#333333', fillColor: '#3565b0', fillStyle,
    } })), new Set([0, 1, 2]))
    assert.equal(result.clips.length, 3)
    const patterns = result.marks.filter(mark => mark.style === '#3565b0')
    assert.equal(patterns.length, 3)
    assert.ok(patterns.every(mark => mark.alpha === 0.2 && mark.kind === 'stroke'))
    assert.deepEqual(patterns[0].dash, fillStyle === 'dotted' ? [0, 8] : [])
    assert.ok(result.marks.some(mark => mark.style === '#333333' && mark.kind === 'stroke'))
    assert.ok(result.marks.filter(mark => mark.style === glow).every(mark => mark.path.length < 10), 'patterns cannot leak into selection paths')
  }
})

test('selecting striped polygons highlights their boundary without stroking stripes across the viewport', () => {
  const graphs = createDocument('a,b,c,t=Polygon((-2,-1),(2,-1),(0,2))').result.graphs
  const selected = new Set(graphs.map((_, index) => index))
  for (const scale of [30, 120]) for (const dpr of [1, 3]) for (const regionOutline of [false, true]) {
    const view = { center: { x: 0, y: 0 }, scale, width: 800, height: 600 }
    const glows = fillStyle => {
      const result = drawing()
      result.ctx.canvas.width = view.width * dpr
      result.ctx.canvas.height = view.height * dpr
      draw(result.ctx, view, graphs.map(graph => ({ ...graph, regionOutline, attributes: {
        ...defaultAttributes, color: '#3565b0', fillColor: 'boundary', opacity: 0.5, fillStyle,
      } })), selected)
      return result.marks.filter(mark => mark.kind === 'stroke' && mark.style === '#3565b040').map(mark => mark.path)
    }
    const solid = glows('solid')
    assert.equal(solid.length, 4, 'one polygon boundary and three edge highlights')
    assert.deepEqual(glows('striped'), solid, `scale ${scale}, DPR ${dpr}, outline ${regionOutline}`)
  }
})

test('proper conics shade behind their outlines, while new objects and arcs start unshaded', () => {
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  for (const [source, count] of [['Circle((0,0),2)', 1], ['Graph("y=x^2")', 1], ['Graph("x^2-y^2=1")', 2]]) {
    const graphs = createDocument(source).result.graphs
    let result = drawing()
    draw(result.ctx, view, graphs)
    assert.equal(result.marks.filter(mark => mark.kind === 'fill').length, 0)
    result = drawing()
    draw(result.ctx, view, graphs.map(graph => ({ ...graph, attributes: { ...defaultAttributes, fillColor: 'boundary', fillStyle: 'solid', opacity: 0.4 } })))
    const fills = result.marks.filter(mark => mark.kind === 'fill')
    assert.equal(fills.length, count)
    assert.ok(fills.every(mark => mark.alpha === 0.4 && mark.path.at(-1)[0] === 'closePath'))
    assert.ok(fills.every(mark => result.marks.indexOf(mark) < result.marks.findIndex(mark => mark.kind === 'stroke' && mark.style === ink)))
  }
  const result = drawing()
  const graphs = createDocument('Arc((1,0),(0,1),(-1,0))').result.graphs
  draw(result.ctx, view, graphs.map(graph => ({ ...graph, attributes: { ...defaultAttributes, opacity: 1 } })))
  assert.equal(result.marks.filter(mark => mark.kind === 'fill').length, 0)
})

test('unshaded standalone regions retain a boundary and polygon fills can omit duplicate edges', () => {
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  const region = createDocument('Region((0,0),(2,0),(0,2))').result.graphs[0]
  const result = drawing()
  draw(result.ctx, view, [region])
  assert.ok(!result.marks.some(mark => mark.kind === 'fill'))
  const outline = result.marks.find(mark => mark.kind === 'stroke' && mark.style === ink)
  assert.equal(outline.path.at(-1)[0], 'closePath')
  const polygon = drawing()
  draw(polygon.ctx, view, [{ ...region, regionOutline: false }])
  assert.ok(!polygon.marks.some(mark => mark.kind === 'stroke' && mark.style === ink))
})

test('shaded conic interiors participate in clicking and rectangle selection below curve strokes', () => {
  const { ctx, getPath } = drawing()
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  const conic = createDocument('Circle((0,0),2)').result.graphs[0].equation
  const line = createDocument('Graph("y=0")').result.graphs[0].equation
  ctx.isPointInStroke = () => getPath()[0]?.[0] === 'moveTo'
  ctx.isPointInPath = (x, y) => getPath()[0]?.[0] === 'ellipse' && Math.hypot(x - 400, y - 300) < 120
  const shaded = () => ({ ...defaultAttributes, fillColor: 'boundary', fillStyle: 'solid', opacity: 0.3 })
  assert.deepEqual(hitTestEquations(ctx, view, [conic], { x: 400, y: 300 }), [])
  assert.deepEqual(hitTestEquations(ctx, view, [conic], { x: 400, y: 300 }, shaded), [0])
  assert.deepEqual(hitTestEquations(ctx, view, [line, conic], { x: 400, y: 300 }, shaded), [0])
  const box = { left: 390, right: 410, top: 290, bottom: 310 }
  assert.deepEqual(hitTestRectangle(view, [conic], box), [])
  assert.deepEqual(hitTestRectangle(view, [conic], box, shaded), [0])
})

test('circular arcs draw unfilled world-size paths shared by picking, selection, and labels', () => {
  const graphs = fixedLabels(createDocument('a=Arc((1,0),(0.8,0.6),(0,1))\nb=ComplementArc((1,0),(0.8,0.6),(0,1))').result.graphs)
  for (const scale of [30, 120]) for (const dpr of [1, 3]) {
    const view = { center: { x: 0, y: 0 }, scale, width: 800, height: 600 }
    for (const [index, graph] of graphs.entries()) {
      const { ctx, marks, text, getPath } = drawing()
      ctx.canvas.width = view.width * dpr
      ctx.canvas.height = view.height * dpr
      draw(ctx, view, [graph], new Set([0]))
      const stroke = marks.find(mark => mark.kind === 'stroke' && mark.style === ink)
      assert.deepEqual(stroke.path, marks.find(mark => mark.style === glow).path)
      assert.equal(stroke.path.length, 1)
      const [command, x, y, radius, start, end, anticlockwise] = stroke.path[0]
      assert.equal(command, 'arc')
      assert.deepEqual([x, y, radius], [400, 300, scale])
      assert.ok(Math.abs(Math.abs(end - start) - (index === 0 ? Math.PI / 2 : 3 * Math.PI / 2)) < 1e-12)
      assert.equal(anticlockwise, index === 0)
      assert.equal(marks.filter(mark => mark.kind === 'fill').length, 0, 'circular arcs have no angle sector fill')
      ctx.isPointInStroke = () => { assert.deepEqual(getPath(), stroke.path); return true }
      assert.deepEqual(hitTestEquations(ctx, view, [graph.equation], { x: 400, y: 300 }), [0])
      const midpoint = index === 0 ? Math.PI / 4 : -3 * Math.PI / 4
      const anchor = toScreen({ x: Math.cos(midpoint), y: Math.sin(midpoint) }, view)
      const label = text.find(mark => mark.kind === 'fillText' && mark.name === graph.name)
      assert.ok(Math.hypot(label.x - anchor.x - 4, label.y - anchor.y + 4) < 1e-10)
    }
    const rectangle = point => {
      const p = toScreen(point, view)
      return { left: p.x - 1, right: p.x + 1, top: p.y - 1, bottom: p.y + 1 }
    }
    const equations = graphs.map(graph => graph.equation)
    for (const endpoint of [{ x: 1, y: 0 }, { x: 0, y: 1 }]) {
      assert.deepEqual(hitTestRectangle(view, equations, rectangle(endpoint)), [0, 1])
    }
    assert.deepEqual(hitTestRectangle(view, equations, rectangle({ x: Math.SQRT1_2, y: Math.SQRT1_2 })), [0])
    assert.deepEqual(hitTestRectangle(view, equations, rectangle({ x: -1, y: 0 })), [1])
    assert.deepEqual(hitTestRectangle(view, equations, rectangle({ x: 0.3, y: 0.3 })), [])
  }
})

test('names and custom labels share smaller, stacked subscript and superscript runs across views', () => {
  for (const scale of [30, 120]) for (const dpr of [1, 3]) for (const custom of [false, true]) {
    const { ctx, text } = drawing()
    ctx.canvas.width = 800 * dpr
    ctx.canvas.height = 600 * dpr
    const view = { center: { x: 0, y: 0 }, scale, width: 800, height: 600 }
    drawLabels(ctx, view, [{ equation: { kind: 'point', point: view.center },
      name: custom ? 'P' : 'A_{52}^2',
      attributes: { ...defaultAttributes, labelPosition: 'fixed', ...(custom ? { label: 'A_{52}^2' } : {}) },
    }])
    const runs = text.filter(mark => mark.kind === 'fillText')
    assert.deepEqual(runs.map(mark => mark.name), ['A', '52', '2'])
    assert.equal(runs[0].font, '14px "Geometry Labels", serif')
    for (const run of runs.slice(1)) assert.equal(run.font, '10px "Geometry Labels", serif')
    assert.deepEqual([runs[0].x, runs[0].y], [404, 296])
    assert.equal(runs[1].x, runs[2].x, 'opposite scripts share a column')
    assert.ok(runs[1].y > runs[0].y && runs[2].y < runs[0].y)
    assert.equal(text.filter(mark => mark.kind === 'strokeText').length, 3)
  }
})

test('primed names and custom labels clear italic glyphs and include their primes in picking bounds', () => {
  for (const scale of [30, 120]) for (const dpr of [1, 3]) for (const custom of [false, true]) for (const count of [1, 2]) {
    const { ctx, text } = drawing()
    ctx.canvas.width = 800 * dpr
    ctx.canvas.height = 600 * dpr
    ctx.measureText = name => ({ width: name === 'F' ? 9 : name.length * 3,
      actualBoundingBoxLeft: 0, actualBoundingBoxRight: name === 'F' ? 11 : name.length * 3,
      actualBoundingBoxAscent: name === 'F' ? 12 : 7.6, actualBoundingBoxDescent: -2 })
    const view = { center: { x: 0, y: 0 }, scale, width: 800, height: 600 }
    const name = 'F' + "'".repeat(count)
    const object = { equation: { kind: 'point', point: view.center }, name: custom ? 'P' : name,
      attributes: { ...defaultAttributes, ...(custom ? { label: name } : {}) } }
    drawLabels(ctx, view, [object])
    const [base, prime] = text.filter(mark => mark.kind === 'fillText')
    assert.deepEqual([base.name, prime.name], ['F', '′'.repeat(count)])
    assert.deepEqual([base.x, base.y], [404, 296])
    assert.ok(prime.x > base.x + ctx.measureText('F').actualBoundingBoxRight,
      'prime clears the italic ink, including the overhang beyond the advance width')
    assert.ok(prime.y < base.y)
    assert.equal(prime.font, '10px "Geometry Labels", serif')
    const [layout] = labelLayouts(ctx, view, [object])
    assert.equal(hitTestLabels([layout], { x: prime.x + 2, y: prime.y - 4 }), layout)
    assert.ok(layout.bounds.right >= prime.x + ctx.measureText(prime.name).actualBoundingBoxRight)
    assert.equal(object.attributes.label ?? object.name, name, 'formatting preserves the original name')
  }
})

test('label scripts accept either order, grouped text, and single characters, leaving incomplete syntax literal', () => {
  for (const [label, expected] of [
    ['A^2_{52}', ['A', '2', '52']],
    ['A_{52}^{ij}B_k', ['A', '52', 'ij', 'B', 'k']],
    ['A_1^2 = B', ['A', '1', '2', ' = B']],
    ["F'_1", ['F', '′', '1']], ["F_1'", ['F', '1', '′']],
    ["F'^2", ['F', '′', '2']], ["F'G''", ['F', '′', 'G', '′′']],
    ['A_{52', ['A_{52']], ['A_{}^', ['A_{}^']], ['Plain label', ['Plain label']],
  ]) {
    const { ctx, text } = drawing()
    drawLabels(ctx, { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }, [],
      [{ text: label, anchor: { x: 100, y: 100 } }])
    assert.deepEqual(text.filter(mark => mark.kind === 'fillText').map(mark => mark.name), expected)
  }
})

test('script bounds participate in picking, clipping, and centered label placement', () => {
  const { ctx } = drawing()
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  const object = { equation: { kind: 'point', point: view.center }, name: 'A_{52}^2' }
  const [layout] = labelLayouts(ctx, view, [object])
  const sub = layout.runs.find(run => run.text === '52')
  const sup = layout.runs.find(run => run.text === '2')
  assert.equal(hitTestLabels([layout], { x: layout.origin.x + sub.x + 2, y: layout.origin.y + 3 }), layout)
  assert.equal(hitTestLabels([layout], { x: layout.origin.x + sup.x + 2, y: layout.bounds.top + 1 }), layout)
  assert.equal(hitTestLabels([layout], { x: layout.bounds.right + 3, y: layout.origin.y }), undefined)
  const [edge] = labelLayouts(ctx, view, [{ ...object, equation: { kind: 'line', line: { a: 1, b: 0, c: 6.5 } } }])
  assert.ok(edge.bounds.left >= 6 && edge.bounds.right <= 794)
  assert.ok(edge.bounds.top >= 6 && edge.bounds.bottom <= 594)
  const [centered] = labelLayouts(ctx, view, [], [{ text: object.name, anchor: { x: 100, y: 100 }, centered: true }])
  assert.equal((centered.bounds.left + centered.bounds.right) / 2, 100)
  const [partial] = labelLayouts(ctx, view, [{ ...object,
    attributes: { ...defaultAttributes, labelPlacements: { '': { offset: { x: 0, y: -314 } } } },
    equation: { kind: 'point', point: { x: 0, y: 5 } },
  }])
  assert.equal(partial, undefined, 'labels with all glyphs outside the viewport are clipped')
})

test('scripted angle names keep numeric captions stable as their digits change', () => {
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  const layouts = []
  for (const degrees of [99.49, 99.51, 100.49, 100.51]) {
    const { ctx } = drawing()
    const sweep = degrees * Math.PI / 180
    const [layout] = labelLayouts(ctx, view, [{ name: 'a', attributes: { ...defaultAttributes, label: 'a_{12}^2' },
      equation: { kind: 'angle', vertex: view.center, start: -sweep / 2, sweep },
    }])
    layouts.push(layout)
    assert.deepEqual(layout.runs.map(run => run.text), ['a', '12', '2', ' = ', `${degrees.toFixed(0)}°`])
  }
  for (const layout of layouts.slice(1)) {
    assert.deepEqual(layout.bounds, layouts[0].bounds)
    assert.deepEqual(layout.origin, layouts[0].origin)
  }
})

test('angle captions round to whole degrees without changing their geometry or saved placements', () => {
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  for (const [degrees, caption] of [[0.49, '0°'], [0.51, '1°'], [26.49, '26°'], [26.51, '27°'],
    [89.49, '89°'], [89.51, '90°'], [179.49, '179°'], [179.51, '180°'], [359.49, '359°'], [359.51, '360°']]) {
    const equation = { kind: 'angle', vertex: view.center, start: 0, sweep: degrees * Math.PI / 180 }
    const original = structuredClone(equation)
    const { ctx } = drawing()
    const [layout] = labelLayouts(ctx, view, [{ equation }])
    assert.equal(layout.text, caption)
    assert.equal(layout.runs.at(-1).text, caption)
    assert.deepEqual(equation, original)
    const placement = { offset: { x: -40, y: 25 } }
    const [custom] = labelLayouts(ctx, view, [{ equation,
      attributes: { ...defaultAttributes, label: 'α', labelPlacements: { '': placement } } }])
    assert.equal(custom.text, `α = ${caption}`)
    assert.deepEqual(custom.origin, { x: 360, y: 325 })
  }
})

test('positioned labels draw only text and cap saved offsets in canvas pixels', () => {
  const placement = { offset: { x: 600, y: 800 } }
  for (const scale of [30, 120]) for (const dpr of [1, 3]) {
    const { ctx, marks, text, getPath } = drawing()
    ctx.canvas.width = 800 * dpr
    ctx.canvas.height = 600 * dpr
    drawLabels(ctx, { center: { x: 0, y: 0 }, scale, width: 800, height: 600 }, [{
      equation: { kind: 'point', point: { x: 0, y: 0 } }, name: 'A',
      attributes: { ...defaultAttributes, labelPlacements: { '': placement } },
    }])
    const label = text.find(mark => mark.kind === 'fillText')
    assert.deepEqual([label.x, label.y], [472, 396])
    assert.deepEqual(marks, [], 'labels do not draw connector strokes')
    assert.ok(!getPath().some(([command]) => ['moveTo', 'lineTo'].includes(command)))
  }
  assert.deepEqual(placement.offset, { x: 600, y: 800 }, 'rendering does not mutate saved appearance')
})

test('bounded lines share segment paths with highlights and keep their labels on the displayed segment', async () => {
  const { lineDisplayGeometry, pointsOnLine } = await import(moduleUrl('src/presentation/line-extent.ts'))
  const doc = createDocument('A=(-2,0)\nB=(2,0)\ng=Line(A,B)')
  const graph = doc.result.graphs[2]
  const equation = lineDisplayGeometry(graph.equation, { mode: 'outermost' }, pointsOnLine(doc.result, graph.equation))
  for (const scale of [30, 120]) {
    const { ctx, marks, text } = drawing()
    const view = { center: { x: 0, y: 0 }, scale, width: 800, height: 600 }
    draw(ctx, view, [{ ...graph, equation }], new Set([0]), [], new Set([0]))
    const stroke = marks.find(mark => mark.style === ink)
    assert.deepEqual(stroke.path, [['moveTo', 400 - 2 * scale, 300], ['lineTo', 400 + 2 * scale, 300]])
    assert.deepEqual(marks.find(mark => mark.style === glow).path, stroke.path)
    const label = text.find(mark => mark.kind === 'fillText' && mark.name === 'g')
    assert.deepEqual([label.x, label.y], [404, 296])
    const empty = drawing()
    draw(empty.ctx, view, [{ ...graph, equation: lineDisplayGeometry(graph.equation, { mode: 'outermost' }, []) }])
    assert.ok(!empty.text.some(mark => mark.name === 'g'))
    assert.ok(!empty.marks.some(mark => mark.style === ink))
  }
})

test('right angles shade squares with stable degree labels and shared picking paths', () => {
  const graphs = createDocument('Angle((3,2),(2,2),(2,3))').result.graphs
    .map(graph => ({ ...graph, attributes: { ...defaultAttributes, fillColor: 'boundary', fillStyle: 'solid' } }))
  for (const scale of [30, 120]) for (const dpr of [1, 3]) {
    const { ctx, marks, text, getPath } = drawing()
    const view = { center: { x: 1, y: 1 }, scale, width: 800, height: 600 }
    ctx.canvas.width = view.width * dpr
    ctx.canvas.height = view.height * dpr
    draw(ctx, view, graphs, new Set([0]))
    const arc = marks.find(mark => mark.kind === 'stroke' && mark.style === ink && mark.width === 2)
    const highlight = marks.find(mark => mark.style === glow)
    assert.deepEqual(arc.path, highlight.path)
    const vertex = toScreen({ x: 2, y: 2 }, view)
    assert.deepEqual(arc.path.map(command => command[0]), ['moveTo', 'lineTo', 'lineTo'])
    const side = 14 / Math.sqrt(2)
    const expected = [[vertex.x + side, vertex.y], [vertex.x + side, vertex.y - side], [vertex.x, vertex.y - side]]
    arc.path.forEach(([, x, y], index) => assert.ok(Math.hypot(x - expected[index][0], y - expected[index][1]) < 1e-9))
    const fill = marks.find(mark => mark.kind === 'fill' && mark.style === ink)
    assert.deepEqual(fill.path, [...arc.path, ['lineTo', vertex.x, vertex.y], ['closePath']])
    assert.equal(fill.alpha, 0.2)
    assert.ok(marks.indexOf(fill) < marks.indexOf(highlight))
    assert.equal(arc.alpha, 1)
    const label = text.find(mark => mark.kind === 'fillText' && mark.name === '90°')
    assert.ok(label)
    assert.equal(label.font, '14px "Geometry Labels", serif')
    const labelCenter = { x: label.x - 28 / 2, y: label.y - (10 - 3) / 2 }
    assert.ok(Math.abs(labelCenter.x - vertex.x + labelCenter.y - vertex.y) < 1e-10)
    const nearestProjection = (label.x - 28 - vertex.x - (label.y + 3 - vertex.y)) / Math.sqrt(2)
    assert.ok(Math.abs(nearestProjection - 17) < 1e-10)
    ctx.isPointInStroke = (x, y) => {
      assert.deepEqual(getPath(), arc.path)
      return x >= vertex.x && y <= vertex.y && Math.min(Math.abs(x - vertex.x - side), Math.abs(y - vertex.y + side)) <= ctx.lineWidth / 2
    }
    ctx.isPointInPath = (x, y) => {
      assert.deepEqual(getPath(), fill.path)
      return x >= vertex.x && x <= vertex.x + side && y <= vertex.y && y >= vertex.y - side
    }
    const hit = { x: vertex.x + 14 / Math.sqrt(2), y: vertex.y - 14 / Math.sqrt(2) }
    assert.deepEqual(hitTestEquations(ctx, view, graphs.map(graph => graph.equation), hit), [0])
    assert.deepEqual(hitTestEquations(ctx, view, graphs.map(graph => graph.equation), vertex), [0])
    assert.deepEqual(hitTestRectangle(view, graphs.map(graph => graph.equation), {
      left: hit.x - 2, right: hit.x + 2, top: hit.y - 2, bottom: hit.y + 2,
    }), [0])
    assert.deepEqual(hitTestRectangle(view, graphs.map(graph => graph.equation), {
      left: vertex.x - 2, right: vertex.x + 2, top: vertex.y - 2, bottom: vertex.y + 2,
    }), [])
    const oldCorner = { x: vertex.x + 24 / Math.SQRT2, y: vertex.y - 24 / Math.SQRT2 }
    assert.deepEqual(hitTestRectangle(view, graphs.map(graph => graph.equation), {
      left: oldCorner.x - 1, right: oldCorner.x + 1, top: oldCorner.y - 1, bottom: oldCorner.y + 1,
    }), [], 'rectangle picking follows the smaller square')
  }
})

test('angle interiors share shading paths even without fill and follow curve-layer definition order', () => {
  for (const scale of [30, 120]) for (const dpr of [1, 3]) {
    for (const [degrees, mode, directed] of [[45], [-45], [90], [-90], [180], [135, 'smaller', true], [-90, 'directional']]) {
      const view = { center: { x: 2, y: -1 }, scale, width: 800, height: 600 }
      const equation = { kind: 'angle', vertex: view.center, start: 0.3, sweep: degrees * Math.PI / 180, directed }
      const attributes = { ...defaultAttributes, angleDisplay: mode, fillColor: 'boundary' }
      const { ctx, marks, getPath } = drawing()
      ctx.canvas.width = 800 * dpr; ctx.canvas.height = 600 * dpr
      draw(ctx, view, [{ equation, attributes }])
      const fill = marks.find(mark => mark.kind === 'fill').path
      // Approximate Canvas containment from the recorded path, independently of picking.
      ctx.isPointInPath = (x, y) => {
        const vertices = []
        for (const [command, ...args] of getPath()) {
          if (command === 'moveTo' || command === 'lineTo') vertices.push(args)
          if (command === 'arc') {
            const [cx, cy, radius, start, end] = args
            for (let i = 0; i <= 120; i++) {
              const t = start + (end - start) * i / 120
              vertices.push([cx + radius * Math.cos(t), cy + radius * Math.sin(t)])
            }
          }
        }
        let inside = false
        for (let i = 0; i < vertices.length; i++) {
          const [ax, ay] = vertices[i], [bx, by] = vertices[(i + 1) % vertices.length]
          if ((ay > y) !== (by > y) && x < ax + (y - ay) * (bx - ax) / (by - ay)) inside = !inside
        }
        return inside
      }
      ctx.isPointInStroke = () => false
      const sweep = (mode === 'directional' ? 270 : degrees) * Math.PI / 180
      const middle = equation.start + sweep / 2
      const inner = { x: 400 + 4 * Math.cos(middle), y: 300 - 4 * Math.sin(middle) }
      const outside = { x: 400 - 4 * Math.cos(middle), y: 300 + 4 * Math.sin(middle) }
      const unfilled = () => ({ ...attributes, fillColor: 'none', opacity: 0 })
      for (const appearance of [() => attributes, unfilled]) {
        const radius = angleMarkerRadius({ ...equation, sweep }, attributes)
        for (const radial of [0.15, 0.4, 0.65]) for (const fraction of [0.02, 0.25, 0.5, 0.75, 0.98]) {
          const direction = equation.start + sweep * fraction
          const sample = { x: 400 + radius * radial * Math.cos(direction), y: 300 - radius * radial * Math.sin(direction) }
          assert.deepEqual(hitTestEquations(ctx, view, [equation], sample, appearance), [0],
            'sector points near either arm and throughout its depth are selectable')
        }
        assert.deepEqual(hitTestEquations(ctx, view, [equation], inner, appearance), [0])
        assert.deepEqual(getPath(), fill, 'clicks use the complete displayed sector, including its vertex')
        assert.deepEqual(hitTestEquations(ctx, view, [equation], outside, appearance), [])
      }
      assert.deepEqual(hitTestEquations(ctx, view, [equation, equation], inner, unfilled), [1], 'later angle interiors win')
      const point = { kind: 'point', point: toWorld(inner, view) }
      assert.deepEqual(hitTestEquations(ctx, view, [point, equation], inner, unfilled), [0], 'points win over angle interiors')
      const vertex = { kind: 'point', point: view.center }
      const marker = { x: 400 + 8 * Math.cos(middle), y: 300 - 8 * Math.sin(middle) }
      for (const appearance of [() => attributes, unfilled]) {
        for (const equations of [[vertex, equation], [equation, vertex]]) {
          assert.deepEqual(hitTestEquations(ctx, view, equations, marker, appearance), [equations.indexOf(equation)],
            'angle interiors win over vertex padding in either definition order')
          assert.equal(hitTestPoints(ctx, view, equations, marker, appearance), undefined,
            'drag starts do not grab the vertex through its padding')
          assert.deepEqual(hitTestEquations(ctx, view, equations, inner, appearance), [equations.indexOf(vertex)],
            'clicks close to the vertex still select the point')
        }
        assert.deepEqual(hitTestEquations(ctx, view, [vertex, equation], outside, appearance), [0],
          'point padding remains available outside the angle')
      }
      const line = createDocument('Graph("y=0")').result.graphs[0].equation
      ctx.isPointInStroke = () => getPath()[0]?.[0] === 'moveTo' && getPath().length === 2
      assert.deepEqual(hitTestEquations(ctx, view, [line, equation], inner, unfilled), [1], 'the entire later angle wins over supporting-line tolerance')
      assert.deepEqual(hitTestEquations(ctx, view, [equation, line], inner, unfilled), [1], 'later curves retain curve-layer priority')
    }
  }
})

test('zero and straight angles draw finite markers and degree labels', () => {
  for (const [source, label] of [
    ['Angle((1,0),(0,0),(2,0))', '0°'],
    ['a=Angle((1,0),(0,0),(-1,0))', '180°'],
    ['DirectedAngle((1,0),(0,0),(-1,0))', '0°'],
    ['MeasuredAngle(Line((0,0),(1,0)),Line((0,2),(1,2)))', '0°'],
  ]) {
    const { ctx, marks, text } = drawing()
    draw(ctx, { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }, createDocument(source).result.graphs)
    assert.ok(marks.some(mark => mark.style === ink))
    assert.ok(text.some(mark => mark.kind === 'fillText' && mark.name === label))
    for (const mark of marks) for (const [, ...args] of mark.path) {
      assert.ok(args.every(value => typeof value !== 'number' || Number.isFinite(value)))
    }
  }
})

test('directed markers render counterclockwise arrows and share arrow paths with picking at every scale', () => {
  const graphs = createDocument('a=DirectedAngle((1,0),(0,0),(1,-1))').result.graphs
  for (const scale of [30, 120]) for (const dpr of [1, 3]) {
    const { ctx, marks, text, getPath } = drawing()
    const view = { center: { x: 0, y: 0 }, scale, width: 800, height: 600 }
    ctx.canvas.width = view.width * dpr
    ctx.canvas.height = view.height * dpr
    draw(ctx, view, graphs, new Set([0]))
    const strokes = marks.filter(mark => mark.kind === 'stroke' && mark.style === ink)
    const highlights = marks.filter(mark => mark.style === glow)
    assert.equal(strokes.length, 2)
    assert.deepEqual(strokes.map(mark => mark.path), highlights.map(mark => mark.path))
    const [arc, arrow] = strokes
    assert.deepEqual(arc.path, [['arc', 400, 300, 14, -0, -3 * Math.PI / 4, true]])
    assert.deepEqual(arrow.path.map(command => command[0]), ['moveTo', 'lineTo', 'lineTo'])
    const [, tipX, tipY] = arrow.path[1]
    assert.ok(Math.abs(tipX - (400 - 14 / Math.sqrt(2))) < 1e-10)
    assert.ok(Math.abs(tipY - (300 - 14 / Math.sqrt(2))) < 1e-10)
    assert.ok(text.some(mark => mark.kind === 'fillText' && mark.name === '135°'))
    ctx.isPointInStroke = () => JSON.stringify(getPath()) === JSON.stringify(arrow.path)
    assert.deepEqual(hitTestEquations(ctx, view, graphs.map(graph => graph.equation), { x: tipX, y: tipY }), [0])
    assert.deepEqual(hitTestRectangle(view, graphs.map(graph => graph.equation), {
      left: tipX - 1, right: tipX + 1, top: tipY - 1, bottom: tipY + 1,
    }), [0])
  }
})

test('angle display switches between the smaller sector and reflex direction with matching picking and labels', () => {
  const graph = createDocument('a=Angle((1,0),(0,0),(0,-1))').result.graphs[0]
  for (const scale of [30, 120]) for (const dpr of [1, 3]) for (const mode of ['smaller', 'directional']) {
    const { ctx, marks, text, getPath } = drawing()
    const view = { center: { x: 0, y: 0 }, scale, width: 800, height: 600 }
    ctx.canvas.width = view.width * dpr
    ctx.canvas.height = view.height * dpr
    const attributes = { ...defaultAttributes, fillColor: 'boundary', fillStyle: 'solid', angleDisplay: mode }
    draw(ctx, view, [{ ...graph, attributes }], new Set([0]))
    const strokes = marks.filter(mark => mark.kind === 'stroke' && mark.style === ink)
    const directional = mode === 'directional'
    const [arc] = strokes
    if (directional) assert.deepEqual(arc.path, [['arc', 400, 300, 14, -0, -3 * Math.PI / 2, true]])
    else {
      assert.deepEqual(arc.path.map(command => command[0]), ['moveTo', 'lineTo', 'lineTo'])
      assert.ok(Math.abs(arc.path[1][1] - 400 - 14 / Math.SQRT2) < 1e-9)
      assert.ok(Math.abs(arc.path[1][2] - 300 - 14 / Math.SQRT2) < 1e-9)
    }
    assert.equal(strokes.length, directional ? 2 : 1)
    assert.ok(text.some(mark => mark.kind === 'fillText' && mark.name === (directional ? '270°' : '90°')))
    assert.ok(!text.some(mark => String(mark.name).includes('mod')))
    const fill = marks.find(mark => mark.kind === 'fill' && mark.style === ink)
    assert.deepEqual(fill.path, [...arc.path, ['lineTo', 400, 300], ['closePath']])
    const upper = { left: 399, right: 401, top: 285, bottom: 287 }
    const lowerRight = { left: 409, right: 411, top: 309, bottom: 311 }
    assert.deepEqual(hitTestRectangle(view, [graph.equation], upper, () => attributes), directional ? [0] : [])
    assert.deepEqual(hitTestRectangle(view, [graph.equation], lowerRight, () => attributes), directional ? [] : [0])
    ctx.isPointInStroke = () => {
      assert.deepEqual(getPath(), arc.path)
      return true
    }
    assert.deepEqual(hitTestEquations(ctx, view, [graph.equation], { x: 400, y: 286 }, () => attributes), [0])
    assert.equal(graph.equation.sweep, -Math.PI / 2, 'displaying a reflex angle preserves the mathematical object')
  }
})

test('clockwise angles shade and stroke the smaller sector on the correct side of the vertex', () => {
  const { ctx, marks } = drawing()
  const graphs = createDocument('Angle((0,1),(0,0),(1,0))').result.graphs
  draw(ctx, { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 },
    graphs.map(graph => ({ ...graph, attributes: { ...defaultAttributes, fillColor: 'boundary', fillStyle: 'solid', opacity: 0.2 } })))
  const arc = marks.find(mark => mark.kind === 'stroke' && mark.style === ink)
  assert.deepEqual(arc.path.map(command => command[0]), ['moveTo', 'lineTo', 'lineTo'])
  assert.ok(Math.abs(arc.path[0][1] - 400) < 1e-9)
  assert.ok(Math.abs(arc.path[0][2] - 300 + 14 / Math.SQRT2) < 1e-9)
  assert.ok(Math.abs(arc.path[1][1] - 400 - 14 / Math.SQRT2) < 1e-9)
  assert.ok(Math.abs(arc.path[1][2] - 300 + 14 / Math.SQRT2) < 1e-9)
  const fill = marks.find(mark => mark.kind === 'fill' && mark.style === ink)
  assert.deepEqual(fill.path, [...arc.path, ['lineTo', 400, 300], ['closePath']])
  assert.equal(fill.alpha, 0.2)
})

test('point labels clear the angle marker during construction and after completion', () => {
  const [point, angle] = createDocument('V=(0,0)\na=Angle((2,0),V,(1,3))').result.graphs
  for (const view of [
    { center: { x: 0, y: 0 }, scale: 30, width: 800, height: 600 },
    { center: { x: 0, y: 0 }, scale: 120, width: 800, height: 600, rotation: Math.PI / 9 },
  ]) {
    const { ctx } = drawing()
    const [base] = labelLayouts(ctx, view, [point])
    const [path] = objectPaths(angle.equation, view).map(path => screenPath(path, view))
    const intersectsMarker = ({ left, top, right, bottom }) => pathIntersectsBounds(path, {
      left: left - 2.5, right: right + 2.5, bottom: top - 2.5, top: bottom + 2.5,
    })
    assert.ok(intersectsMarker(base.bounds))
    const [completed] = labelLayouts(ctx, view, [point, angle])
    const [preview] = labelLayouts(ctx, view, [point], [], {}, [angle.equation])
    for (const layout of [preview, completed]) assert.ok(!intersectsMarker(layout.bounds))
    const { marks, text, ctx: canvas } = drawing()
    draw(canvas, view, [point], new Set(), [], new Set(), [angle.equation], undefined, false)
    const marker = marks.find(mark => mark.kind === 'stroke')
    assert.equal(marker.alpha, 0.5)
    assert.deepEqual(marker.dash, [])
    assert.deepEqual(text.find(mark => mark.kind === 'strokeText').x, preview.origin.x)
    assert.deepEqual(hitTestLabels([completed], completed.origin), completed)

    const saved = { offset: { x: 4, y: -4 } }
    const placedPoint = { ...point, attributes: { ...defaultAttributes, labelPlacements: { '': saved } } }
    const [placed] = labelLayouts(ctx, view, [placedPoint, angle])
    assert.deepEqual(placed.origin, base.origin)
    assert.deepEqual(labelLayouts(ctx, view, [point, { ...angle, attributes: { ...defaultAttributes, hidden: true } }])[0], base)
  }
})

test('angle labels center their reserved layout box along every bisector with a small consistent arc gap', () => {
  for (const middle of [0, Math.PI / 4, Math.PI / 2, 3 * Math.PI / 4, Math.PI, -3 * Math.PI / 4, -Math.PI / 2, -Math.PI / 4]) {
    for (const sweep of [Math.PI / 6, -Math.PI / 6]) for (const name of [undefined, 'Long angle']) {
      const { ctx, text } = drawing()
      const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
      const equation = { kind: 'angle', vertex: { x: 0, y: 0 }, start: middle - sweep / 2, sweep }
      ctx.measureText = text => ({ width: text.length * 7, actualBoundingBoxLeft: 2,
        actualBoundingBoxRight: text.length * 7 - 1, actualBoundingBoxAscent: 11, actualBoundingBoxDescent: 3 })
      draw(ctx, view, [{ equation, name, attributes: { ...defaultAttributes, label: name } }])
      const label = text.find(mark => mark.kind === 'fillText' && mark.name.endsWith('°'))
      const prefix = name ? `${name} = ` : ''
      const metrics = ctx.measureText(`${prefix}180°`)
      const origin = label.x - metrics.width
      const bounds = { left: origin - 2, right: origin + metrics.actualBoundingBoxRight, top: label.y - 11, bottom: label.y + 3 }
      const cx = (bounds.left + bounds.right) / 2 - 400, cy = (bounds.top + bounds.bottom) / 2 - 300
      const dx = Math.cos(middle), dy = -Math.sin(middle)
      assert.ok(Math.abs(cx * dy - cy * dx) < 1e-10, 'reserved layout is centered on the bisector')
      const nearest = Math.min(...[bounds.left, bounds.right].flatMap(x =>
        [bounds.top, bounds.bottom].map(y => (x - 400) * dx + (y - 300) * dy)))
      assert.ok(Math.abs(nearest - angleMarkerRadius(equation) - 3) < 1e-10, 'text leaves three pixels beyond the compensated arc')
    }
  }
})

test('near-edge angle labels keep their complete measured bounds and outline inside the canvas', () => {
  for (const [vertex, middle] of [[{ x: -6, y: 0 }, Math.PI], [{ x: 6, y: 0 }, 0],
    [{ x: 0, y: 4.3 }, Math.PI / 2], [{ x: 0, y: -4.3 }, -Math.PI / 2]]) {
    const { ctx, text } = drawing()
    const sweep = Math.PI / 4
    draw(ctx, { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 },
      [{ equation: { kind: 'angle', vertex, start: middle - sweep / 2, sweep } }])
    const label = text.find(mark => mark.kind === 'fillText' && mark.name.endsWith('°'))
    assert.ok(label)
    assert.ok(label.x - ctx.measureText('180°').width >= 3.5 && label.x <= 796.5)
    assert.ok(label.y - 10 >= 3.5 && label.y + 3 <= 596.5)
  }
})

test('changing angle digits never shifts the label layout, including carries and viewport edges', () => {
  const values = [99.49, 99.51, 100.49, 100.51, 179.49, 179.51, 269.49, 269.51]
  for (const middle of [0, Math.PI / 4, Math.PI / 2, 3 * Math.PI / 4, Math.PI, -3 * Math.PI / 4, -Math.PI / 2, -Math.PI / 4]) {
    for (const vertex of [{ x: 0, y: 0 }, { x: -6, y: 4 }, { x: 6, y: -4 }]) for (const name of [undefined, 'α']) {
      const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
      const positions = []
      for (const value of values) {
        const { ctx, text } = drawing()
        // Digit ink changes height and bearings even when the advance widths match.
        ctx.measureText = text => ({ width: text.length * 7, actualBoundingBoxLeft: text.includes('9') ? 1 : 0,
          actualBoundingBoxRight: text.length * 7 - (text.includes('1') ? 2 : 0),
          actualBoundingBoxAscent: text.includes('9') ? 11 : 10, actualBoundingBoxDescent: text.includes('9') ? 3 : 0 })
        const sweep = value * Math.PI / 180
        drawLabels(ctx, view, [{ equation: { kind: 'angle', vertex, start: middle - sweep / 2, sweep }, name }])
        const label = text.find(mark => mark.kind === 'fillText' && mark.name.endsWith('°'))
        positions.push(label)
      }
      for (const position of positions) {
        assert.equal(!!position, !!positions[0], 'digit changes preserve label visibility at viewport edges')
        if (!position) continue
        assert.match(position.name, /^\d{1,3}°$/)
        assert.equal(position.textAlign, 'right', 'the degree symbol stays at the fixed field edge')
        assert.ok(Math.hypot(position.x - positions[0].x, position.y - positions[0].y) < 1e-9,
          'only geometry, not the displayed digits, determines label position')
      }
    }
  }
})

test('tiny arm movements across rounding boundaries produce tiny angle label movements', () => {
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  for (const boundary of [9.5, 19.5, 89.5, 90, 99.5]) {
    const labels = [boundary - 0.0001, boundary + 0.0001].map(value => {
      const { ctx, text } = drawing()
      const sweep = value * Math.PI / 180
      drawLabels(ctx, view, [{ equation: { kind: 'angle', vertex: { x: 0, y: 0 }, start: 0, sweep } }])
      return text.find(mark => mark.kind === 'fillText')
    })
    assert.ok(Math.hypot(labels[0].x - labels[1].x, labels[0].y - labels[1].y) < 0.01,
      'label movement follows the rotating bisector without a rounding jump')
  }
})

test('construction line previews use completed line paths and preserve existing geometry', () => {
  const document = createDocument('A=(0,0)\nB=(2,1)\ng=Line(A,B)')
  const view = { center: { x: 1, y: 1 }, scale: 60, width: 800, height: 600 }
  const { ctx, marks } = drawing()
  const dashes = []
  ctx.setLineDash = value => dashes.push(value)
  draw(ctx, view, document.result.graphs, new Set(), [], new Set(), [document.previewLine('A', { x: 2, y: 1 })])
  const line = marks.find(mark => mark.kind === 'stroke' && mark.style === ink && mark.width === 2)
  const preview = marks.find(mark => mark.kind === 'stroke' && mark.style === ink && mark.width === 1)
  assert.deepEqual(preview.path, line.path)
  assert.equal(preview.alpha, 0.5)
  assert.deepEqual(dashes, [[], [8, 6]])
  assert.equal(document.source, 'A=(0,0)\nB=(2,1)\ng=Line(A,B)')
  assert.equal(document.previewLine('A', { x: 0, y: 0 }), undefined)
})

test('temporary highlights share point and curve paths without highlighting region fills', () => {
  const objects = createDocument('P=(1,1)\nr=Region((0,0),(2,0),(0,2))\ng=Graph("y=0")\nh=Circle((0,0),1)\ns=Segment((0,0),(2,1))').result.graphs
  for (const scale of [30, 120]) {
    const view = { center: { x: 1, y: 1 }, scale, width: 800, height: 600 }
    const { ctx, marks } = drawing()
    draw(ctx, view, objects, new Set(), [], new Set([0, 1, 2, 3, 4]))
    const highlights = marks.filter(mark => mark.style === hoverGlow && mark.kind === 'stroke')
    assert.equal(highlights.length, 3)
    for (const highlight of highlights) {
      assert.equal(highlight.kind, 'stroke')
      assert.equal(highlight.width, 6)
      assert.ok(marks.some(mark => mark.kind === 'stroke' && mark.style === ink &&
        JSON.stringify(mark.path) === JSON.stringify(highlight.path)))
    }
    assert.ok(!marks.some(mark => mark.path.some(([name, , , radius]) => name === 'arc' && radius === 2.5)))
    assert.deepEqual([...new Set(marks.filter(mark => mark.kind === 'fill' && mark.path[0]?.[0] === 'arc').map(mark => mark.path[0][3]))], [7, 4])
  }
})

for (const curve of ['Graph("y=0")', 'Segment((-1,0),(1,0))', 'Circle((0,0),1)']) {
  test(`selection keeps its stronger highlight when the selected ${curve} is also hovered`, () => {
    const objects = createDocument(`g=${curve}\nh=Graph("x=1")`).result.graphs
    const { ctx, marks } = drawing()
    draw(ctx, { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 },
      objects, new Set([0]), [], new Set([0, 1]))
    const selected = marks.filter(mark => mark.style === glow)
    const hovered = marks.filter(mark => mark.style === hoverGlow)
    assert.equal(selected.length, 1)
    assert.equal(hovered.length, 1)
    assert.equal(selected[0].width, 8)
    assert.equal(hovered[0].width, 6)
    assert.notDeepEqual(selected[0].path, hovered[0].path)
  })
}

test('construction points use small unfilled rings and split repeated picks into visible role segments', () => {
  for (const colors of [['#647c91'], ['#a17b58', '#647c91'], ['#647c91', '#647c91']]) {
    for (const scale of [30, 120]) {
      const { ctx, marks } = drawing()
      const attributes = { ...defaultAttributes, labelVisible: false }
      draw(ctx, { center: { x: 0, y: 0 }, scale, width: 800, height: 600 },
        [{ equation: { kind: 'point', point: { x: 0, y: 0 } }, attributes, constructionColors: colors }], new Set([0]), [], new Set(), undefined, undefined, false)
      const rings = marks.filter(mark => mark.kind === 'stroke')
      assert.deepEqual(rings.map(mark => mark.style), colors)
      assert.ok(rings.every(mark => mark.width === 1.5 && mark.path[0][3] === 7))
      assert.equal(marks.filter(mark => mark.kind === 'fill').length, 1, 'only the original dot is filled')
      if (colors.length > 1) {
        const [first, second] = rings.map(mark => mark.path[0])
        assert.ok(first[5] < second[4], 'a gap separates repeated selections even in the same role')
        assert.ok(second[5] - first[4] < 2 * Math.PI)
      }
    }
  }
})

test('selected points have a filled disk under the dot with no gap', () => {
  const { ctx, marks } = drawing()
  draw(ctx, { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 },
    [{ equation: { kind: 'point', point: { x: 1, y: 2 } } }], new Set([0]))
  const disk = marks.find(mark => mark.style === glow)
  const dot = marks.find(mark => mark.style === ink)
  assert.equal(disk.kind, 'fill')
  assert.equal(dot.kind, 'fill')
  assert.deepEqual(disk.path, [['arc', 460, 180, 12, 0, 2 * Math.PI]])
  assert.deepEqual(dot.path, [['arc', 460, 180, 4, 0, 2 * Math.PI]])
  assert.ok(marks.indexOf(disk) < marks.indexOf(dot))
})

test('the original selection glow extends beyond a larger overlapping point', () => {
  const { ctx, marks, text } = drawing()
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  const objects = createDocument('A=(0,0)\nB=A').result.graphs.map((graph, index) => ({
    ...graph, attributes: { ...defaultAttributes, size: index ? 40 : 8, labelVisible: false },
  }))
  draw(ctx, view, objects, new Set([0]), [], new Set(), undefined, undefined, false)
  const upperPoint = marks.find(mark => mark.kind === 'fill' && mark.path[0][3] === 20)
  const disk = marks.find(mark => mark.kind === 'fill' && mark.style === glow)
  assert.deepEqual(disk.path, [['arc', 400, 300, 26, 0, 2 * Math.PI]])
  assert.ok(marks.indexOf(disk) < marks.indexOf(upperPoint))
  assert.ok(!marks.some(mark => mark.kind === 'stroke'), 'selection uses the ordinary glow')
  assert.deepEqual(text.filter(mark => mark.kind === 'fillText').map(mark => mark.name), ['A'])
})

test('offscreen selection arrows follow the view and appear only when the geometry is outside it', () => {
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  for (const [source, name, currentView, tip] of [
    ['A=(20,0)', 'A', view, [787, 300]],
    ['A=(20,0)', 'A', { ...view, rotation: Math.PI / 2 }, [400, 13]],
    ['g=Graph("y=-20")', 'g', view, [400, 552]],
    ['c=Circle((-20,0),2)', 'c', view, [13, 300]],
    ['s=Segment((20,0),(21,0))', 's', view, [787, 300]],
    ['Polygon((20,-1),(22,0),(20,1))', 'Line 1', view, [787, 300]],
    ['c=Circle((0,0),5)', 'c', view, undefined],
    ['g=Graph("y=0")', 'g', { ...view, rotation: Math.PI / 4 }, undefined],
  ]) {
    const objects = createDocument(source).result.graphs
    assert.ok(objects.length, source)
    for (const dpr of [1, 3]) {
      const { ctx, marks, text } = drawing()
      ctx.canvas.width = view.width * dpr
      ctx.canvas.height = view.height * dpr
      draw(ctx, currentView, objects, new Set(objects.map((_, index) => index)), [], new Set(), undefined, undefined, false)
      const arrows = marks.filter(mark => mark.kind === 'stroke' && mark.style === '#3565b0')
      assert.deepEqual(arrows.map(mark => mark.path[1].slice(1)), tip ? [tip] : [], source)
      assert.equal(text.some(mark => mark.style === '#3565b0' && mark.kind === 'fillText' && mark.name === name), !!tip, source)
    }
  }
})

test('only assigned diagram objects carry names, including aliases and list extractions', () => {
  const document = createDocument(`n=2
P=(1,2)
Q=P
(3,4)
g=Circle(P,n)
h=g
Circle((0,0),1)
items=[(0,0),Line((0,0),(1,1))]
R=items[0]
k=items[1]
bad=Circle((0,0),-1)`)
  assert.deepEqual(document.result.graphs.map(({ row, name }) => [row, name]), [
    [2, 'P'], [3, 'Q'], [4, undefined], [5, 'g'], [6, 'h'], [7, undefined], [9, 'R'], [10, 'k'],
  ])
})

test('labels outline and fill the variable name above all geometry', () => {
  const { ctx, marks, text } = drawing()
  const graphs = createDocument('P=(1,2)\nQ=P\ng=Circle((0,0),2)\n(0,0)').result.graphs
  draw(ctx, { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }, graphs)
  const labels = text.filter(mark => ['P', 'Q', 'g'].includes(mark.name))
  assert.deepEqual(labels.map(mark => [mark.kind, mark.name]), [
    ['strokeText', 'P'], ['fillText', 'P'],
    ['strokeText', 'Q'], ['fillText', 'Q'],
    ['strokeText', 'g'], ['fillText', 'g'],
  ])
  for (let i = 0; i < labels.length; i += 2) {
    const outline = labels[i], fill = labels[i + 1]
    assert.equal(outline.style, '#fff')
    assert.equal(outline.width, 3)
    assert.equal(fill.style, ink)
    assert.deepEqual([outline.x, outline.y], [fill.x, fill.y])
    assert.equal(fill.font, '14px "Geometry Labels", serif')
    assert.equal(outline.geometryMarks, marks.length)
  }
  assert.deepEqual([labels[0].x, labels[0].y], [464, 176])
})

test('fixed point labels keep a top-right offset and font across pan, zoom, and DPR', () => {
  const graphs = fixedLabels(createDocument('P=(1,2)').result.graphs)
  for (const scale of [30, 120]) {
    for (const dpr of [1, 2, 3]) {
      const { ctx, text } = drawing()
      const view = { center: { x: 1, y: 1 }, scale, width: 800, height: 600 }
      ctx.canvas.width = view.width * dpr
      ctx.canvas.height = view.height * dpr
      draw(ctx, view, graphs)
      const label = text.find(mark => mark.kind === 'fillText' && mark.name === 'P')
      const point = toScreen(graphs[0].equation.point, view)
      assert.deepEqual([label.x - point.x, label.y - point.y], [4, -4])
      assert.equal(label.font, '14px "Geometry Labels", serif')
    }
  }
})

test('screen labels share object text styling and stay anchored in CSS pixels across views', () => {
  for (const scale of [30, 120]) {
    const { ctx, text } = drawing()
    const view = { center: { x: 2, y: -3 }, scale, width: 800, height: 600 }
    draw(ctx, view, createDocument('P=(2,-3)').result.graphs, new Set(), [
      { text: 'a=0', anchor: { x: 28, y: 57 }, offset: 8 },
    ])
    const point = text.filter(mark => mark.name === 'P')
    const slider = text.filter(mark => mark.name === 'a=0')
    assert.deepEqual(slider.map(({ kind, style, font, width }) => ({ kind, style, font, width })),
      point.map(({ kind, style, font, width }) => ({ kind, style, font, width })))
    assert.ok(slider.every(mark => mark.x === 36 && mark.y === 49))
  }
})

test('segment labels follow visible midpoints regardless of endpoint order', () => {
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  for (const source of ['Segment((-1,0),(3,0))', 'Segment((3,0),(-1,0))', 'Segment((-100,0),(100,0))']) {
    const { ctx, text } = drawing()
    draw(ctx, view, createDocument(`s=${source}`).result.graphs)
    const label = text.find(mark => mark.kind === 'fillText' && mark.name === 's')
    assert.deepEqual([label.x, label.y], source.includes('100') ? [404, 296] : [464, 296])
  }
})

test('infinite line labels stay near a visible end across orientations, pan, zoom, resize, and DPR', () => {
  const views = [
    { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 },
    { center: { x: 1, y: -2 }, scale: 30, width: 420, height: 280 },
    { center: { x: 1, y: 0 }, scale: 120, width: 1000, height: 500 },
  ]
  for (const source of ['Graph("y=1")', 'Graph("x=2")', 'Graph("y=0.5*x")',
    'Graph("y=-0.5*x")', 'Graph("y=3*x")', 'Graph("y=-3*x")']) {
    const graphs = createDocument(`g=${source}`).result.graphs
    for (const view of views) {
      const endpoints = clipLine(graphs[0].equation.line, visibleBounds(view)).map(point => toScreen(point, view))
      let previous
      for (const dpr of [1, 3]) {
        const { ctx, text } = drawing()
        ctx.canvas.width = view.width * dpr
        ctx.canvas.height = view.height * dpr
        draw(ctx, view, graphs)
        const label = text.find(mark => mark.kind === 'fillText' && mark.name === 'g')
        assert.ok(label, source)
        assert.ok(Math.min(...endpoints.map(point => Math.hypot(point.x - label.x, point.y - label.y))) < 40, source)
        assert.ok(label.x >= 6 && label.x + 7 <= view.width - 6, source)
        assert.ok(label.y >= 20 && label.y <= view.height - 6, source)
        if (previous) assert.deepEqual([label.x, label.y], previous)
        previous = [label.x, label.y]
      }
    }
  }
})

test('line labels keep their complete text inside the canvas near edges and short corner crossings', () => {
  const name = 'a_very_long_line_name'
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  for (const equation of ['y=5', 'y=-5', 'x=6.65', 'x=-6.65', 'x+y=11.66']) {
    const { ctx, text } = drawing()
    draw(ctx, view, createDocument(`${name}=Graph("${equation}")`).result.graphs)
    const label = text.find(mark => mark.kind === 'fillText' && mark.name === name)
    assert.ok(label, equation)
    assert.ok(label.x >= 6 && label.x + name.length * 7 <= view.width - 6, equation)
    assert.ok(label.y - 14 >= 6 && label.y <= view.height - 6, equation)
  }
})

test('equivalent lines choose the same label end regardless of coefficients or endpoint order', () => {
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  let previous
  for (const source of ['Graph("x+2*y=3")', 'Graph("-x-2*y=-3")',
    'Line((1,1),(3,0))', 'Line((3,0),(1,1))']) {
    const { ctx, text } = drawing()
    draw(ctx, view, createDocument(`g=${source}`).result.graphs)
    const label = text.find(mark => mark.kind === 'fillText' && mark.name === 'g')
    assert.ok(label)
    if (previous) assert.ok(Math.hypot(label.x - previous.x, label.y - previous.y) < 1e-8)
    previous = label
  }
})

test('conic labels anchor to finite visible curve points, including degeneracies', () => {
  for (const source of ['Circle((0,0),2)',
    'Graph("x^2+2*x*y+3*y^2=4")', 'Graph("y=x^2")', 'Graph("x^2-y^2=1")',
    'Graph("x^2-y^2=0")', 'Graph("x^2=1")', 'Circle((0,0),0)']) {
    for (const scale of [30, 120]) {
      const view = { center: { x: 0, y: 0 }, scale, width: 800, height: 600 }
      const { ctx, text } = drawing()
      const graphs = fixedLabels(createDocument(`c=${source}`).result.graphs)
      draw(ctx, view, graphs)
      const label = text.find(mark => mark.kind === 'fillText' && mark.name === 'c')
      assert.ok(label, `${source} at scale ${scale}`)
      const screen = { x: label.x - 4, y: label.y + 4 }
      assert.ok(screen.x >= 0 && screen.x <= view.width && screen.y >= 0 && screen.y <= view.height)
      const { x, y } = toWorld(screen, view)
      const equation = graphs[0].equation
      const residual = equation.kind === 'line' ? equation.line.a * x + equation.line.b * y - equation.line.c :
        equation.conic.a * x * x + equation.conic.b * x * y + equation.conic.c * y * y +
        equation.conic.d * x + equation.conic.e * y + equation.conic.f
      assert.ok(Math.abs(residual) < 1e-8, `${source}: ${residual}`)
    }
  }
})

test('conic label world anchors stay fixed through pan, zoom, resize, and DPR changes', () => {
  for (const source of ['Circle((0,0),2)', 'Graph("x^2+4*y^2=4")',
    'Graph("5*x^2+6*x*y+5*y^2=16")', 'Graph("(x-1)^2=2*(y+1)")',
    'Graph("(x+y)^2=x-y")', 'Graph("x^2-y^2=1")', 'Graph("x*y=1")',
    'Graph("x^2-y^2=0")', 'Graph("x^2=1")', 'Circle((0,0),0)']) {
    const graphs = fixedLabels(createDocument(`c=${source}`).result.graphs)
    let previous
    for (const view of [
      { center: { x: 0, y: 0 }, scale: 40, width: 800, height: 600 },
      { center: { x: 1, y: -1 }, scale: 60, width: 1000, height: 800 },
      { center: { x: -1, y: 1 }, scale: 80, width: 1000, height: 800 },
    ]) {
      for (const dpr of [1, 3]) {
        const { ctx, text } = drawing()
        ctx.canvas.width = view.width * dpr
        ctx.canvas.height = view.height * dpr
        draw(ctx, view, graphs)
        const label = text.find(mark => mark.kind === 'fillText' && mark.name === 'c')
        assert.ok(label, source)
        const anchor = toWorld({ x: label.x - 4, y: label.y + 4 }, view)
        if (previous) assert.ok(Math.hypot(anchor.x - previous.x, anchor.y - previous.y) < 1e-10, source)
        previous = anchor
        assert.equal(label.font, '14px "Geometry Labels", serif')
      }
    }
  }
})

test('partially visible conics hide offscreen anchors and restore the same label when panned back', () => {
  for (const [source, center, scale] of [
    ['Circle((0,0),2)', { x: -2, y: -2 }, 60],
    ['Graph("y=x^2")', { x: 0, y: 5 }, 60],
    ['Graph("x^2-y^2=1")', { x: -2, y: 0 }, 120],
  ]) {
    const graphs = fixedLabels(createDocument(`c=${source}`).result.graphs)
    const view = { center: { x: 0, y: 0 }, scale, width: 400, height: 300 }
    const render = currentView => {
      const result = drawing()
      draw(result.ctx, currentView, graphs)
      return result
    }
    const initial = render(view).text.find(mark => mark.kind === 'fillText' && mark.name === 'c')
    assert.ok(initial, source)
    const panned = render({ ...view, center })
    assert.ok(panned.marks.some(mark => mark.style === ink && mark.kind === 'stroke'), source)
    assert.ok(!panned.text.some(mark => mark.name === 'c'), source)
    const restored = render(view).text.find(mark => mark.kind === 'fillText' && mark.name === 'c')
    assert.deepEqual([restored.x, restored.y], [initial.x, initial.y])
  }
})

test('circle label anchors follow changes to the circle itself', () => {
  const document = createDocument('P=(0,0)\nc=Circle(P,2)')
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  const position = () => {
    const { ctx, text } = drawing()
    draw(ctx, view, document.result.graphs)
    const label = text.find(mark => mark.kind === 'fillText' && mark.name === 'c')
    return toWorld({ x: label.x - 4, y: label.y + 4 }, view)
  }
  const initial = position()
  document.beginPointMove(1).move({ x: 2, y: -1 })
  const moved = position()
  assert.ok(Math.abs(moved.x - initial.x - 2) < 1e-10)
  assert.ok(Math.abs(moved.y - initial.y + 1) < 1e-10)
})

test('empty curves, offscreen objects, and standalone objects have no labels', () => {
  const { ctx, text } = drawing()
  const graphs = createDocument('empty=Graph("x^2+y^2=-1")\nP=(100,100)\ng=Graph("y=100")\nc=Circle((100,100),1)\n(0,0)\nCircle((0,0),1)').result.graphs
  draw(ctx, { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }, graphs)
  assert.deepEqual(text.filter(mark => mark.kind === 'strokeText'), [])
})

test('selected lines, segments, and conics glow along their normal paths at every scale', () => {
  for (const curve of ['Graph("y=1")', 'Segment((0,0),(1,2))', 'Circle((0,0),2)',
    'Graph("y=x^2")', 'Graph("x^2-y^2=1")', 'Circle((0,0),0)']) {
    for (const scale of [30, 120]) {
      const { ctx, marks } = drawing()
      // Point rows must not shift the selected curve index during rendering.
      const graphs = createDocument(`(3,3)\nGraph("x=3")\n${curve}`).result.graphs
      draw(ctx, { center: { x: 0, y: 0 }, scale, width: 800, height: 600 },
        graphs, new Set([2]))
      const glows = marks.filter(mark => mark.style === glow)
      assert.ok(glows.length > 0, curve)
      for (const mark of glows) {
        assert.equal(mark.kind, 'stroke')
        assert.equal(mark.width, 8)
        const normal = marks.find(other => other.style === ink && other.width === 2 &&
          JSON.stringify(other.path) === JSON.stringify(mark.path))
        assert.ok(normal, curve)
        assert.ok(marks.indexOf(mark) < marks.indexOf(normal))
      }
      assert.equal(marks.filter(mark => mark.style === ink && mark.kind === 'stroke').length, glows.length + 1)
    }
  }
})

test('custom colors, diameters, thicknesses, and labels render independently in screen pixels', async () => {
  const { defaultAttributes } = await import(moduleUrl('src/presentation/attributes.ts'))
  for (const scale of [30, 120]) {
    for (const dpr of [1, 3]) {
      const { ctx, marks, text } = drawing()
      const view = { center: { x: 0, y: 0 }, scale, width: 800, height: 600 }
      ctx.canvas.width = view.width * dpr
      ctx.canvas.height = view.height * dpr
      const graphs = createDocument('P=(0,0)\nQ=P\ng=Graph("y=1")\n(2,0)').result.graphs
      const objects = graphs.map((graph, index) => ({ ...graph, attributes: {
        ...defaultAttributes,
        color: index === 2 ? '#3565b0' : '#c74440',
        size: index === 0 ? 30 : 8,
        thickness: 9,
        labelVisible: index !== 1,
        label: index === 0 ? 'Center' : index === 3 ? 'Custom' : undefined,
      } }))
      draw(ctx, view, objects, new Set([0, 2]), [
        { text: 'Speed', color: '#38834a', anchor: { x: 40, y: 40 } },
      ])
      const dot = marks.find(mark => mark.kind === 'fill' && mark.style === '#c74440')
      assert.deepEqual(dot.path, [['arc', 400, 300, 15, 0, 2 * Math.PI]])
      const curve = marks.find(mark => mark.kind === 'stroke' && mark.style === '#3565b0')
      assert.equal(curve.width, 9)
      const glow = marks.find(mark => mark.kind === 'stroke' && mark.style === '#3565b040')
      assert.deepEqual(glow.path, curve.path)
      assert.ok(glow.width > curve.width)
      assert.deepEqual(text.filter(mark => mark.kind === 'fillText' && mark.style !== '#76848c').map(mark => [mark.name, mark.style]), [
        ['Center', '#c74440'], ['g', '#3565b0'], ['Custom', '#c74440'], ['Speed', '#38834a'],
      ])
    }
  }
})

test('point picking has a generous CSS-pixel margin across point sizes, zoom, and DPR', async () => {
  const { hitTestEquations, hitTestPoints } = await import(moduleUrl('src/canvas/rendering/hit-test.ts'))
  const { defaultAttributes } = await import(moduleUrl('src/presentation/attributes.ts'))
  const equations = createDocument('P=(1,2)').result.graphs.map(graph => graph.equation)
  for (const scale of [30, 120]) for (const dpr of [1, 3]) {
    const { ctx } = drawing()
    const view = { center: { x: -1, y: 1 }, scale, width: 800, height: 600 }
    ctx.canvas.width = view.width * dpr
    ctx.canvas.height = view.height * dpr
    let circle
    ctx.arc = (...args) => { circle = args }
    ctx.isPointInPath = (x, y) => Math.hypot(x - circle[0], y - circle[1]) <= circle[2]
    const center = toScreen(equations[0].point, view)
    for (const [size, inside, outside] of [[4, 15, 17], [8, 15, 17], [30, 24, 26]]) {
      const attributes = () => ({ ...defaultAttributes, size })
      for (const [offset, hit] of [[inside, true], [outside, false]]) {
        const pointer = { x: center.x + offset, y: center.y }
        assert.equal(hitTestPoints(ctx, view, equations, pointer, attributes), hit ? 0 : undefined)
        assert.deepEqual(hitTestEquations(ctx, view, equations, pointer, attributes), hit ? [0] : [])
      }
    }
  }
})

test('wide curves can be picked at their visible edge', async () => {
  const { hitTestEquations } = await import(moduleUrl('src/canvas/rendering/hit-test.ts'))
  const { defaultAttributes } = await import(moduleUrl('src/presentation/attributes.ts'))
  const { ctx } = drawing()
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  const equations = createDocument('Graph("y=0")').result.graphs.map(graph => graph.equation)
  ctx.isPointInStroke = (_x, y) => Math.abs(y - 300) <= ctx.lineWidth / 2
  assert.deepEqual(hitTestEquations(ctx, view, equations, { x: 400, y: 308 }), [])
  assert.deepEqual(hitTestEquations(ctx, view, equations, { x: 400, y: 308 },
    () => ({ ...defaultAttributes, thickness: 16 })), [0])
})

test('regions fill closed paths with even-odd parity and opacity beneath curves and points at every DPR', async () => {
  const { defaultAttributes } = await import(moduleUrl('src/presentation/attributes.ts'))
  for (const scale of [30, 120]) {
    for (const dpr of [1, 3]) {
      const { ctx, marks, text } = drawing()
      const view = { center: { x: 0, y: 0 }, scale, width: 800, height: 600 }
      ctx.canvas.width = view.width * dpr
      ctx.canvas.height = view.height * dpr
      const graphs = createDocument('P=(0,0)\nGraph("y=1")\nr=Region((-2,-1),(2,1),(-2,1),(2,-1))\nGraph("x=1")').result.graphs
      const objects = graphs.map(graph => ({ ...graph, attributes: {
        ...defaultAttributes, color: graph.row === 3 ? '#c74440' : ink,
        fillColor: 'boundary', fillStyle: 'solid', opacity: 0.65, labelVisible: false,
      } }))
      draw(ctx, view, objects, new Set([3]))
      const fill = marks.find(mark => mark.style === '#c74440')
      assert.equal(fill.kind, 'fill')
      assert.equal(fill.rule, 'evenodd')
      assert.equal(fill.alpha, 0.65)
      assert.deepEqual(fill.path, [
        ['moveTo', 400 - 2 * scale, 300 + scale],
        ['lineTo', 400 + 2 * scale, 300 - scale],
        ['lineTo', 400 - 2 * scale, 300 - scale],
        ['lineTo', 400 + 2 * scale, 300 + scale], ['closePath'],
      ])
      assert.ok(marks.filter(mark => mark.style === ink).every(mark => marks.indexOf(mark) > marks.indexOf(fill)))
      const selected = marks.find(mark => mark.style === glow)
      const selectedPath = marks.find(mark => mark.style === ink && JSON.stringify(mark.path) === JSON.stringify(selected.path))
      assert.ok(selectedPath, 'region rows must not shift curve selection indices')
      assert.equal(text.filter(mark => mark.name === 'r').length, 0)
    }
  }
})

test('region labels default off and center on stable interior anchors when enabled', async () => {
  const { defaultAttributes } = await import(moduleUrl('src/presentation/attributes.ts'))
  const graphs = createDocument('r=Region((-2,-1),(2,-1),(2,1),(-2,1))').result.graphs
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  let result = drawing()
  draw(result.ctx, view, graphs)
  assert.ok(!result.text.some(mark => mark.name === 'r'))
  for (const scale of [30, 120]) {
    result = drawing()
    draw(result.ctx, { ...view, scale }, graphs.map(graph => ({ ...graph, attributes: {
      ...defaultAttributes, labelVisible: true, label: 'Area', color: '#8055ad', opacity: 0,
    } })), new Set([0]))
    const label = result.text.find(mark => mark.kind === 'fillText' && mark.name === 'Area')
    assert.deepEqual([label.x, label.y], [386, 307])
    assert.equal(label.style, '#8055ad')
    assert.ok(result.marks.some(mark => mark.kind === 'stroke' && mark.style === '#8055ad40'))
    assert.ok(!result.marks.some(mark => mark.kind === 'fill'))
  }
})

test('region picking shares its closed fill path and even-odd rule, while point hits retain priority', async () => {
  const { hitTestEquations } = await import(moduleUrl('src/canvas/rendering/hit-test.ts'))
  const { ctx } = drawing()
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  const filled = () => ({ ...defaultAttributes, fillColor: 'boundary' })
  // This square traversed twice has winding number two and an empty even-odd interior.
  const graphs = createDocument('Region((-2,-2),(2,-2),(2,2),(-2,2),(-2,-2),(2,-2),(2,2),(-2,2))').result.graphs
  let path = [], closed = false, fillRules = []
  ctx.beginPath = () => { path = []; closed = false }
  ctx.moveTo = ctx.lineTo = (x, y) => path.push({ x, y })
  ctx.closePath = () => { closed = true }
  ctx.isPointInStroke = () => false
  ctx.isPointInPath = (x, y, rule) => {
    fillRules.push(rule)
    if (rule !== 'evenodd') return true // A point hit.
    assert.equal(closed, true)
    let crossings = 0
    for (let i = 0; i < path.length; i++) {
      const a = path[i], b = path[(i + 1) % path.length]
      if ((a.y > y) !== (b.y > y) && x < a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y)) crossings++
    }
    return crossings % 2 === 1
  }
  assert.deepEqual(hitTestEquations(ctx, view, graphs.map(graph => graph.equation), { x: 400, y: 300 }, filled), [])
  assert.deepEqual(fillRules, ['evenodd'])
  const bowtie = createDocument('Region((-2,-1),(2,1),(-2,1),(2,-1))').result.graphs[0].equation
  assert.deepEqual(hitTestEquations(ctx, view, [bowtie], { x: 400, y: 270 }, filled), [0])
  assert.deepEqual(hitTestEquations(ctx, view, [bowtie], { x: 500, y: 300 }, filled), [])
  const point = { kind: 'point', point: { x: 0, y: 0.5 } }
  fillRules = []
  assert.deepEqual(hitTestEquations(ctx, view, [point, bowtie, point], { x: 400, y: 270 }), [2])
  assert.deepEqual(fillRules, [undefined])
})

test('picking selects one object by geometry layer, then reverse definition order within that layer', async () => {
  const { hitTestEquations } = await import(moduleUrl('src/canvas/rendering/hit-test.ts'))
  const point = { kind: 'point', point: { x: 0, y: 0 } }
  const line = { kind: 'line', line: { a: 0, b: 1, c: 0 } }
  const conic = { kind: 'conic', conic: { a: 1, b: 0, c: 1, d: 0, e: 0, f: -1 } }
  const region = { kind: 'region', points: [{ x: -2, y: -2 }, { x: 2, y: -2 }, { x: 0, y: 2 }] }
  for (const scale of [30, 120]) for (const dpr of [1, 3]) {
    const { ctx } = drawing()
    const view = { center: { x: 0, y: 0 }, scale, width: 800, height: 600 }
    ctx.canvas.width = view.width * dpr
    ctx.canvas.height = view.height * dpr
    let pointsHit = true, curvesHit = true, regionsHit = true, saves = 0
    ctx.save = () => saves++
    ctx.restore = () => saves--
    ctx.isPointInPath = (_x, _y, rule) => rule === 'evenodd' ? regionsHit : pointsHit
    ctx.isPointInStroke = () => curvesHit
    const pick = equations => {
      const result = hitTestEquations(ctx, view, equations, { x: 400, y: 300 },
        () => ({ ...defaultAttributes, fillColor: 'boundary' }))
      assert.equal(saves, 0, 'restore Canvas state on every return path')
      return result
    }
    assert.deepEqual(pick([point, line, conic, region]), [0], 'an earlier point beats later curves and fills')
    assert.deepEqual(pick([point, line, point, region]), [2], 'later points win point ties')
    pointsHit = false
    assert.deepEqual(pick([point, line, conic, region]), [2], 'an earlier curve beats a later fill')
    assert.deepEqual(pick([conic, region, line]), [2], 'lines and conics share the curve layer')
    curvesHit = false
    assert.deepEqual(pick([region, line, region]), [2], 'later fills win region ties')
    regionsHit = false
    assert.deepEqual(pick([point, line, conic, region]), [])
  }
})
