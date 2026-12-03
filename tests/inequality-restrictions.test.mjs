/* Boundary accuracy, mixed conditions, moving regions, and live evaluation costs. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { conditionFunctions } = await import(moduleUrl('src/language/builtins/conditions.ts'))
const { locusProjection } = await import(moduleUrl('src/geometry/locus-projection.ts'))
const { restrictionSearch } = await import(moduleUrl('src/geometry/restriction-search.ts'))
const { pointOnCurve } = await import(moduleUrl('src/geometry/parameterization.ts'))
const { regionContainsPoint } = await import(moduleUrl('src/geometry/regions.ts'))

function near(actual, expected, tolerance = 1e-7) {
  assert.ok(actual && Math.hypot(actual.x - expected.x, actual.y - expected.y) <= tolerance,
    `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}
function point(document, name = 'P') {
  assert.deepEqual(document.result.errors, [])
  return document.result.variables.get(name).point
}

const reported = `A = (-4.15, 3.751)
B = (-5.494, -2.359)
C = (3.373, -2.284)
c, a, b, t = Polygon(A, B, C)
H=Orthocenter(t)
P=(0,0)
Restrict(P,IsContained(P,Region(B,H,C)))`

test('the reported orthocenter triangle finds P and follows its boundary through drags and restoration', () => {
  const document = createDocument(reported)
  near(point(document), { x: -0.3235456631941047, y: -1.4708809539553394 })
  const before = document.snapshot(), drag = document.beginPointMove(6)
  const c = point(document, 'C')
  assert.ok(drag.move({ x: 10, y: c.y }))
  near(point(document), c)
  const moved = document.snapshot()
  drag.cancel()
  assert.deepEqual(document.snapshot(), before)
  const restored = createDocument()
  restored.restore(moved)
  near(point(restored), c)
  const vertex = document.beginPointMove(1)
  for (let i = 0; i < 100; i++) {
    assert.ok(vertex.move({ x: -4.15 + 0.4 * Math.sin(i / 15), y: 3.751 + 0.3 * Math.cos(i / 15) }))
    const region = { kind: 'region', points: ['B', 'H', 'C'].map(name => point(document, name)) }
    assert.ok(regionContainsPoint(region, point(document)))
  }
  vertex.cancel()
  assert.deepEqual(document.snapshot(), before)
})

test('fixed polygon boundaries clamp smoothly with a constant number of condition evaluations', t => {
  let calls = 0
  const evaluate = conditionFunctions.IsContained.evaluate
  t.mock.method(conditionFunctions.IsContained, 'evaluate', function (...args) { calls++; return evaluate.apply(this, args) })
  for (const condition of ['IsContained(Q,r)', 'flag', '"IsContained(Q,r)"']) {
    const document = createDocument(`P=(0,0)\nQ=P\nr=Region((-2,-2),(2,-2),(2,2),(-2,2))\nflag=IsContained(Q,r)\nRestrict(Q,${condition})`)
    const before = document.snapshot(), drag = document.beginPointMove(2)
    for (let i = 0; i < 240; i++) {
      const angle = i / 20, radius = i % 5 ? 4 : 1
      const target = { x: radius * Math.cos(angle), y: radius * Math.sin(angle) }
      calls = 0
      assert.ok(drag.move(target))
      near(point(document), { x: Math.max(-2, Math.min(2, target.x)), y: Math.max(-2, Math.min(2, target.y)) }, 1e-12)
      assert.ok(calls <= 5, `${calls} evaluations repeated an iterative boundary solve`)
    }
    // Even a target just beyond an edge must clamp rather than display a false predicate.
    assert.ok(drag.move({ x: 2 + 1e-12, y: 1 }))
    near(point(document), { x: 2, y: 1 }, 0)
    assert.equal(document.result.variables.get('flag').residuals[0].satisfied, true)
    drag.cancel()
    assert.deepEqual(document.snapshot(), before)
  }
})

test('concave and self-intersecting regions project to the correct edges and vertices', () => {
  for (const [region, targets] of [
    ['Region((0,0),(4,0),(4,4),(2,1),(0,4))', [
      [{ x: 1.5, y: 3 }, { x: 12 / 13, y: 34 / 13 }],
      [{ x: 2, y: 0.5 }, { x: 2, y: 0.5 }],
      [{ x: 5, y: 5 }, { x: 4, y: 4 }],
    ]],
    ['Region((-2,-1),(2,1),(-2,1),(2,-1))', [
      [{ x: 2, y: 0.1 }, { x: 1.64, y: 0.82 }],
      [{ x: 0, y: 2 }, { x: 0, y: 1 }],
      [{ x: 0, y: 0 }, { x: 0, y: 0 }],
    ]],
  ]) {
    const document = createDocument(`P=Point()\nr=${region}\nRestrict(P,IsContained(P,r))`)
    const drag = document.beginPointMove(1)
    for (const [target, expected] of targets) {
      assert.ok(drag.move(target))
      near(point(document), expected)
    }
  }
})

test('containment retains geometric scale and resolves mixed equality conditions in either order', () => {
  for (const scale of [1e-12, 1, 1e12]) {
    const document = createDocument(`P=(0,0)\nRestrict(P,IsContained(P,Region((${scale},${scale}),(${2 * scale},${scale}),(${scale},${2 * scale}))))`)
    near(point(document), { x: scale, y: scale }, 1e-12 * scale)
  }
  for (const region of ['Region((10,10),(14,10),(14,14),(10,14))',
    'Translate(Polygon((0,0),(4,0),(4,4),(0,4))[4],(10,10))']) {
    for (const condition of [`IsContained(P,${region}) && P.y==12`, `P.y==12 && IsContained(P,${region})`]) {
      const document = createDocument(`P=(0,0)\nRestrict(P,${condition})`)
      near(point(document), { x: 10, y: 12 })
      document.beginPointMove(1).move({ x: 20, y: 20 })
      near(point(document), { x: 14, y: 12 })
    }
  }
})

test('inequalities release redundant active boundaries when projecting toward an oblique edge', () => {
  for (const reverse of [false, true]) {
    let calls = 0
    const search = locusProjection(p => {
      calls++
      const rows = [{ value: -p.y, relation: 'lessEqual' }, { value: p.x - p.y, relation: 'lessEqual' }]
      return reverse ? rows.reverse() : rows
    })
    near(search.nearest({ x: 2, y: -1 }, { x: 0, y: 0 }), { x: 0.5, y: 0.5 })
    assert.ok(calls <= 18, `${calls} trials spent resolving two linear boundaries`)
  }
})

test('candidate-dependent regions are reevaluated rather than frozen as projection hints', () => {
  const document = createDocument('P=(0,0)\nRestrict(P,IsContained((0,0),Region(P,P+(2,0),P+(2,2),P+(0,2))))')
  const drag = document.beginPointMove(1)
  for (const [target, expected] of [[{ x: 3, y: -1 }, { x: 0, y: -1 }],
    [{ x: -1, y: 3 }, { x: -1, y: 0 }], [{ x: -4, y: -4 }, { x: -2, y: -2 }]]) {
    assert.ok(drag.move(target))
    near(point(document), expected)
  }
  const impossible = createDocument('P=(0,0)\nr=Region(P+(10,10),P+(14,10),P+(14,14),P+(10,14))\nRestrict(P,IsContained(P,r))\nZ=(8,9)')
  assert.deepEqual(impossible.result.errors.map(error => error.row), [2, 3])
  near(impossible.result.variables.get('Z').point, { x: 8, y: 9 })
})

test('cached circular and straight feasible intervals avoid repeated boundary refinement', () => {
  for (const constructor of ['Circle((0,0),1)', 'Line((0,0),(1,0))']) {
    const original = runProgram(`c=${constructor}`).variables.get('c')
    let curveWork = 0
    const curve = { ...original, parameterization: new Proxy(original.parameterization, {
      get(frame, key) {
        if (key === 'kind') curveWork++
        return Reflect.get(frame, key)
      },
    }) }
    const input = pointOnCurve(curve, { x: -1, y: 0 })
    let calls = 0
    const search = restrictionSearch(curve, p => { calls++; return [{ value: p.x, relation: 'lessEqual' }] }, input)
    const move = target => search.nearest(target, pointOnCurve(curve, input, target), input)
    move({ x: 3, y: 4 })
    calls = curveWork = 0
    for (let i = 0; i < 100; i++) {
      const y = i % 2 ? 4 : -4
      near(move({ x: 3, y }), { x: 0, y: constructor.startsWith('Circle') ? Math.sign(y) : 0 })
    }
    assert.ok(calls <= 800, `${calls} evaluations repeated cached interval searches`)
    assert.ok(curveWork <= 20000, `${curveWork} curve accesses repeated distance minimization across sampled intervals`)
  }
  const document = createDocument('P=Point(Graph("x^2=4"))\nRestrict(P,P.x<=0 && P.y>=0)')
  for (const y of [3, -3, 1e5]) {
    assert.ok(document.beginPointMove(1).move({ x: 4, y }))
    near(point(document), { x: -2, y: Math.max(0, y) })
  }
})
