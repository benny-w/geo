/* Native inverse inputs own positions/parameters; the linked source is an output. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { createLinkedInversion } = await import(moduleUrl('src/document/inversion.ts'))
const { prepareInvertedDocument } = await import(moduleUrl('src/presentation/inversion.ts'))
const { parseProgram, isEditablePoint } = await import(moduleUrl('src/language/program.ts'))
const { invertPoint } = await import(moduleUrl('src/geometry/inversion.ts'))
const { encodeWorkspace, decodeWorkspace } = await import(moduleUrl('src/workspace-storage.ts'))
const { numberValue } = await import(moduleUrl('src/language/values.ts'))
const inversion = { center: { x: 0, y: 0 }, power: 4 }
function near(p, q, tol = 1e-9) { assert.ok(p && q); assert.ok(Math.hypot(p.x - q.x, p.y - q.y) < tol, JSON.stringify({ p, q })) }
function setup(source, initialize) {
  const original = createDocument(source)
  initialize?.(original)
  assert.deepEqual(original.result.errors, [])
  const program = prepareInvertedDocument(original.snapshot(), original.result, 'O', 2, new Map(), false)
  const session = createLinkedInversion(original, program, 'O', 2)
  assert.deepEqual(session.document.result.errors, [], session.document.source)
  return { original, program, session, image: session.document }
}
function row(document, name) { return [...document.result.dependencyGraph.definitions.get(name)][0] }

test('free and constrained inverse inputs have native definitions, no preimage inputs or forwarding handles', () => {
  const { image, program } = setup('O=(0,0)\nA=(2,1)\nB=Point()\ng=Line(A,(1,3))\nP=Point(g)\nQ=P\nG=Midpoint(A,P)', d => d.beginPointMove(3).move({ x: 3, y: 2 }))
  for (const name of ['O', 'A', 'B', 'P', 'Q']) {
    assert.ok(!image.source.includes(`_preimage_${name}`), image.source)
    assert.ok(![...image.snapshot().named.keys()].some(key => key === `_preimage_${name}`))
  }
  assert.match(image.source, /B = Point\(\)/)
  assert.match(image.source, /P = Point\(g\)/)
  assert.match(image.source, /Q = P/)
  assert.equal(image.result.inversionHandles?.size ?? 0, 0)
  for (const name of ['A', 'B', 'P']) assert.equal(image.result.editablePoints.get(row(image, name)), row(image, name))
  assert.equal(image.result.editablePoints.get(row(image, 'Q')), row(image, 'P'))
  for (const line of parseProgram(image.source)) {
    if (line.name?.startsWith('_preimage_')) assert.equal(isEditablePoint(line.statement.expression), false)
  }
  assert.equal(program.inputs.get(5), row(image, 'P'))
  assert.equal(image.beginPointMove(row(image, 'A')).constrained, false)
  assert.equal(image.beginPointMove(row(image, 'B')).constrained, false)
  assert.equal(image.beginPointMove(row(image, 'P')).constrained, true)
  assert.equal(image.beginPointMove(row(image, 'G')), undefined)
})

test('editing an inverse free point edits that definition before synchronizing the other pane', () => {
  const { original, image, session } = setup('O=(0,0)\nA=(2,0)\nB=(0,2)\nG=Midpoint(A,B)')
  const beforeOriginal = original.snapshot(), a = row(image, 'A')
  const move = image.beginPointMove(a)
  move.move({ x: 1, y: 2 })
  near(image.getPoint('A'), { x: 1, y: 2 })
  assert.equal(original.source, beforeOriginal.source)
  assert.match(image.source, /A = \(1,2\)/)
  session.synchronize()
  near(original.getPoint('A'), invertPoint(image.getPoint('A'), inversion))
  near(image.getPoint('G'), invertPoint(original.getPoint('G'), inversion))
  move.cancel()
  near(image.getPoint('A'), { x: 2, y: 0 })
})

test('inverse constrained points keep their own angle as a free input moves their curve', () => {
  const { original, image, session } = setup('O=(0,0)\nA=(3,0)\nc=Circle(A,1)\nP=Point(c)', d => d.beginPointMove(4).move({ x: 3, y: 1 }))
  const p = row(image, 'P'), before = image.result.pointInputs.get(p).parameters
  const previousSourceParameter = original.result.pointInputs.get(4).parameters
  image.beginPointMove(row(image, 'A')).move({ x: 0.8, y: 0.4 })
  assert.deepEqual(image.result.pointInputs.get(p).parameters, before)
  session.synchronize()
  assert.deepEqual(image.result.pointInputs.get(p).parameters, before)
  assert.notDeepEqual(original.result.pointInputs.get(4).parameters, previousSourceParameter)
  near(image.getPoint('P'), invertPoint(original.getPoint('P'), inversion))
})

test('moving a curve in the original pane preserves the native inverse parameter, not the original angle', () => {
  const { original, image, session } = setup('O=(0,0)\nA=(3,0)\nc=Circle(A,1)\nP=Point(c)', d => d.beginPointMove(4).move({ x: 3, y: 1 }))
  const p = row(image, 'P'), parameter = image.result.pointInputs.get(p).parameters
  original.beginPointMove(2).move({ x: 4, y: 1 })
  const oldSourceImage = invertPoint(original.getPoint('P'), inversion)
  session.refresh()
  assert.deepEqual(image.result.pointInputs.get(p).parameters, parameter)
  near(image.getPoint('P'), { x: 0.85, y: 0.45 })
  assert.ok(Math.hypot(image.getPoint('P').x - oldSourceImage.x, image.getPoint('P').y - oldSourceImage.y) > 0.05)
  near(image.getPoint('P'), invertPoint(original.getPoint('P'), inversion))
})

test('a constrained drag on either side changes that point and then retains the new native parameter', () => {
  const { original, image, session } = setup('O=(0,0)\nA=(3,0)\nc=Circle(A,1)\nP=Point(c)')
  original.beginPointMove(4).move({ x: 3, y: 1 })
  session.refresh()
  near(image.getPoint('P'), { x: 1.2, y: 0.4 })
  const p = row(image, 'P')
  image.beginPointMove(p).move({ x: 1.5, y: 2 })
  near(image.getPoint('P'), { x: 1.5, y: 0.5 })
  const parameter = image.result.pointInputs.get(p).parameters
  session.synchronize()
  near(original.getPoint('P'), invertPoint(image.getPoint('P'), inversion))
  original.beginPointMove(2).move({ x: 4, y: 1 })
  session.refresh()
  assert.deepEqual(image.result.pointInputs.get(p).parameters, parameter)
})

test('native input positions and independent curve parameters survive saving without original inputs', () => {
  const { original, program, image } = setup('O=(0,0)\nA=Point()\nc=Circle(A,1)\nP=Point(c)', d => {
    d.beginPointMove(2).move({ x: 3, y: 0 }); d.beginPointMove(4).move({ x: 3, y: 1 })
  })
  image.beginPointMove(row(image, 'P')).move({ x: 1.5, y: 2 })
  image.beginPointMove(row(image, 'A')).move({ x: 0.8, y: 0.4 })
  const expected = image.result.pointInputs.get(row(image, 'P'))
  const state = decodeWorkspace(encodeWorkspace({ document: image.snapshot(), attributes: program.attributes,
    view: { center: { x: 0, y: 0 }, scale: 60 }, axesVisible: false, sliderPositions: new Map() }))
  const restored = createDocument(); restored.restore(state.document)
  assert.deepEqual(restored.result.errors, [])
  near(restored.getPoint('A'), image.getPoint('A'))
  assert.deepEqual(restored.result.pointInputs.get(row(restored, 'P')), expected)
  assert.equal(restored.result.inversionHandles?.size ?? 0, 0)
  near(original.getPoint('A'), { x: 3, y: 0 })
})

test('inline inverse references retain coordinate queries, point-pair lengths, Graph strings and restrictions', () => {
  const { original, image } = setup('O=(0,0)\nA=(2,1)\nB=(3,2)\ng=AB\nd=2AB\nxA=A.x\nh=Graph("x=A.x+AB")\nRestrict(A,Distance(A,B)>0.1)')
  assert.ok(Math.abs(image.result.variables.get('d').value - original.result.variables.get('d').value) < 1e-12)
  assert.ok(Math.abs(image.result.variables.get('xA').value - 2) < 1e-12)
  assert.ok(numberValue(image.result.variables.get('_preimage_g')))
  image.beginPointMove(row(image, 'A')).move({ x: 1, y: 2 })
  assert.deepEqual(image.result.errors, [])
})

test('inverse constraints use the supporting line of a point-pair distance', () => {
  const { original, image } = setup('O=(0,0)\nA=(2,1)\nB=(3,2)\nd=AB\nP=Point(d)')
  assert.ok(Math.abs(image.result.variables.get('d').value - original.result.variables.get('d').value) < 1e-12)
  near(image.getPoint('P'), invertPoint(original.getPoint('P'), inversion))
  assert.equal(image.result.pointCurves.get(row(image, 'P')).equation.kind, 'conic')
})

test('native aliases, list-extracted curve constraints, and group movement use one set of inverse inputs', () => {
  const { image } = setup('O=(0,0)\nA=(2,1)\nB=(3,2)\nC=A\ncurves=[Circle(A,1)]\nP=Point(curves[0])')
  assert.match(image.source, /P = Point\(curves\[0\]\)/)
  const move = image.beginTranslation([row(image, 'A'), row(image, 'B'), row(image, 'C')])
  const a = image.getPoint('A'), b = image.getPoint('B')
  assert.ok(move)
  move.move({ x: 1, y: 1 })
  near(image.getPoint('A'), { x: a.x + 1, y: a.y + 1 }, 0.001)
  near(image.getPoint('B'), { x: b.x + 1, y: b.y + 1 }, 0.001)
  assert.equal(image.result.variables.get('A'), image.result.variables.get('C'))
  move.cancel()
  near(image.getPoint('A'), a)
})

test('inverted points retain proven incidence with their curves without coordinate-overlap guesses', () => {
  const { image, original } = setup('O=(0,0)\nA=(2,1)\nB=(3,2)\ng=Line(A,B)\nP=Point(g)\nQ=(2,1)\nR=Intersect(g,Circle(A,Distance(A,B)))')
  for (const name of ['A', 'B', 'P']) assert.ok(image.result.isPointOnCurve(image.result.variables.get(name), image.result.variables.get('g').equation))
  assert.equal(image.result.isPointOnCurve(image.result.variables.get('Q'), image.result.variables.get('g').equation), false)
  near(image.getPoint('R'), invertPoint(original.getPoint('R'), inversion))
})

test('native constrained parameters survive line/circle family changes independently of source angle history', () => {
  const { original, image, session } = setup('O=(0,0)\nA=(3,0)\nc=Circle(A,1)\nP=Point(c)', d => d.beginPointMove(4).move({ x: 3, y: 1 }))
  const p = row(image, 'P'), initial = image.result.pointInputs.get(p).parameters[0]
  original.beginPointMove(2).move({ x: 1, y: 0 })
  session.refresh()
  assert.equal(image.result.variables.get('c').equation.kind, 'line')
  assert.ok(image.result.pointInputs.get(p).parameters.some(value => value.kind === 'line'))
  original.beginPointMove(2).move({ x: 3, y: 0 })
  session.refresh()
  assert.equal(image.result.variables.get('c').equation.kind, 'conic')
  assert.deepEqual(image.result.pointInputs.get(p).parameters.find(value => value.kind === 'conic'), initial)
  near(image.getPoint('P'), { x: 1.2, y: 0.4 })
})

test('ordinary inverse points keep distinct tangent identities and do not prove incidence from coincident centers', () => {
  const document = createDocument('O=(0,0)\nA=(3,1)\nB=Invert(A,O,2)\nc=Circle(O,1)\na=TangentList(A,c)\nb=TangentList(B,c)')
  assert.deepEqual(document.result.errors, [])
  const a = document.result.variables.get('a').items, b = document.result.variables.get('b').items
  assert.notDeepEqual(a.map(value => value.equation), b.map(value => value.equation))
  const point = document.getPoint('B')
  for (const tangent of b) {
    const { a, b, c } = tangent.equation.line
    assert.ok(Math.abs(a * point.x + b * point.y - c) < 1e-9)
  }
  const coincidence = createDocument('C=(0,0)\nD=(0,0)\nA=(2,1)\nB=(3,2)\ng=Invert(Line(A,B),C,2)\nP=Invert(A,D,2)')
  assert.deepEqual(coincidence.result.errors, [])
  assert.equal(coincidence.result.isPointOnCurve(coincidence.result.variables.get('P'), coincidence.result.variables.get('g').equation), false)
})
