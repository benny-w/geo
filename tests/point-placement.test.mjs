/* Tests screen-space snapping, curve bounds, intersection priority, and document constraints. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { pointPlacement } = await import(moduleUrl('src/canvas/point-placement.ts'))
const { toScreen } = await import(moduleUrl('src/canvas/view.ts'))
const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
const near = (actual, expected) => assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) < 1e-12)

function place(document, point, currentView = view) {
  return pointPlacement(toScreen(point, currentView), currentView, document.placementCurves)
}

test('free placements match source rounding and curve snapping stays six CSS pixels across views', () => {
  const document = createDocument('g=Graph("y=0")')
  for (const scale of [12, 60, 240]) {
    const current = { ...view, scale, center: { x: 1, y: 1 } }
    const snapped = place(document, { x: 2, y: 5 / scale }, current)
    near(snapped.point, { x: 2, y: 0 })
    assert.equal(snapped.constraint.kind, 'curve')
    const free = place(document, { x: 1 / 3, y: 7 / scale }, current)
    assert.equal(free.constraint, undefined)
    assert.equal(free.point.x, 0.3333)
    document.appendPoint(free.point)
    near(document.result.graphs.at(-1).equation.point, free.point)
  }
})

test('curve snaps create constrained points with full precision, retained parameters, and snapshot recovery', () => {
  const document = createDocument('O=(0,0)\nr=1\nw=Circle(O,r)')
  const snapped = place(document, { x: 0.8, y: 0.61 })
  assert.equal(snapped.constraint.kind, 'curve')
  const before = document.snapshot()
  document.appendPoint(snapped.point, snapped.constraint)
  assert.ok(document.source.endsWith('A = Point(w)'))
  const p = document.result.variables.get('A').point
  near(p, snapped.point)
  assert.ok(document.result.editablePoints.has(4))
  assert.equal(document.result.pointInputs.get(4).parameters[0].kind, 'conic')
  const saved = document.snapshot()
  document.updateSource(document.source.replace('r=1', 'r=2'))
  near(document.result.variables.get('A').point, { x: 2 * p.x, y: 2 * p.y })
  document.restore(before)
  assert.equal(document.result.variables.has('A'), false)
  document.restore(saved)
  near(document.result.variables.get('A').point, p)
  document.beginPointMove(4).move({ x: -3, y: 0 })
  near(document.result.variables.get('A').point, { x: -1, y: 0 })
})

test('snapping clamps segment endpoints and ignores empty curves', () => {
  const document = createDocument('s=Segment((0,0),(2,0))\ne=Graph("x^2+y^2=-1")')
  const snapped = place(document, { x: 2.08, y: 0.03 })
  near(snapped.point, { x: 2, y: 0 })
  assert.equal(snapped.constraint.curve.reference, 's')
  assert.equal(place(document, { x: 2.2, y: 0 }).constraint, undefined)
  assert.equal(place(document, { x: -3, y: 2 }).constraint, undefined)
})

test('intersections win over closer individual projections and keep the selected solver root index', () => {
  const document = createDocument('r=2\nc=Circle((0,0),r)\nl=Graph("y=0")')
  const snap = place(document, { x: 2.05, y: 0.04 })
  assert.equal(snap.constraint.kind, 'intersection')
  assert.equal(snap.constraint.index, 0)
  near(snap.point, { x: 2, y: 0 })
  document.appendPoint(snap.point, snap.constraint)
  assert.ok(document.source.endsWith('A = Intersect(c, l, 1)'))
  near(document.result.variables.get('A').point, snap.point)
  assert.equal(document.beginPointMove(4), undefined)
  document.updateSource(document.source.replace('r=2', 'r=3'))
  near(document.result.variables.get('A').point, { x: 3, y: 0 })
})

test('nearby nonintersecting and coincident curves fall back to curve snaps without errors', () => {
  for (const source of ['a=Graph("y=0")\nb=Graph("y=0.1")', 'a=Circle((0,0),1)\nb=a']) {
    const document = createDocument(source)
    const snapped = place(document, source.includes('Circle') ? { x: 1.02, y: 0 } : { x: 0, y: 0.04 })
    assert.equal(snapped.constraint.kind, 'curve')
    document.appendPoint(snapped.point, snapped.constraint)
    assert.deepEqual(document.result.errors, [])
  }
  const document = createDocument('a=Graph("y=0")\nb=Graph("y=0.001x")')
  assert.equal(place(document, { x: 4, y: 0.002 }).constraint.kind, 'curve', 'distant intersections must not attract the pointer')
})

test('segment extensions do not create false intersection snaps; tangencies do snap', () => {
  const segment = createDocument('a=Segment((0,0),(1,0))\nb=Graph("x=1.1")')
  assert.equal(place(segment, { x: 1.09, y: 0.01 }).constraint.kind, 'curve')
  const tangent = createDocument('a=Circle((0,0),1)\nb=Graph("y=1")')
  const snap = place(tangent, { x: 0.03, y: 1.02 })
  assert.equal(snap.constraint.kind, 'intersection')
  near(snap.point, { x: 0, y: 1 })
})

test('standalone curves, aliases, extracted curves, and named polygon edges retain source references', () => {
  const document = createDocument('Graph("y=0")\na=Circle((0,0),1)\nb=a\nitems=[Line((0,0),(0,1))]\nc=items[0]\nu,v,w,p=Polygon((2,2),(3,2),(2,3))')
  assert.deepEqual(document.placementCurves.map(curve => curve.reference), ['Graph("y=0")', 'a', 'b', 'c', 'u', 'v', 'w'])
  const snap = place(document, { x: 4, y: 0.03 })
  document.appendPoint(snap.point, snap.constraint)
  assert.ok(document.source.endsWith('A = Point(Graph("y=0"))'))
  near(document.result.variables.get('A').point, { x: 4, y: 0 })
})

test('placements close previewed standalone curves and polygon edges before nesting their references', () => {
  for (const [source, point, reference] of [
    ['Circle((0,0),1', { x: 1, y: 0 }, 'Circle((0,0),1)'],
    ['[Circle((0,0),1)][0', { x: 1, y: 0 }, '[Circle((0,0),1)][0]'],
    ['Polygon((0,0),(2,0),(0,2', { x: 1, y: 0 }, 'Polygon((0,0),(2,0),(0,2))[0]'],
  ]) {
    const document = createDocument(source)
    const snap = place(document, point)
    assert.equal(snap.constraint.kind, 'curve')
    assert.equal(snap.constraint.curve.reference, reference)
    const row = document.appendPoint(snap.point, snap.constraint)
    assert.deepEqual(document.result.errors, [])
    assert.ok(document.source.startsWith(`${source}\n`))
    near(document.result.lineValues.get(row).point, point)
  }
})

test('new constrained placements override stale name parameters, even when the old angle is a pole', () => {
  const document = createDocument('w=Circle((0,0),1)\nA=Point(w)')
  document.beginPointMove(2).move({ x: -1, y: 0 })
  document.updateSource('w=Graph("y^2=4x")')
  const snap = place(document, { x: 1.02, y: 2 })
  document.appendPoint(snap.point, snap.constraint)
  assert.deepEqual(document.result.errors, [])
  assert.ok(document.source.endsWith('A = Point(w)'))
  near(document.result.variables.get('A').point, snap.point)
})

test('unnamed polygon edges stay linked through polygon aliases and indexed lists', () => {
  const document = createDocument('O=(0,0)\np=Polygon(O,(2,0),(0,2))\nq=p\nitems=[p]\nitems[0]')
  assert.deepEqual(document.placementCurves.map(curve => curve.reference), [
    'p[0]', 'p[1]', 'p[2]', 'q[0]', 'q[1]', 'q[2]', 'items[0][0]', 'items[0][1]', 'items[0][2]',
  ])
  const snapped = place(document, { x: 1, y: 0.03 })
  document.appendPoint(snapped.point, snapped.constraint)
  assert.ok(document.source.endsWith('A = Point(items[0][0])'))
  near(document.result.variables.get('A').point, { x: 1, y: 0 })
  document.beginPointMove(1).move({ x: 0, y: -2 })
  near(document.result.variables.get('A').point, { x: 1, y: -1 })
})
