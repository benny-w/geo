/* Equality marks retain geometric anchors and CSS-pixel dimensions across views. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { markerPaths } = await import(moduleUrl('src/canvas/rendering/markers.ts'))
const { objectPaths } = await import(moduleUrl('src/canvas/rendering/paths.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { attributeObject, attributeTargets } = await import(moduleUrl('src/presentation/objects.ts'))
const { defaultAttributes } = await import(moduleUrl('src/presentation/attributes.ts'))
const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`)
const geometry = source => createDocument(source).result.graphs[0].equation

test('segment ticks stay centered on actual endpoints even when the viewport clips most of the segment', () => {
  for (const source of ['Segment((-20,0),(20,0))', 'Segment((0,-20),(0,20))', 'Segment((-20,-20),(20,20))']) {
    const segment = geometry(source)
    for (const scale of [12, 60, 300]) for (const center of [{ x: 0, y: 0 }, { x: 12, y: 8 }]) {
      const paths = markerPaths(segment, { ...view, scale, center }, { ...defaultAttributes, markerStyle: 'ticks', markerCount: 3, markerSize: 12 })
      assert.equal(paths.length, 3)
      const centers = paths.map(({ points: [a, b] }) => {
        near(Math.hypot(b.x - a.x, b.y - a.y) * scale, 12)
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
        near(segment.line.a * mid.x + segment.line.b * mid.y, segment.line.c)
        near((b.x - a.x) * segment.line.b - (b.y - a.y) * segment.line.a, 0)
        return mid
      })
      near(centers.reduce((sum, p) => sum + p.x, 0), 0)
      near(centers.reduce((sum, p) => sum + p.y, 0), 0)
    }
  }
})

test('styles have distinct strokes and short or empty segments never produce nonfinite marks', () => {
  const segment = geometry('Segment((0,0),(0.001,0))')
  for (const style of ['ticks', 'slashes', 'crosses']) {
    const paths = markerPaths(segment, view, { ...defaultAttributes, markerStyle: style, markerCount: 4 })
    assert.equal(paths.length, style === 'crosses' ? 8 : 4)
    for (const { points } of paths) {
      assert.ok(points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)))
      if (style !== 'ticks') assert.notEqual(points[0].x, points[1].x)
    }
  }
  for (const source of ['Line((0,0),(1,0))', 'Ray((0,0),(1,0))', 'Circle((0,0),1)']) {
    assert.deepEqual(markerPaths(geometry(source), view, { ...defaultAttributes, markerStyle: 'ticks' }), [])
  }
  const empty = { ...segment, inequality: { axis: 'x', min: 2, max: 1 } }
  const singleton = { ...segment, inequality: { axis: 'x', min: 0, max: 0 } }
  for (const equation of [empty, singleton]) assert.deepEqual(markerPaths(equation, view, { ...defaultAttributes, markerStyle: 'ticks' }), [])
})

test('angle arcs follow clockwise and reflex display sweeps and include exactly the requested count', () => {
  const angle = geometry('Angle((1,0),(0,0),(0,-1))')
  for (const scale of [20, 100]) for (const angleDisplay of ['smaller', 'directional']) for (const markerCount of [1, 2, 3, 4]) {
    const paths = objectPaths(angle, { ...view, scale }, { ...defaultAttributes, markerStyle: 'arcs', markerCount, markerSize: 12, angleDisplay })
    const arcs = paths.filter(p => p.kind === 'arc')
    assert.equal(arcs.length, markerCount)
    arcs.forEach((arc, i) => {
      near(arc.radius * scale, 14 * 1.2 + i * 6)
      near(arc.sweep, angleDisplay === 'smaller' ? -Math.PI / 2 : 3 * Math.PI / 2)
    })
  }
})

test('right-angle equality ticks cross a circular marker and narrow-angle ticks remain inside the sweep', () => {
  for (const sweep of [Math.PI / 2, -Math.PI / 2, 0.001, -0.001]) {
    const angle = { kind: 'angle', vertex: { x: 0, y: 0 }, start: 0, sweep }
    const paths = objectPaths(angle, view, { ...defaultAttributes, markerStyle: 'ticks', markerCount: 4 })
    assert.equal(paths[0].kind, 'arc')
    assert.equal(paths.length, 5)
    for (const { points: [a, b] } of paths.slice(1)) {
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      near(Math.hypot(mid.x, mid.y), paths[0].radius)
      const t = Math.atan2(mid.y, mid.x)
      assert.ok(t >= Math.min(0, sweep) && t <= Math.max(0, sweep))
    }
  }
  const zero = { kind: 'angle', vertex: { x: 0, y: 0 }, start: 0, sweep: 0 }
  assert.deepEqual(markerPaths(zero, view, { ...defaultAttributes, markerStyle: 'arcs', markerCount: 4 }), [])
})

test('only segment and angle rows expose equality mark attributes, including aliases and extracted segments', () => {
  const result = createDocument('s=Segment((0,0),(2,0))\nt=s\nitems=[s]\nitems[0]\nLine((0,0),(1,0))\nRay((0,0),(1,0))\nAngle((1,0),(0,0),(0,1))\na,b,c,p=Polygon((0,0),(1,0),(0,1))').result
  for (const row of [1, 2, 4, 7]) assert.equal(attributeObject(result, row).marker, true)
  for (const row of [5, 6, 8]) assert.ok(!attributeObject(result, row).marker)
  assert.deepEqual(attributeTargets(result).filter(target => target.segment && target.kind !== 'polygon').map(target => target.row), [1, 2, 4])
})
