/* Free-point loci, constrained projection, precision, history, and bounded work. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { locusProjection, locusEvaluationLimit } = await import(moduleUrl('src/geometry/locus-projection.ts'))

function near(actual, expected, tolerance = 1e-6) {
  assert.ok(actual && Math.hypot(actual.x - expected.x, actual.y - expected.y) <= tolerance,
    `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}
function position(document, name = 'P') {
  assert.deepEqual(document.result.errors, [])
  return document.result.variables.get(name).point
}
function move(document, row, x, y) {
  const drag = document.beginPointMove(row)
  assert.ok(drag?.constrained)
  assert.ok(drag.move({ x, y }))
}

test('Point() and aliases move continuously along an equal-distance locus', () => {
  const source = 'A=(-2,0)\nB=(2,0)\nP=Point()\nQ=P\nRestrict(Q,Distance(P,A)==Distance(P,B))\nM=P+(1,0)'
  const document = createDocument(source)
  for (const [x, y] of [[2, 3], [-4, 1], [0, -3], [10, 7]]) {
    move(document, 4, x, y)
    near(position(document), { x: 0, y })
    near(position(document, 'M'), { x: 1, y })
  }
  assert.equal(document.source, source)
  assert.deepEqual([...document.result.restrictedPoints], [3])
  assert.equal(document.translationTargets.has(3), false)
  assert.equal(document.translationTargets.has(4), false)
  assert.equal(document.result.lineValues.has(5), false)
})

test('free-point circle and inequality projections preserve the unconstrained direction', () => {
  for (const definition of ['P=Point()', 'P=(0,0)']) {
    const circle = createDocument(`${definition}\nRestrict(P,Distance(P,(0,0))==3)`)
    for (const [x, y] of [[4, 3], [-3, 4], [-4, -3], [3, -4]]) {
      move(circle, 1, x, y)
      near(position(circle), { x: 3 * x / 5, y: 3 * y / 5 })
    }
    const disk = createDocument(`${definition}\nRestrict(P,Distance(P,(0,0))<3)`)
    move(disk, 1, 1, 2)
    near(position(disk), { x: 1, y: 2 })
    move(disk, 1, 4, 3)
    near(position(disk), { x: 2.4, y: 1.8 })
  }
})

test('restricted literals display compactly and keep exact solutions through snapshots, edits and drag rollback', () => {
  const document = createDocument('A=(0,0)\nP=(1,2)\nQ=P\nRestrict(P,Distance(P,A)==3)')
  const original = position(document)
  near(original, { x: 3 / Math.sqrt(5), y: 6 / Math.sqrt(5) })
  const sourcePoint = () => runProgram(document.source.replace(/Restrict[^\n]*/, '')).variables.get('P').point
  assert.deepEqual(sourcePoint(), { x: 1.342, y: 2.683 })
  assert.notDeepEqual(sourcePoint(), original)
  const saved = document.snapshot()
  const drag = document.beginPointMove(3)
  drag.move({ x: -4, y: 1 })
  const moved = position(document)
  assert.deepEqual(sourcePoint(), { x: Number(moved.x.toPrecision(4)), y: Number(moved.y.toPrecision(4)) })
  assert.ok(Math.abs(Math.hypot(moved.x, moved.y) - 3) < 1e-10)
  drag.cancel()
  assert.deepEqual(document.snapshot(), saved)
  assert.deepEqual(position(document), original)
  const external = document.beginPointMove(1)
  external.move({ x: 1, y: 1 })
  assert.notEqual(document.source, saved.source)
  external.cancel()
  assert.deepEqual(document.snapshot(), saved)
  document.updateSource(document.source + '\nn=2')
  assert.deepEqual(position(document), original)
  const restored = createDocument()
  restored.restore(saved)
  assert.deepEqual(position(restored), original)
  const precise = 'P=(3.000000, +0.00000)\nRestrict(P,Distance(P,(0,0))==3)'
  assert.equal(createDocument(precise).source, 'P=(3,0)\nRestrict(P,Distance(P,(0,0))==3)')
  const long = createDocument(`P=(${original.x},${original.y})\nRestrict(P,Distance(P,(0,0))==3)`)
  assert.equal(long.source, 'P=(1.342,2.683)\nRestrict(P,Distance(P,(0,0))==3)')
  assert.deepEqual(position(long), original)
})

test('cached precise restricted literals survive row insertions but yield to coordinate edits and removed restrictions', () => {
  const document = createDocument('P=(1,1)\nRestrict(P,Distance(P,(0,0))==2)')
  const exact = position(document)
  assert.equal(document.source, 'P=(1.414,1.414)\nRestrict(P,Distance(P,(0,0))==2)')
  document.updateSource('n=7\n' + document.source)
  assert.deepEqual(position(document), exact)
  document.updateSource(document.source.replace('P=(1.414,1.414)', 'P=(-1,1)'))
  const edited = position(document)
  assert.ok(edited.x < 0 && edited.y > 0)
  assert.ok(Math.abs(Math.hypot(edited.x, edited.y) - 2) < 1e-10)
  document.updateSource(document.source.replace(/\nRestrict[^\n]*/, ''))
  near(position(document), { x: -1.414, y: 1.414 }, 1e-12)
})

test('normalization does not flatten comparisons into constant half-planes', () => {
  const line = createDocument('P=Point()\nRestrict(P,P.x==0)')
  move(line, 1, 9, 3)
  near(position(line), { x: 0, y: 3 })
  const parabola = createDocument('P=Point()\nRestrict(P,P.y==P.x^2)')
  move(parabola, 1, 0, -3)
  near(position(parabola), { x: 0, y: 0 })
  move(parabola, 1, 2, 2)
  const p = position(parabola)
  assert.ok(Math.abs(p.y - p.x * p.x) < 1e-8)
  assert.ok(Math.abs((p.x - 2) + 2 * p.x * (p.y - 2)) < 1e-4)
})

test('multiple free-point restrictions support regions, arcs and isolated intersections', () => {
  const quadrant = createDocument('P=Point()\nRestrict(P,P.x>=0)\nRestrict(P,P.y>=0)')
  move(quadrant, 1, -2, 3)
  near(position(quadrant), { x: 0, y: 3 })
  move(quadrant, 1, -1, -1)
  near(position(quadrant), { x: 0, y: 0 })
  const arc = createDocument('P=Point()\nRestrict(P,Distance(P,(0,0))==3)\nRestrict(P,P.x>=0)')
  move(arc, 1, -4, 3)
  near(position(arc), { x: 0, y: 3 }, 1e-5)
  const intersections = createDocument('P=Point()\nRestrict(P,Distance(P,(0,0))==3)\nRestrict(P,P.x==1)')
  move(intersections, 1, 1, -4)
  near(position(intersections), { x: 1, y: -Math.sqrt(8) }, 1e-5)
})

test('&& enforces every residual together for free-point regions, arcs, and isolated points', () => {
  const quadrant = createDocument('P=Point()\nRestrict(P,P.x>=0 && P.y>=0)')
  move(quadrant, 1, -2, 3)
  near(position(quadrant), { x: 0, y: 3 })
  move(quadrant, 1, -1, -1)
  near(position(quadrant), { x: 0, y: 0 })
  const arc = createDocument('P=Point()\nRestrict(P,IsOn(P,Circle((0,0),3)) && P.x>=0 && P.y>=0)')
  move(arc, 1, -4, 3)
  near(position(arc), { x: 0, y: 3 }, 1e-5)
  const point = createDocument('P=(0,0)\nRestrict(P,P.x==1 && P.y==2)')
  move(point, 1, 9, -3)
  near(position(point), { x: 1, y: 2 })
})

test('geometric predicates create loci and recover from undefined initial constructions', () => {
  for (const [condition, target, expected] of [
    ['IsCollinear(P,(0,0),(1,0))', { x: 3, y: 100 }, { x: 3, y: 0 }],
    ['IsOn(P,Graph("x^2+y^2=4"))', { x: 4, y: 3 }, { x: 1.6, y: 1.2 }],
    ['IsCyclic((1,0),(0,1),(-1,0),P)', { x: 3, y: 4 }, { x: 0.6, y: 0.8 }],
    ['IsCollinear(Incenter((-2,0),(2,0),P),(0,0),(0,1))', { x: 3, y: 3 }, { x: 0, y: 3 }],
  ]) {
    const document = createDocument(`P=Point()\nRestrict(P,${condition})`)
    move(document, 1, target.x, target.y)
    near(position(document), expected, 1e-4)
  }
})

test('moving inputs follows the locus, retains last state through impossibility, and restores literal ASTs on slider cancel', () => {
  const document = createDocument('R=(3,0)\nP=Point()\nRestrict(P,Distance(P,(0,0))==R.x)\nQ=P+(0,1)\nZ=(7,8)')
  move(document, 2, 3, 4)
  const before = document.snapshot().named.get('P')
  document.beginPointMove(1).move({ x: -1, y: 0 })
  assert.deepEqual(document.result.errors.map(error => error.row), [3, 4])
  assert.deepEqual(document.snapshot().named.get('P'), before)
  document.beginPointMove(1).move({ x: 3, y: 0 })
  near(position(document), before)
  const slider = createDocument('r=Slider(1,5)\nP=(1,0)\nRestrict(P,Distance(P,(0,0))==r)')
  const saved = slider.snapshot()
  const drag = slider.beginSliderMove(1)
  drag.move(3)
  near(position(slider), { x: 3, y: 0 })
  drag.cancel()
  assert.deepEqual(slider.snapshot(), saved)
  slider.updateSource(slider.source + '\nn=2')
  near(position(slider), { x: 1, y: 0 })
})

test('projection has a hard evaluation budget and retains a valid point when the mouse cannot be resolved', () => {
  for (const condition of [() => [{ value: 1, relation: 'equal' }], () => undefined]) {
    let calls = 0
    const search = locusProjection(point => { calls++; return condition(point) })
    assert.equal(search.nearest({ x: 3, y: 4 }, { x: 0, y: 0 }), undefined)
    assert.ok(calls <= locusEvaluationLimit)
  }
  let calls = 0
  const search = locusProjection(point => {
    calls++
    return Math.abs(point.x) > 2 ? undefined : [{ value: point.x, relation: 'equal' }]
  })
  near(search.nearest({ x: 100, y: 5 }, { x: 100, y: 5 }, { x: 0, y: 2 }), { x: 0, y: 5 })
  assert.ok(calls <= locusEvaluationLimit)
})

test('a large characteristic scale cannot publish a point whose condition is false', () => {
  const search = locusProjection(point => [{ value: point.x, relation: 'equal', normalization: 1 }], { scale: 1e6 })
  const point = search.nearest({ x: 1e-6, y: 3 }, { x: 0, y: 0 })
  near(point, { x: 0, y: 3 }, 1e-10)
})

test('group-drag cancellation restores automatically rewritten restricted literals and their retained ASTs', () => {
  const document = createDocument('A=(0,0)\nB=(2,0)\nP=(3,0)\nRestrict(P,Distance(P,A)==3)\ng=Line(A,B)')
  const saved = document.snapshot()
  const drag = document.beginTranslation([5])
  assert.ok(drag)
  drag.move({ x: 1, y: 1 })
  const p = position(document)
  assert.ok(Math.abs(Math.hypot(p.x - 1, p.y - 1) - 3) < 1e-8)
  drag.cancel()
  assert.deepEqual(document.snapshot(), saved)
  document.updateSource(document.source + '\nn=1')
  near(position(document), { x: 3, y: 0 })
})

test('dependent live loci stop after a bounded local correction without distant restarts', async () => {
  const { locusContinuationEvaluationLimit } = await import(moduleUrl('src/geometry/locus-projection.ts'))
  const positions = []
  const search = locusProjection(point => {
    positions.push(point)
    return [{ value: 1, relation: 'equal' }]
  })
  const origin = { x: 0, y: 0 }
  assert.equal(search.nearest(origin, origin, origin, true, true), undefined)
  assert.ok(positions.length <= locusContinuationEvaluationLimit)
  assert.ok(locusContinuationEvaluationLimit <= 64)
  assert.ok(positions.every(point => Math.hypot(point.x, point.y) < 1e-4))
})
