/* Construction incidence, branch continuity, disappearance, snapshots, and snapping. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { createHistory } = await import(moduleUrl('src/document/history.ts'))
const { pointPlacement } = await import(moduleUrl('src/canvas/point-placement.ts'))
const { toScreen } = await import(moduleUrl('src/canvas/view.ts'))

const near = (a, b, tolerance = 1e-7) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < tolerance,
  JSON.stringify({ a, b }))
const point = (document, name) => document.result.variables.get(name).point
const points = result => result.variables.get('hits').items.map(value => value.point)

test('shared construction points lead in definition order; default Intersect skips them or falls back to the first', () => {
  for (const curve of ['Circle(A,B,C)', 'Circumcircle(A,B,C)', 'Conic(A,B,C,D,E)']) {
    const result = runProgram(`B=(0,1)\nA=(1,0)\nC=(-1,0)\nD=(0,-1)\nE=(.6,.8)\nc=${curve}\ng=Line(A,B)\nhits=IntersectList(c,g)\nP=Intersect(c,g)\nQ=Intersect(c,g,2)`)
    assert.deepEqual(result.errors, [])
    near(points(result)[0], { x: 0, y: 1 })
    near(points(result)[1], { x: 1, y: 0 })
    near(result.variables.get('P').point, { x: 0, y: 1 })
    near(result.variables.get('Q').point, { x: 1, y: 0 })
    assert.equal(result.editablePoints.has(9), false)
  }
  const result = runProgram('A=(1,0)\nO=(0,0)\nc=Circle(O,A)\ng=Line(A,(-2,0))\nhits=IntersectList(c,g)\nP=Intersect(c,g)\nQ=Intersect(c,g,1)')
  assert.deepEqual(result.errors, [])
  near(points(result)[0], { x: 1, y: 0 })
  near(result.variables.get('P').point, { x: -1, y: 0 })
  near(result.variables.get('Q').point, { x: 1, y: 0 })
})

test('incidence survives point/curve aliases, list extraction, constrained points, feet, and polygon edges', () => {
  for (const source of [
    'c=Circle((0,0),1)\nP=Point(c)\nQ=P\nitems=[c,Q]\ng=Line(items[1],(0,0))\nc2=items[0]',
    'P=(1,0)\nQ=P\nitems=[Q]\nc=Circle((0,0),items[0])\ng=Segment(Q,(-2,0))\nc2=c',
    'g=Graph("y=0")\nP=Foot((1,2),g)\nc2=Circle((0,0),P)',
    'A=(0,0)\nB=(2,0)\nP=Foot((1,2),A,B)\ng=Line(A,B)\nc2=Circle((0,0),P)',
    'A=(0,0)\nB=(2,0)\ng=Line(A,B)\nP=Foot((1,2),A,B)\nc2=Circle((0,0),P)',
    'P=(1,0)\nO=(0,0)\np=Polygon(P,(-2,0),(0,2))\ng=p[0]\nc2=Circle(O,P)',
  ]) {
    const result = runProgram(`${source}\nhits=IntersectList(c2,g)\nR=Intersect(c2,g)`)
    assert.deepEqual(result.errors, [], source)
    near(points(result)[0], { x: 1, y: 0 })
    near(result.variables.get('R').point, { x: -1, y: 0 })
  }
})

test('accidental coordinate coincidence is not incidence, and unextracted list points are not definitions', () => {
  const result = runProgram('P=(1,0)\nc=Circle((0,0),1)\ng=Graph("y=0")\nhits=IntersectList(c,g)\nIntersectList(g,c)')
  assert.deepEqual(result.errors, [])
  const ordered = result.intersections(result.variables.get('c'), result.variables.get('g'))
  assert.equal(ordered.trivialCount, 0)
  assert.deepEqual(result.lineValues.get(5), result.variables.get('hits'))
  const extracted = runProgram('c=Circle((0,0),1)\ng=Graph("y=0")\nhits=IntersectList(c,g)\nP=hits[1]\nQ=P\nreordered=IntersectList(g,c)\nR=Intersect(c,g)')
  assert.deepEqual(extracted.errors, [])
  near(extracted.variables.get('reordered').items[0].point, extracted.variables.get('P').point)
  near(extracted.variables.get('R').point, extracted.variables.get('hits').items[0].point)
})

test('reconstructed lines preserve trivial-first intersection ordering', () => {
  const result = runProgram('A=(1,0)\nB=(-2,0)\nc=Circle((0,0),A)\nX=Intersect(c,Line(A,B))\nai=Line(B,A)\nhits=IntersectList(ai,c)')
  assert.deepEqual(result.errors, [])
  const ordered = result.intersections(result.variables.get('ai'), result.variables.get('c'))
  assert.equal(ordered.trivialCount, 1)
  near(points(result)[0], result.variables.get('A').point)
  near(points(result)[1], result.variables.get('X').point)
  assert.equal(result.isPointOnCurve(result.variables.get('X'), result.variables.get('ai').equation), true)
})

test('Intersect selections and their aliases do not reorder their originating curve pair', () => {
  for (const [a, b, indices] of [
    ['Circle((0,0),1)', 'Graph("y=0")', [2, 1]],
    ['Graph("x^2+y^2=5")', 'Graph("xy=2")', [4, 2, 3, 1]],
  ]) {
    const source = `a=${a}\nb=${b}\nca=a\ncb=b\nhits=IntersectList(a,b)`
    const result = runProgram(`${source}\n${indices.map((index, i) => `P${i}=Intersect(cb,ca,${index})\nQ${i}=P${i}`).join('\n')}\nafter=IntersectList(a,b)\nR=Intersect(a,b)`)
    assert.deepEqual(result.errors, [])
    const expected = result.variables.get('hits').items
    indices.forEach((index, i) => near(result.variables.get(`P${i}`).point, expected[index - 1].point))
    assert.deepEqual(result.variables.get('after').items, expected)
    near(result.variables.get('R').point, expected[0].point)
    assert.equal(result.intersections(result.variables.get('a'), result.variables.get('b')).trivialCount, 0)
  }
})

test('Intersect selections become known intersections for other curve pairs, including aliases and reversed arguments', () => {
  for (const pair of ['a,k', 'k,a', 'ca,ck', 'ck,ca']) {
    const result = runProgram(`a=Circle((0,0),1)
b=Graph("x=0")
P=Intersect(a,b,2)
Q=P
k=Line((2,0),Q)
ca=a
ck=k
hits=IntersectList(${pair})
R=Intersect(${pair})
S=Intersect(${pair},2)
original=IntersectList(b,a)`)
    assert.deepEqual(result.errors, [])
    const ordered = result.intersections(result.variables.get('a'), result.variables.get('k'))
    assert.equal(ordered.trivialCount, 1)
    near(points(result)[0], result.variables.get('P').point)
    near(result.variables.get('R').point, points(result)[1])
    near(result.variables.get('S').point, points(result)[1])
    assert.ok(Math.hypot(points(result)[1].x - points(result)[0].x, points(result)[1].y - points(result)[0].y) > .1)
    near(result.variables.get('original').items[1].point, result.variables.get('P').point)
  }
})

test('GUI placement selects the other intersection of a line through an Intersect point and preserves it during dragging', () => {
  const document = createDocument('C=(2,0)\na=Circle((0,0),1)\nb=Graph("x=0")\nP=Intersect(a,b,2)\nk=Line(C,P)')
  const result = document.result
  const ordered = result.intersections(result.variables.get('a'), result.variables.get('k'))
  const other = ordered.items.find(item => Math.hypot(item.point.x - point(document, 'P').x, item.point.y - point(document, 'P').y) > .1).point
  const view = { center: { x: 0, y: 0 }, scale: 100, width: 800, height: 600 }
  const snap = pointPlacement(toScreen(other, view), view, document.placementCurves)
  assert.equal(snap.constraint.kind, 'intersection')
  assert.equal(snap.constraint.index, 1)
  document.appendPoint(snap.point, snap.constraint)
  const row = document.source.split('\n').length
  near(document.result.lineValues.get(row).point, other)
  const move = document.beginPointMove(1)
  for (const position of [{ x: 2, y: .1 }, { x: -2, y: .1 }, { x: 3, y: 0 }]) {
    move.move(position)
    assert.deepEqual(document.result.errors, [])
    const current = document.result.lineValues.get(row).point
    const known = point(document, 'P')
    assert.ok(Math.hypot(current.x - known.x, current.y - known.y) > .1)
    near(current, document.result.intersections(document.result.variables.get('a'), document.result.variables.get('k')).items[1].point)
  }
})

test('selecting a known point or shared list item does not change the original point identity', () => {
  const result = runProgram('A=(1,0)\nc=Circle((0,0),A)\ng=Line(A,(-2,0))\nhits=IntersectList(c,g)\nP=Intersect(c,g,1)\nQ=hits[1]\nR=Intersect(c,g)')
  assert.deepEqual(result.errors, [])
  const ordered = result.intersections(result.variables.get('c'), result.variables.get('g'))
  assert.equal(ordered.trivialCount, 2)
  near(ordered.items[0].point, result.variables.get('A').point)
  near(ordered.items[1].point, result.variables.get('Q').point)
})

test('known tangent points stay single trivial intersections despite cancellation near the origin', () => {
  for (const [x, y] of [[1,2],[4,7],[1.234,5.678],[Math.PI,Math.E]]) {
    const result = runProgram(`P=(0,0)\nc=Circle((${x},${y}),P)\ng=Line(P,(${y},${-x}))\nhits=IntersectList(c,g)\nQ=Intersect(c,g)`)
    assert.deepEqual(result.errors, [])
    assert.equal(points(result).length, 1)
    assert.deepEqual(points(result)[0], { x: 0, y: 0 })
    assert.deepEqual(result.variables.get('Q').point, { x: 0, y: 0 })
  }
})

test('separate inline intersection constructions in graph coordinates do not share identities or cached results', () => {
  const equation = 'x=Intersect(Circle((0,0),1),Graph("y=0")).x+Intersect(Circle(P,1),Graph("y=0")).x'
  const document = createDocument(`P=(3,0)\ng=Graph(${JSON.stringify(equation)})`)
  assert.deepEqual(document.result.errors, [])
  let line = document.result.variables.get('g').equation.line
  assert.equal(line.c / line.a, 5)
  document.beginPointMove(1).move({ x: 4, y: 0 })
  assert.deepEqual(document.result.errors, [])
  line = document.result.variables.get('g').equation.line
  assert.equal(line.c / line.a, 6)
})

test('circle intersections keep their branches through a full continuous rotation, independently of solver root order', () => {
  const document = createDocument('O=(0,0)\nM=(1,0)\na=Circle(O,1)\nb=Circle(M,1)\nhits=IntersectList(a,b)\nP=hits[0]\nQ=hits[1]')
  const initial = point(document, 'P')
  const move = document.beginPointMove(2)
  let previous = initial
  const initialSide = Math.sign(initial.y)
  for (let step = 1; step <= 360; step++) {
    const angle = step * Math.PI / 180
    move.move({ x: Math.cos(angle), y: Math.sin(angle) })
    assert.deepEqual(document.result.errors, [])
    const current = point(document, 'P'), center = point(document, 'M')
    assert.ok(Math.hypot(current.x - previous.x, current.y - previous.y) < .04)
    assert.equal(Math.sign(center.x * current.y - center.y * current.x), initialSide)
    previous = current
  }
  near(point(document, 'P'), initial)
})

test('missing circle branches recover through tangency, separation, and rotation while invisible', () => {
  const document = createDocument('O=(0,0)\nM=(1,0)\na=Circle(O,1)\nb=Circle(M,1)\nhits=IntersectList(a,b)\nP=hits[0]\nQ=hits[1]')
  const move = document.beginPointMove(2)
  const side = Math.sign(point(document, 'P').y)
  for (const x of [1.5,1.9,2,2.1,3]) move.move({ x, y: 0 })
  assert.equal(points(document.result).length, 0)
  for (let step = 1; step <= 180; step++) {
    const angle = step * Math.PI / 180
    move.move({ x: 3 * Math.cos(angle), y: 3 * Math.sin(angle) })
    assert.equal(points(document.result).length, 0)
  }
  for (const x of [-2.1,-2,-1.9,-1.5,-1]) move.move({ x, y: 0 })
  assert.deepEqual(document.result.errors, [])
  const p = point(document, 'P')
  assert.equal(Math.sign(-p.y), side)
  near(p, { x: -.5, y: -side * Math.sqrt(.75) })
})

test('four conic intersections stay continuous across changes to the elimination rotation', () => {
  const document = createDocument('D=(1,0)\na=Circle((0,0),2)\nb=Graph("(D.x*x+D.y*y)^2+4*(-D.y*x+D.x*y)^2=9")\nhits=IntersectList(a,b)')
  const initial = points(document.result)
  assert.equal(initial.length, 4)
  let previous = initial
  const move = document.beginPointMove(1)
  for (let step = 1; step <= 360; step++) {
    const angle = step * Math.PI / 180
    move.move({ x: Math.cos(angle), y: Math.sin(angle) })
    assert.deepEqual(document.result.errors, [])
    const current = points(document.result)
    assert.equal(current.length, 4)
    current.forEach((p, i) => {
      assert.ok(Math.hypot(p.x - previous[i].x, p.y - previous[i].y) < .05)
      near(p, {
        x: initial[i].x * Math.cos(angle) - initial[i].y * Math.sin(angle),
        y: initial[i].x * Math.sin(angle) + initial[i].y * Math.cos(angle),
      }, .001)
    })
    previous = current
  }
})

test('line-conic intersections keep their branches as the line rotates', () => {
  const document = createDocument('D=(1,0)\nc=Circle((0,0),1)\ng=Graph("D.x*y-D.y*x=0")\nhits=IntersectList(c,g)')
  const initial = points(document.result)
  const move = document.beginPointMove(1)
  for (let step = 1; step <= 360; step++) {
    const angle = step * Math.PI / 180
    move.move({ x: Math.cos(angle), y: Math.sin(angle) })
    assert.deepEqual(document.result.errors, [])
    points(document.result).forEach((p, i) => near(p, {
      x: initial[i].x * Math.cos(angle) - initial[i].y * Math.sin(angle),
      y: initial[i].x * Math.sin(angle) + initial[i].y * Math.cos(angle),
    }, .0001))
  }
})

test('four branches recover their original order after partial and complete disappearance', () => {
  const document = createDocument('s=Slider(0,6,.01)\na=Circle((0,0),2)\nb=Graph("(x-s)^2+4y^2=9")\nhits=IntersectList(a,b)')
  const initial = points(document.result)
  assert.equal(initial.length, 4)
  const move = document.beginSliderMove(1)
  const counts = new Set()
  for (let step = 1; step <= 600; step++) {
    move.move(step / 100)
    counts.add(points(document.result).length)
  }
  assert.ok(counts.has(2) && counts.has(0))
  for (let step = 599; step >= 0; step--) move.move(step / 100)
  assert.deepEqual(document.result.errors, [])
  points(document.result).forEach((p, i) => near(p, initial[i]))
})

test('drag cancellation, snapshots, undo/redo, and invalid-curve recovery restore intersection identity', () => {
  const source = 'O=(0,0)\nM=(1,0)\nr=Slider(0,2)\na=Circle(O,1)\nb=Circle(M,1+r)\nhits=IntersectList(a,b)\nP=hits[0]\nQ=hits[1]'
  const document = createDocument(source)
  const initial = document.snapshot(), initialPoint = point(document, 'P')
  const move = document.beginPointMove(2)
  for (let i = 1; i <= 60; i++) move.move({ x: Math.cos(i / 30), y: Math.sin(i / 30) })
  const saved = document.snapshot(), savedPoint = point(document, 'P')
  const history = createHistory(initial)
  history.record(saved)
  move.cancel()
  assert.deepEqual(document.snapshot(), initial)
  near(point(document, 'P'), initialPoint)
  document.restore(history.step(1) ?? saved)
  near(point(document, 'P'), savedPoint)
  document.restore(history.step(-1))
  near(point(document, 'P'), initialPoint)
  document.restore(history.step(1))
  near(point(document, 'P'), savedPoint)
  const slider = document.beginSliderMove(3)
  slider.move(2)
  assert.equal(points(document.result).length, 0)
  slider.cancel()
  near(point(document, 'P'), savedPoint)
  document.updateSource(document.source.replace('1+r)', '-1)'))
  assert.ok(document.result.errors.length > 0)
  document.updateSource(saved.source)
  near(point(document, 'P'), savedPoint)
  document.restore(saved)
  assert.deepEqual(document.snapshot(), saved)
})

test('canvas snapping uses the same trivial-first and tracked order as newly appended intersection expressions', () => {
  const document = createDocument('A=(1,0)\nc=Circle((0,0),A)\ng=Line(A,(-2,0))\nP=Intersect(c,g,2)')
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  const before = document.snapshot()
  const snap = pointPlacement(toScreen({ x: -1.02, y: .02 }, view), view, document.placementCurves)
  assert.deepEqual(document.snapshot(), before)
  assert.equal(snap.constraint.kind, 'intersection')
  assert.equal(snap.constraint.index, 1)
  document.appendPoint(snap.point, snap.constraint)
  assert.deepEqual(document.result.errors, [])
  near(document.result.graphs.at(-1).equation.point, snap.point)
})
