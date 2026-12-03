/* Inversion domains, dynamic inverse definitions and gesture rollback. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { invertPoint, withinImage } = await import(moduleUrl('src/geometry/inversion.ts'))
const { curvePaths } = await import(moduleUrl('src/geometry/curves.ts'))
const { closestPoint } = await import(moduleUrl('src/geometry/projection.ts'))
const { intersectionPoints } = await import(moduleUrl('src/geometry/intersections.ts'))
const { regionContainsPoint } = await import(moduleUrl('src/geometry/regions.ts'))
const { regionFillPaths, inversionFillRegion } = await import(moduleUrl('src/geometry/region-paths.ts'))
const { prepareInvertedDocument } = await import(moduleUrl('src/presentation/inversion.ts'))
const { invertedProgram } = await import(moduleUrl('src/language/inverted-program.ts'))
const { defaultAttributes } = await import(moduleUrl('src/presentation/attributes.ts'))
const { encodeWorkspace, decodeWorkspace } = await import(moduleUrl('src/workspace-storage.ts'))
function run(source) { const result = runProgram(source); assert.deepEqual(result.errors, [], source); return result }
function near(p, q, tol = 1e-9) { assert.ok(p && q); assert.ok(Math.hypot(p.x - q.x, p.y - q.y) <= tol, JSON.stringify({ p, q })) }
const inversion = { center: { x: 0, y: 0 }, power: 4 }
const bounds = { left: -10, right: 10, bottom: -10, top: 10 }

test('point inversion overloads, negative inversion and circle reflection agree', () => {
  const result = run('O=(1,-2)\nc=Circle(O,3)\nA=(4,2)\nB=Invert(A,c)\nC=Invert(A,O,3)\nD=Reflect(A,c)\nE=NegativeInvert(A,O,3)\nF=Reflect(C,O)\nG=Invert(B,c)')
  near(result.variables.get('B').point, { x: 2.08, y: -0.56 })
  for (const name of ['C', 'D']) near(result.variables.get(name).point, result.variables.get('B').point)
  near(result.variables.get('E').point, result.variables.get('F').point)
  near(result.variables.get('G').point, result.variables.get('A').point)
  assert.equal(result.editablePoints.has(4), false)
})

test('lines and circles change families through the center and invert back exactly', () => {
  for (const source of ['Line((0,1),(1,1))', 'Line((0,0),(1,2))', 'Circle((1,0),1)', 'Circle((3,2),1)', 'Circle((0,0),2)']) {
    const result = run(`c=${source}\nd=Invert(c,(0,0),2)\ne=Invert(d,(0,0),2)`)
    assert.deepEqual(result.variables.get('e').equation, result.variables.get('c').equation)
  }
  const result = run('c=Invert(Circle((1,0),1),(0,0),2)\nd=Invert(Line((0,1),(1,1)),(0,0),2)')
  assert.equal(result.variables.get('c').equation.kind, 'line')
  assert.equal(result.variables.get('d').equation.kind, 'conic')
})

test('inverted bounded curves keep arcs and disconnected rays, including in projection and intersections', () => {
  const result = run('s=Invert(Segment((-1,0),(1,0)),(0,0),2)\na=Invert(Segment((0,1),(1,1)),(0,0),2)')
  const s = result.variables.get('s').equation, a = result.variables.get('a').equation
  assert.equal(withinImage(s, { x: 1, y: 0 }), false)
  assert.equal(withinImage(s, { x: 5, y: 0 }), true)
  assert.equal(withinImage(s, { x: 0, y: 0 }), false)
  assert.equal(curvePaths(s, bounds, 1e-4).length, 2)
  near(closestPoint(s, { x: 0.5, y: 0 }), { x: 4, y: 0 })
  assert.deepEqual(intersectionPoints(s, run('Graph("x=1")').lineValues.get(1).equation), [])
  near(closestPoint(a, { x: -1, y: 2 }), { x: 0, y: 4 })
  assert.ok(curvePaths(a, bounds, 1e-4).every(path => path.kind === 'arc'))
})

test('polygon images use inverse membership for exterior, concave and center-crossing regions', () => {
  for (const text of ['Region((-1,-1),(1,-1),(1,1),(-1,1))', 'Region((0,0),(2,0),(0,2))',
    'Region((1,1),(4,1),(4,4),(3,4),(3,2),(1,2))']) {
    const result = run(`r=${text}\ns=InversionImage(r,(0,0),2)`)
    const r = result.variables.get('r'), s = result.variables.get('s')
    for (let x = -5; x <= 5; x += 0.37) for (let y = -5; y <= 5; y += 0.41) {
      const point = { x, y }, original = invertPoint(point, inversion)
      assert.equal(regionContainsPoint(s, point), !!original && regionContainsPoint(r, original))
    }
    assert.ok(regionFillPaths(s, bounds, 0.05).length)
  }
  const region = run('InversionImage(Region((-1,-1),(1,-1),(1,1),(-1,1)),(0,0),2)').lineValues.get(1)
  assert.equal(regionContainsPoint(region, { x: 100, y: 0 }), true)
  assert.equal(regionContainsPoint(region, { x: 0.1, y: 0 }), false)
})

test('filled circles invert to exterior disks and half-planes with the correct side', () => {
  const result = run('a=Invert(Circle((0,0),2),(0,0),2)\nb=Invert(Circle((1,0),1),(0,0),2)')
  const exterior = inversionFillRegion(result.variables.get('a').equation)
  assert.equal(regionContainsPoint(exterior, { x: 3, y: 0 }), true)
  assert.equal(regionContainsPoint(exterior, { x: 1, y: 0 }), false)
  const halfplane = inversionFillRegion(result.variables.get('b').equation)
  assert.equal(regionContainsPoint(halfplane, { x: 3, y: 5 }), true)
  assert.equal(regionContainsPoint(halfplane, { x: 1, y: 0 }), false)
})

test('generated projects retain meaningful centers, coordinates, lengths, conditions and point inputs after reload', () => {
  const document = createDocument('O=(0,0)\nA=(2,0)\nB=(0,2)\nC=(2,2)\nG=Centroid(A,B,C)\nm=Midpoint(A,B)\nl=Distance(A,B)\nxA=A.x\nr=Region(A,B,C)\ncondition=IsContained(G,r)\nc=Circle(A,1)\nP=Point(c)\nF=FermatPoint(A,B,C)')
  // Use an available ETC center rather than depending on a named alias.
  document.updateSource(document.source.replace('FermatPoint(A,B,C)', 'TriangleCenter(A,B,C,13)'))
  assert.deepEqual(document.result.errors, [])
  const attrs = new Map([...document.result.lineValues.keys()].map(row => [row, { ...defaultAttributes, labelVisible: true, color: '#123456', lineStyle: 'dashed' }]))
  const prepared = prepareInvertedDocument(document.snapshot(), document.result, 'O', 2, attrs, true)
  const workspace = { ...prepared, view: { center: { x: 0, y: 0 }, scale: 60 }, axesVisible: false, sliderPositions: new Map() }
  const restored = decodeWorkspace(encodeWorkspace(workspace))
  const image = createDocument(); image.restore(restored.document)
  assert.deepEqual(image.result.errors, [])
  for (const name of ['A', 'B', 'C', 'G', 'm', 'P', 'F']) near(image.result.variables.get(name).point, invertPoint(document.result.variables.get(name).point, inversion))
  near(image.result.variables.get('O').point, { x: 0, y: 0 })
  assert.equal(image.result.variables.get('l').value, Math.sqrt(8))
  assert.equal(image.result.variables.get('xA').value, 2)
  const row = [...prepared.outputs].find(([row]) => image.result.graphs.some(g => g.row === row && g.name === 'A'))[0]
  assert.equal(restored.attributes.byLine.get(row).label, 'A^{*}')
  const beforeG = image.result.variables.get('G').point
  const move = image.beginPointMove(row)
  assert.ok(move)
  assert.ok(move.move({ x: 1, y: 0 }))
  near(image.result.variables.get('A').point, { x: 1, y: 0 })
  assert.notDeepEqual(image.result.variables.get('G').point, beforeG)
  move.cancel()
  near(image.result.variables.get('G').point, beforeG)
})

test('noncircular conics and every dependent are omitted while independent triangle centers survive', () => {
  const document = createDocument('O=(0,0)\nA=(1,0)\nB=(0,1)\nC=(1,1)\ne=Graph("x^2+2y^2=1")\nP=Point(e)\nl=Line(A,P)\nG=Centroid(A,B,C)')
  const result = invertedProgram(document.result, 'O', inversion)
  assert.ok(result.graphs.some(g => g.name === 'O'))
  assert.ok(result.graphs.some(g => g.name === 'G'))
  assert.ok(result.graphs.every(g => !['e', 'P', 'l'].includes(g.name)))
  const prepared = prepareInvertedDocument(document.snapshot(), document.result, 'O', 2, new Map(), false)
  const image = createDocument(); image.restore(prepared.document)
  assert.deepEqual(image.result.errors, [])
  assert.equal(image.result.variables.has('P'), false)
})

test('inverse group dragging maps shared vertices once, reevaluates dependencies and cancels atomically', () => {
  const document = createDocument('A=(2,0)\nB=(0,2)\nC=(2,2)\np=Polygon(A,B,C)\nq=p\nG=Centroid(A,B,C)')
  const original = document.snapshot(), before = new Map(document.result.variables)
  const move = document.beginInvertedTranslation([4, 5], inversion)
  assert.ok(move.move({ x: 1, y: 0.5 }))
  for (const name of ['A', 'B', 'C']) {
    const p = invertPoint(before.get(name).point, inversion)
    near(invertPoint(document.result.variables.get(name).point, inversion), { x: p.x + 1, y: p.y + 0.5 }, 0.001)
  }
  move.cancel()
  assert.equal(document.source, original.source)
  for (const name of ['A', 'B', 'C', 'G']) near(document.result.variables.get(name).point, before.get(name).point)
})

test('invalid radii, poles and noncircles fail only their rows and recover on edits', () => {
  const document = createDocument('O=(0,0)\nA=Invert(O,O,2)\nB=Invert((1,0),O,0)\nC=Invert(Graph("y=x^2"),O,2)\nD=Invert((2,0),O,2)')
  assert.deepEqual(document.result.errors.map(e => e.row), [2, 3, 4])
  near(document.result.variables.get('D').point, { x: 2, y: 0 })
  document.updateSource(document.source.replace('Invert(O,O,2)', 'Invert((1,0),O,2)'))
  near(document.result.variables.get('A').point, { x: 4, y: 0 })
})

test('inversion preserves bounded intersection domains and transformed region membership', () => {
  const result = run('a=Invert(Segment((0,1),(1,1)),(0,0),2)\nb=Invert(Segment((2,1),(3,1)),(0,0),2)\nr=InversionImage(Region((-1,-1),(1,-1),(1,1),(-1,1)),(0,0),2)\ns=Translate(r,(10,0))')
  assert.deepEqual(intersectionPoints(result.variables.get('a').equation, result.variables.get('b').equation), [])
  assert.equal(regionContainsPoint(result.variables.get('s'), { x: 10.1, y: 0 }), false)
  assert.equal(regionContainsPoint(result.variables.get('s'), { x: 100, y: 0 }), true)
})

test('a center on an excluded conic remains a marker and native sliders remain usable in new projects', () => {
  const document = createDocument('s=Slider(1,3)\ne=Graph("x^2+2y^2=1")\nO=Point(e)\nA=(3,1)\nc=Circle(A,s)')
  const prepared = prepareInvertedDocument(document.snapshot(), document.result, 'O', 2,
    new Map([[1, defaultAttributes]]), true)
  const image = createDocument(); image.restore(prepared.document)
  assert.deepEqual(image.result.errors, [])
  assert.equal(image.result.sliders[0].name, 's')
  assert.ok(image.beginSliderMove(image.result.sliders[0].row).move(2.5))
  near(image.result.variables.get('O').point, document.result.variables.get('O').point)
  assert.equal(prepared.attributes.byLine.get(image.result.sliders[0].row).hidden, false)
})

test('curved-region areas use circular boundary integrals and report unbounded images', async () => {
  const { regionArea } = await import(moduleUrl('src/geometry/regions.ts'))
  const result = run('r=InversionImage(Region((1,1),(2,1),(2,2),(1,2)),(0,0),2)\ns=InversionImage(Region((-1,-1),(1,-1),(1,1),(-1,1)),(0,0),2)')
  let integral = 0
  const n = 300
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = 1 + (i + 0.5) / n, y = 1 + (j + 0.5) / n
    integral += 16 / (x * x + y * y) ** 2 / n ** 2
  }
  assert.ok(Math.abs(regionArea(result.variables.get('r')) - integral) < 1e-5)
  assert.equal(regionArea(result.variables.get('s')), Infinity)
  const disk = run('Invert(Circle((3,0),1),(0,0),2)').lineValues.get(1)
  assert.ok(Math.abs(regionArea(inversionFillRegion(disk.equation)) - Math.PI / 4) < 1e-9)
})

test('successive inversions do not introduce projection candidates off the supporting curve', () => {
  const result = run('c=Invert(Invert(Circle((3,2),1),(0,0),2),(10,0),3)')
  const equation = result.variables.get('c').equation, q = equation.conic
  for (const target of [{ x: 10, y: 0 }, { x: 0, y: 0 }, { x: 11, y: 2 }]) {
    const p = closestPoint(equation, target)
    assert.ok(p)
    assert.ok(Math.abs(q.a * p.x ** 2 + q.c * p.y ** 2 + q.d * p.x + q.e * p.y + q.f) < 1e-7)
  }
})

test('line extent formatting inverts its displayed domain and survives project export', async () => {
  const { invertedLineDisplay } = await import(moduleUrl('src/presentation/inversion.ts'))
  const document = createDocument('O=(0,0)\nA=(0,1)\nB=(1,1)\nl=Line(A,B)')
  const extent = { mode: 'points', from: 'name:A', to: 'name:B' }
  const image = invertedProgram(document.result, 'O', inversion).variables.get('l').equation
  const display = invertedLineDisplay(image, extent, document.result)
  assert.equal(withinImage(display, { x: -2, y: 2 }), false)
  const attrs = new Map([[4, { ...defaultAttributes, lineExtent: extent }]])
  const prepared = prepareInvertedDocument(document.snapshot(), document.result, 'O', 2, attrs, false)
  const independent = createDocument(); independent.restore(prepared.document)
  const row = independent.result.graphs.find(g => g.name === 'l').row
  const saved = prepared.attributes.byLine.get(row)
  const copiedDisplay = invertedLineDisplay(independent.result.variables.get('l').equation, saved.lineExtent, independent.result)
  assert.equal(withinImage(copiedDisplay, { x: -2, y: 2 }), false)
  assert.equal(withinImage(copiedDisplay, { x: 2, y: 2 }), true)
})

test('angle images preserve tangent angles and directed-angle normalization', async () => {
  const { invertAngle } = await import(moduleUrl('src/geometry/inversion.ts'))
  const { angleDegrees } = await import(moduleUrl('src/geometry/angles.ts'))
  const angle = { kind: 'angle', vertex: { x: 2, y: 1 }, start: 0.4, sweep: Math.PI / 3 }
  const image = invertAngle(angle, inversion)
  assert.equal(angleDegrees(image), angleDegrees(angle))
  const directed = invertAngle({ ...angle, directed: true }, inversion)
  assert.ok(directed.sweep >= 0 && directed.sweep < Math.PI)
  assert.ok(Math.abs(angleDegrees(directed) - 120) < 1e-10)
})

test('polygon outputs keep region labels separate from edge labels and placements', () => {
  const document = createDocument('O=(0,0)\nA=(1,1)\nB=(3,1)\nC=(1,3)\na,b,c,R=Polygon(A,B,C)')
  const placement = { offset: { x: 10, y: 15 } }
  const prepared = prepareInvertedDocument(document.snapshot(), document.result, 'O', 2,
    new Map([[5, { ...defaultAttributes, label: 'triangle', labelPlacements: { 'edge:a': placement } }]]), true)
  const image = createDocument(); image.restore(prepared.document)
  assert.deepEqual(image.result.errors, [])
  const edge = image.result.graphs.find(g => g.name === 'a').row
  const region = image.result.graphs.find(g => g.name === 'R').row
  assert.equal(prepared.attributes.byLine.get(edge).label, undefined)
  assert.deepEqual(prepared.attributes.byLine.get(edge).labelPlacements[''], placement)
  assert.equal(prepared.attributes.byLine.get(region).label, 'triangle')
})

test('inverted free point gestures use image coordinates and retain their free-point mode', () => {
  for (const expression of ['(2,0)', 'Point()']) {
    const document = createDocument(`O=(0,0)\nA=${expression}\nB=A`)
    if (expression === 'Point()') document.beginPointMove(2).move({ x: 2, y: 0 })
    const before = document.snapshot()
    const move = document.beginInvertedPointMove(3, inversion)
    assert.ok(move)
    assert.equal(move.constrained, false)
    for (const target of [{ x: 1, y: 2 }, { x: -2, y: 1 }, { x: 3, y: -2 }]) {
      assert.ok(move.move(target))
      near(invertPoint(document.result.variables.get('A').point, inversion), target, 0.001)
    }
    move.cancel()
    assert.equal(document.source, before.source)
    near(document.result.variables.get('A').point, { x: 2, y: 0 })
  }
})

test('constrained image points project in the inverted plane, including in exported projects', () => {
  const document = createDocument('O=(0,0)\ng=Line((0,1),(1,1))\nP=Point(g)\nQ=P')
  const move = document.beginInvertedPointMove(4, inversion)
  assert.equal(move.constrained, true)
  assert.ok(move.move({ x: 1, y: 2 }))
  near(invertPoint(document.result.variables.get('P').point, inversion), { x: 2, y: 2 })
  move.cancel()
  near(document.result.variables.get('P').point, { x: 0, y: 1 })
  const prepared = prepareInvertedDocument(document.snapshot(), document.result, 'O', 2, new Map(), false)
  const independent = createDocument(); independent.restore(prepared.document)
  const row = independent.result.graphs.find(graph => graph.name === 'Q').row
  const imageMove = independent.beginPointMove(row)
  assert.equal(imageMove.constrained, true)
  imageMove.move({ x: 1, y: 2 })
  near(independent.result.variables.get('P').point, { x: 2, y: 2 })
  imageMove.cancel()
  near(independent.result.variables.get('P').point, { x: 0, y: 4 })
})

test('image projection preserves segment endpoints and source parameters through undo snapshots', () => {
  const document = createDocument('O=(0,0)\ng=Segment((0,1),(1,1))\nP=Point(g)')
  const before = document.snapshot()
  const move = document.beginInvertedPointMove(3, inversion)
  move.move({ x: -1, y: 2 })
  near(invertPoint(document.result.variables.get('P').point, inversion), { x: 0, y: 4 })
  move.move({ x: 3, y: 2 })
  near(invertPoint(document.result.variables.get('P').point, inversion), { x: 2, y: 2 })
  const after = document.snapshot()
  document.restore(before)
  near(document.result.variables.get('P').point, { x: 0, y: 1 })
  document.restore(after)
  near(document.result.variables.get('P').point, { x: 1, y: 1 })
})

test('complete-circle display affects shared drawing and picking paths without changing point domains', async () => {
  const { objectPaths } = await import(moduleUrl('src/canvas/rendering/paths.ts'))
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  for (const kind of ['Segment', 'Ray']) {
    const document = createDocument(`O=(0,0)\ns=${kind}((0,1),(1,1))\nP=Point(s)`)
    const equation = run(`Invert(${kind}((0,1),(1,1)),(0,0),2)`).lineValues.get(1).equation
    const arcs = objectPaths(equation, view), circle = objectPaths(equation, view, { ...defaultAttributes, inversionFullCircles: true })
    const length = paths => paths.reduce((sum, p) => sum + (p.kind === 'arc' ? Math.abs(p.sweep) : p.kind === 'ellipse' ? 2 * Math.PI : 0), 0)
    assert.ok(length(arcs) < 2 * Math.PI)
    assert.ok(Math.abs(length(circle) - 2 * Math.PI) < 1e-12)
    const prepared = prepareInvertedDocument(document.snapshot(), document.result, 'O', 2,
      new Map([[2, defaultAttributes]]), false, true)
    const saved = decodeWorkspace(encodeWorkspace({ ...prepared, axesVisible: false, view, sliderPositions: new Map() }))
    const independent = createDocument(); independent.restore(saved.document)
    const row = independent.result.graphs.find(graph => graph.name === 's').row
    assert.equal(saved.attributes.byLine.get(row).inversionFullCircles, true)
    assert.equal(withinImage(independent.result.variables.get('s').equation, { x: -2, y: 2 }), false)
  }
})

test('complete-circle display uses a full supporting line for segments through the inversion center', async () => {
  const { objectPaths } = await import(moduleUrl('src/canvas/rendering/paths.ts'))
  const equation = run('Invert(Segment((-1,0),(1,0)),(0,0),2)').lineValues.get(1).equation
  const view = { center: { x: 0, y: 0 }, scale: 30, width: 800, height: 600 }
  assert.equal(objectPaths(equation, view).length, 2)
  assert.equal(objectPaths(equation, view, { ...defaultAttributes, inversionFullCircles: true }).length, 1)
})
