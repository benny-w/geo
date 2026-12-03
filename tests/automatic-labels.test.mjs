/* Automatic label placement used by the Asymptote preview and export. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { labelLayouts, hitTestLabels } = await import(moduleUrl('src/canvas/rendering/labels.ts'))
const { positionLabels } = await import(moduleUrl('src/canvas/rendering/label-positioning.ts'))
const { objectPaths } = await import(moduleUrl('src/canvas/rendering/paths.ts'))
const { pathIntersectsBounds } = await import(moduleUrl('src/geometry/path-bounds.ts'))
const { toScreen, toWorld } = await import(moduleUrl('src/canvas/view.ts'))
const { defaultAttributes } = await import(moduleUrl('src/presentation/attributes.ts'))

const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
const context = () => ({ save() {}, restore() {}, measureText: text => ({ width: text.length * 7 }) })
const graphs = source => createDocument(source).result.graphs.map(graph => ({ ...graph,
  attributes: { ...defaultAttributes, labelVisible: graph.equation.kind === 'point' || graph.equation.kind === 'angle' },
}))
const center = layout => ({ x: (layout.bounds.left + layout.bounds.right) / 2, y: (layout.bounds.top + layout.bounds.bottom) / 2 })
const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`)

// Explicitly invoke the experimental algorithm; production rendering uses fixed offsets.
function automaticLayouts(ctx, view, objects) {
  const layouts = labelLayouts(ctx, view, objects)
  const automatic = layouts.flatMap(layout => {
    const object = objects.find(object => object.row === layout.row)
    if (!object || object.attributes.labelPosition === 'fixed' || object.attributes.labelPlacements?.[layout.key]) return []
    return [{ layout, ...(object.equation.kind === 'point' ? { pointRadius: object.attributes.size / 2 } : {}),
      radial: object.equation.kind === 'angle' }]
  })
  return positionLabels(view, objects, layouts, automatic)
}

test('triangle labels sit symmetrically outside the base and stay close through view changes and source ordering', () => {
  for (const boundary of ['Polygon(A,B,C)', 'Segment(B,C)\nSegment(B,A)\nSegment(A,C)']) {
    for (const definitions of ['A=(0,3)\nB=(-2,0)\nC=(2,0)', 'C=(2,0)\nA=(0,3)\nB=(-2,0)']) {
      const objects = graphs(`${definitions}\n${boundary}`)
      for (const scale of [30, 120]) for (const pan of [-1, 1]) {
        const current = { ...view, scale, center: { x: pan, y: 1 } }
        const labels = automaticLayouts(context(), current, objects)
        const at = name => labels.find(label => label.runs[0].text === name)
        const b = at('B'), c = at('C'), a = at('A')
        const p = center(b), q = center(c)
        near(p.x - b.anchor.x, -(q.x - c.anchor.x))
        near(p.y - b.anchor.y, q.y - c.anchor.y)
        near(Math.atan2(-(p.y - b.anchor.y), p.x - b.anchor.x), -3 * Math.PI / 4)
        near(Math.atan2(-(q.y - c.anchor.y), q.x - c.anchor.x), -Math.PI / 4)
        near(center(a).x, a.anchor.x)
        assert.ok(center(a).y < a.anchor.y)
        assert.ok(Math.hypot(p.x - b.anchor.x, p.y - b.anchor.y) < 24)
        assert.equal(hitTestLabels(labels, p), b)
      }
    }
  }
})

test('crowded labels avoid other labels, visible points, and a nearby line, including labels without names', () => {
  const objects = graphs('A=(0,0)\nB=(0.13,0)\nGraph("y=1/6")\n(0.4,0.4)')
  const labels = automaticLayouts(context(), view, objects)
  assert.equal(labels.length, 2)
  assert.ok(!overlaps(labels[0].bounds, labels[1].bounds))
  for (const label of labels) {
    const rect = label.bounds
    const first = toWorld({ x: rect.left - 1, y: rect.bottom + 1 }, view)
    const last = toWorld({ x: rect.right + 1, y: rect.top - 1 }, view)
    assert.ok(!pathIntersectsBounds(objectPaths(objects[2].equation, view)[0],
      { left: first.x, right: last.x, bottom: first.y, top: last.y }))
    for (const object of objects.filter(object => object.equation.kind === 'point')) {
      const point = toScreen(object.equation.point, view)
      const distance = Math.hypot(Math.max(rect.left - point.x, 0, point.x - rect.right),
        Math.max(rect.top - point.y, 0, point.y - rect.bottom))
      assert.ok(distance > 4)
    }
  }
  const alone = graphs('A=(0,0)')
  const hidden = objects.slice(1).map(object => ({ ...object, attributes: { ...object.attributes, hidden: true } }))
  assert.deepEqual(automaticLayouts(context(), view, [...alone, ...hidden]), automaticLayouts(context(), view, alone))
})

test('X stays close to its point when a nearby clear side beats a distant upper-right placement', () => {
  const objects = graphs(`A = (-4.547,-2.896)
B = (3.115,-2.971)
C = (-2.835,3.666)
c, a, b, t = Polygon(A, B, C)
E=Intersect(AngleBisector(A,B,C),b)
D=Intersect(AngleBisector(B,A,C),a)
ad=Segment(A,D)
be=Segment(B,E)
de=Segment(D,E)
L=(-1.73,0.36)
N=Point(Line(A,B))
X=Midpoint(L,N)
K=Intersect(PerpendicularBisector(L,N),Line(A,C))
M=Intersect(PerpendicularBisector(L,N),Line(B,C))
Restrict(N,Distance(K,X)==Distance(X,M))
d1, d2, d3, d4, d = Polygon(L, K, N, M)
Angle(B,A,C)
Angle(C,B,A)
pr=Segment(L,N)
qs=Segment(K,M)
Angle(K,L,M)`).map(object => ({ ...object, regionOutline: false }))
  // Font-sized metrics approximate Computer Modern, including its bottom baseline.
  const ctx = {
    font: '', save() {}, restore() {},
    measureText(text) {
      const size = parseFloat(this.font)
      const width = [...text].reduce((sum, character) => sum +
        (/\d/.test(character) ? 0.5 : character === '.' ? 0.278 : 0.828) * size, 0)
      return { width, actualBoundingBoxLeft: -0.024 * size, actualBoundingBoxRight: width - 0.024 * size,
        actualBoundingBoxAscent: 0.9 * size, actualBoundingBoxDescent: -0.217 * size }
    },
  }
  for (const fontSize of [14, 18, 24]) for (const scale of [40, 60, 80]) {
    const current = { ...view, width: 1200, height: 900, center: { x: -1, y: 0 }, scale }
    const labels = labelLayouts(ctx, current, objects, [], { automatic: true, fontSize })
    const x = labels.find(label => label.text === 'X')
    assert.ok(x, 'the supplied construction evaluates and labels X')
    const middle = center(x)
    assert.ok(Math.hypot(middle.x - x.anchor.x, middle.y - x.anchor.y) < 30,
      `X stays nearby at font size ${fontSize} and scale ${scale}`)
    for (const other of labels.filter(label => label !== x)) assert.ok(!overlaps(x.bounds, other.bounds))
    for (const object of objects) for (const path of objectPaths(object.equation, current, object.attributes)) {
      const padding = object.attributes.thickness / 2 + 2
      const first = toWorld({ x: x.bounds.left - padding, y: x.bounds.bottom + padding }, current)
      const last = toWorld({ x: x.bounds.right + padding, y: x.bounds.top - padding }, current)
      assert.ok(!pathIntersectsBounds(path, { left: first.x, right: last.x, bottom: first.y, top: last.y }),
        `X's closer label still clears ${object.name ?? object.equation.kind}`)
    }
  }
})

test('automatic captions keep their measured scripts inside the canvas; fixed and dragged placements retain offsets', () => {
  const objects = graphs('A=(-6.6,4.9)\nB=(0,0)\nC=(0,0)')
  objects[0].attributes.label = "Long_{52}^2'"
  objects[1].attributes.labelPosition = 'fixed'
  objects[2].attributes.labelPlacements = { '': { offset: { x: -42, y: 32 } } }
  const original = structuredClone(objects)
  const [a, b, c] = automaticLayouts(context(), view, objects)
  assert.ok(a.bounds.left >= 6 && a.bounds.right <= view.width - 6)
  assert.ok(a.bounds.top >= 6 && a.bounds.bottom <= view.height - 6)
  assert.deepEqual(b.origin, { x: 404, y: 296 })
  assert.deepEqual(c.origin, { x: 358, y: 332 })
  assert.deepEqual(objects, original, 'automatic layout is presentation only')
})

test('acute markers get modest continuous compensation and numeric labels clear the enlarged arcs', () => {
  for (const scale of [30, 120]) {
    let previous = Infinity
    for (const degrees of [0.01, 5, 15, 30, 60, 90, 120, 180, 270]) {
      const sweep = degrees * Math.PI / 180
      const equation = { kind: 'angle', vertex: view.center, start: -sweep / 2, sweep }
      const current = { ...view, scale }
      const path = objectPaths(equation, current)[0]
      const radius = path.kind === 'arc' ? path.radius * scale :
        Math.hypot(path.points[1].x - equation.vertex.x, path.points[1].y - equation.vertex.y) * scale
      assert.ok(radius >= 14 && radius <= 34)
      assert.ok(radius <= previous)
      if (degrees >= 90) near(radius, 14)
      previous = radius
      const [label] = labelLayouts(context(), current, [{ name: 'a', equation }])
      assert.deepEqual(label.runs.map(run => run.text), [`${degrees.toFixed(0)}°`])
      near(label.bounds.left - label.anchor.x, radius + 3)
      near(center(label).y, label.anchor.y)
    }
  }
})

test('right-angle squares follow rotated arms for both orientations, including directed angles', () => {
  for (const start of [0, 0.31, 2, -2]) for (const sign of [-1, 1]) for (const directed of [undefined, true]) {
    const equation = { kind: 'angle', vertex: { x: 2, y: -1 }, start, sweep: sign * Math.PI / 2, directed }
    const [path] = objectPaths(equation, view)
    assert.equal(path.kind, 'polyline')
    const [a, corner, b] = path.points
    near(a.x + b.x - equation.vertex.x, corner.x)
    near(a.y + b.y - equation.vertex.y, corner.y)
    near(Math.hypot(a.x - corner.x, a.y - corner.y), Math.hypot(b.x - corner.x, b.y - corner.y))
    near((a.x - corner.x) * (b.x - corner.x) + (a.y - corner.y) * (b.y - corner.y), 0)
    assert.equal(objectPaths({ ...equation, sweep: sign * (Math.PI / 2 + 0.001) }, view)[0].kind, 'arc')
  }
})
