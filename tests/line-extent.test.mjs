/* Display extents use proven incidence and leave mathematical curves intact. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { pointsOnLine, lineDisplayGeometry, lineExtentAfterPointChanges } = await import(moduleUrl('src/presentation/line-extent.ts'))
const { curvePaths } = await import(moduleUrl('src/geometry/curves.ts'))
const { hitTestRectangle, hitTestEquations } = await import(moduleUrl('src/canvas/rendering/hit-test.ts'))
const { pointPlacement } = await import(moduleUrl('src/canvas/point-placement.ts'))
const bounds = { left: -10, right: 10, bottom: -10, top: 10 }
const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }

test('endpoint choices follow constructions, aliases and extracted lists, excluding accidental overlap', () => {
  const doc = createDocument('A=(-2,0)\nB=(2,0)\ng=Line(A,B)\nh=g\nP=Point(h)\nc=Circle((0,0),3)\nxs=IntersectList(g,c)\nX=xs[1]\nF=Foot((1,2),g)\nQ=A\nAccidental=(1,0)\nPoint(g)')
  assert.deepEqual(doc.result.errors, [])
  const g = doc.result.variables.get('g').equation
  assert.deepEqual(pointsOnLine(doc.result, g).map(point => point.label), ['A', 'B', 'P', 'X', 'F', 'Q', 'Point (row 12)'])
  assert.deepEqual(pointsOnLine(doc.result, doc.result.variables.get('h').equation), pointsOnLine(doc.result, g))
})

test('reconstructed lines recognize inline intersections in either definition order', () => {
  for (const line of ['Line(A,I)', 'Line(I,A)', 'Line(ends[0],ends[1])']) {
    for (const intersection of ['X=Intersect(Line(A,I),Line(I_b,J_c))',
      'xs=IntersectList(Line(A,I),Line(I_b,J_c))\nX=xs[0]']) {
      for (const rows of [[intersection, `ai=${line}`], [`ai=${line}`, intersection]]) {
        const doc = createDocument(`A=(-2,0)\nI=(1,0)\nI_b=(3,-1)\nJ_c=(3,1)\nends=[I,A]\n${rows.join('\n')}`)
        assert.deepEqual(doc.result.errors, [])
        const equation = doc.result.variables.get('ai').equation
        const points = pointsOnLine(doc.result, equation)
        assert.deepEqual(points.map(point => point.label), ['A', 'I', 'X'])
        assert.deepEqual(lineDisplayGeometry(equation, { mode: 'outermost' }, points).inequality,
          { axis: 'x', min: -2, max: 3 })
      }
    }
  }
})

test('two proven points determine a line through movement, cancellation and invalid-row recovery', () => {
  const doc = createDocument('A=(-2,0)\nI=(1,0)\nX=Intersect(Line(A,I),Line((3,-1),(3,5)))\nai=Line(A,X)')
  const check = () => {
    assert.deepEqual(doc.result.errors, [])
    const equation = doc.result.variables.get('ai').equation
    assert.deepEqual(pointsOnLine(doc.result, equation).map(point => point.label), ['A', 'I', 'X'])
    assert.deepEqual(lineDisplayGeometry(equation, { mode: 'outermost' }, pointsOnLine(doc.result, equation)).inequality,
      { axis: 'x', min: -2, max: 3 })
  }
  check()
  const move = doc.beginPointMove(2)
  move.move({ x: 1, y: 1 })
  check()
  move.cancel()
  check()
  const source = doc.source
  doc.updateSource(source.replace('I=(1,0)', 'I=A'))
  assert.ok(doc.result.errors.length > 0)
  doc.updateSource(source)
  check()
})

test('coincident coordinates and bounded lines do not share infinite-line incidence', () => {
  const doc = createDocument('A=(-2,0)\nB=(2,0)\nX=Intersect(Line(A,B),Line((4,-1),(4,1)))\nC=(-2,0)\nD=(2,0)\ng=Line(C,D)\ns=Segment(A,B)\nr=Ray(A,B)')
  assert.deepEqual(doc.result.errors, [])
  for (const [name, labels] of [['g', ['C', 'D']], ['s', ['A', 'B']], ['r', ['A', 'B']]]) {
    const equation = doc.result.variables.get(name).equation
    assert.deepEqual(pointsOnLine(doc.result, equation).map(point => point.label), labels)
  }
})

test('chosen endpoints follow movement; outermost uses geometric order on steep and reversed lines', () => {
  for (const [a, b, axis] of [['(0,-2)', '(0,3)', 'y'], ['(3,3)', '(-2,-2)', 'x']]) {
    const doc = createDocument(`A=${a}\nB=${b}\ng=Line(A,B)\nP=Point(g)`)
    const line = () => doc.result.variables.get('g').equation
    const display = extent => lineDisplayGeometry(line(), extent, pointsOnLine(doc.result, line()))
    assert.equal(display(undefined), line())
    assert.equal(display({ mode: 'screen' }), line())
    assert.deepEqual(display({ mode: 'outermost' }).inequality, { axis, min: -2, max: 3 })
    doc.beginPointMove(4).move(axis === 'y' ? { x: 0, y: 6 } : { x: 6, y: 6 })
    assert.deepEqual(display({ mode: 'outermost' }).inequality, { axis, min: -2, max: 6 })
    assert.deepEqual(display({ mode: 'points', from: 'name:B', to: 'name:A' }).inequality, { axis, min: -2, max: 3 })
    assert.equal(line().inequality, undefined)
  }
})

test('missing endpoints hide the segment and recover without changing the saved extent', () => {
  const doc = createDocument('A=(-2,0)\nB=(2,0)\ng=Line(A,B)\nP=Point(g)')
  const extent = { mode: 'points', from: 'name:P', to: 'name:B' }
  const paths = () => {
    const line = doc.result.variables.get('g').equation
    return curvePaths(lineDisplayGeometry(line, extent, pointsOnLine(doc.result, line)), bounds, 0.01)
  }
  assert.deepEqual(paths()[0].points, [{ x: 0, y: 0 }, { x: 2, y: 0 }])
  doc.updateSource(doc.source.replace('P=Point(g)', 'P=bad('))
  assert.deepEqual(paths(), [])
  doc.updateSource(doc.source.replace('P=bad(', 'P=Point(g)'))
  assert.equal(paths().length, 1)
  const graph = createDocument('g=Graph("y=0")').result.variables.get('g').equation
  assert.deepEqual(curvePaths(lineDisplayGeometry(graph, { mode: 'outermost' }, []), bounds, 0.01), [])
})

test('drawing paths, click picking, box picking, and snapping respect display endpoints', () => {
  const doc = createDocument('A=(-2,0)\nB=(2,0)\ng=Line(A,B)')
  const curve = doc.result.variables.get('g')
  const equation = lineDisplayGeometry(curve.equation, { mode: 'outermost' }, pointsOnLine(doc.result, curve.equation))
  assert.deepEqual(curvePaths(equation, bounds, 0.01)[0].points, [{ x: -2, y: 0 }, { x: 2, y: 0 }])
  assert.deepEqual(hitTestRectangle(view, [equation], { left: 580, right: 650, top: 290, bottom: 310 }), [])
  assert.deepEqual(hitTestRectangle(view, [equation], { left: 350, right: 450, top: 290, bottom: 310 }), [0])
  let start, end
  const ctx = { save() {}, restore() {}, setTransform() {}, setLineDash() {}, beginPath() {},
    moveTo(x, y) { start = { x, y } }, lineTo(x, y) { end = { x, y } },
    isPointInStroke(x, y) { return x >= start.x && x <= end.x && Math.abs(y - start.y) <= 6 } }
  assert.deepEqual(hitTestEquations(ctx, view, [equation], { x: 600, y: 300 }), [])
  assert.deepEqual(hitTestEquations(ctx, view, [equation], { x: 400, y: 300 }), [0])
  const placementCurve = { ...curve, displayEquation: equation, row: 3, reference: 'g' }
  assert.equal(pointPlacement({ x: 600, y: 300 }, view, [placementCurve]).constraint, undefined)
  assert.equal(pointPlacement({ x: 400, y: 300 }, view, [placementCurve]).constraint.curve.equation, curve.equation)
  assert.equal(curve.equation.inequality, undefined)
})

test('segment and ray bounds are preserved even with a cached line setting', () => {
  for (const kind of ['Segment', 'Ray']) {
    const equation = createDocument(`g=${kind}((0,0),(1,1))`).result.graphs[0].equation
    assert.equal(lineDisplayGeometry(equation, { mode: 'outermost' }, []), equation)
  }
})

test('outermost arrows extend fourteen pixels at any zoom, share picking paths, and leave chosen segments exact', async () => {
 const { objectPaths } = await import(moduleUrl('src/canvas/rendering/paths.ts'))
 const { defaultAttributes } = await import(moduleUrl('src/presentation/attributes.ts'))
 const { toScreen } = await import(moduleUrl('src/canvas/view.ts'))
 for (const source of ['A=(-2,0)\nB=(2,0)', 'A=(0,-2)\nB=(0,2)', 'A=(-2,-2)\nB=(2,2)']) {
  const doc = createDocument(`${source}\ng=Line(A,B)`), geometry = doc.result.variables.get('g').equation
  const equation = lineDisplayGeometry(geometry, { mode: 'outermost' }, pointsOnLine(doc.result, geometry))
  const attributes = { ...defaultAttributes, lineExtent: { mode: 'outermost' } }
  for (const scale of [30, 60, 120]) {
   const camera = { ...view, width: 1200, height: 1000, scale, rotation: Math.PI / 6 }, paths = objectPaths(equation, camera, attributes)
   assert.equal(paths.length, 3)
   assert.deepEqual(objectPaths(equation, camera, { ...attributes, lineExtent: { mode: 'outermost', arrows: false } }), [paths[0]])
   const [shaft, left, right] = paths
   assert.deepEqual(shaft.points[0], left.points[1]); assert.deepEqual(shaft.points.at(-1), right.points[1])
   const screen = toScreen(left.points[1], camera), original = toScreen(doc.result.variables.get('A').point, camera)
   assert.ok(Math.abs(Math.hypot(screen.x - original.x, screen.y - original.y) - 14) < 1e-8)
   assert.deepEqual(hitTestRectangle(camera, [equation], { left: screen.x - 1, right: screen.x + 1, top: screen.y - 1, bottom: screen.y + 1 }, () => attributes), [0])
  }
  assert.equal(objectPaths(equation, view, { ...attributes, lineExtent: { mode: 'points' } }).length, 1)
  assert.equal(geometry.inequality, undefined)
 }
})

test('new outermost points consume extension distances in the line direction, including reversed and steep lines', async () => {
  const { outermostLine } = await import(moduleUrl('src/canvas/rendering/line-arrows.ts'))
  for (const source of ['A=(-2,0)\nB=(2,0)', 'A=(2,0)\nB=(-2,0)',
    'A=(0,-2)\nB=(0,2)', 'A=(0,2)\nB=(0,-2)', 'A=(-1,-3)\nB=(1,3)', 'A=(3,-3)\nB=(-3,3)']) {
    const doc = createDocument(`${source}\ng=Line(A,B)`)
    const equation = doc.result.variables.get('g').equation
    const before = pointsOnLine(doc.result, equation)
    const extent = { mode: 'outermost', startExtension: 2, endExtension: 3 }
    const tips = outermostLine(lineDisplayGeometry(equation, extent, before), view, { lineExtent: extent })
    const after = [...before,
      { reference: 'name:C', label: 'C', point: tips.a },
      { reference: 'name:D', label: 'D', point: tips.b }]
    const adjusted = lineExtentAfterPointChanges(equation, extent, before, after, 14 / view.scale)
    const next = outermostLine(lineDisplayGeometry(equation, adjusted, after), view, { lineExtent: adjusted })
    for (const key of ['a', 'b']) assert.ok(Math.hypot(next[key].x - tips[key].x, next[key].y - tips[key].y) < 1e-10)
    assert.ok(adjusted.startExtension < 1e-10)
    assert.ok(adjusted.endExtension < 1e-10)
    assert.equal(equation.inequality, undefined)
    assert.equal(lineExtentAfterPointChanges(equation, extent, before, before, 14 / view.scale), extent)
    const removed = lineExtentAfterPointChanges(equation, adjusted, after, before, 14 / view.scale)
    assert.ok(Math.abs(removed.startExtension - extent.startExtension) < 1e-10)
    assert.ok(Math.abs(removed.endExtension - extent.endExtension) < 1e-10)
  }
})
