/* Complex ETC coverage: every index is exercised against the ordinary engine,
 * and independently under complex similarities and homogeneous phase changes. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { projectiveTriangleCenter, projectiveExcenter, projectiveBrocardPoint, rationalTriangleCenterIndices } = await import(moduleUrl('src/geometry/projective-centers.ts'))
const { triangleCenter, excenter, brocardPoint } = await import(moduleUrl('src/geometry/triangle-centers.ts'))
const { homogeneous, affine, pointClass, projectiveDistance, distanceSquared, circle, polar, meet, lineThrough } = await import(moduleUrl('src/geometry/projective.ts'))
const { c, add, sub, mul, abs, sqrt, neg, div } = await import(moduleUrl('src/geometry/complex.ts'))

const triangles = [
  [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 1, y: 3 }],
  [{ x: -1, y: 2 }, { x: 4, y: -1 }, { x: 2, y: 5 }],
  [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: -1, y: 0.5 }],
]
const lift = triangle => triangle.map(p => homogeneous(p.x, p.y))
function near(actual, expected, message, epsilon = 2e-7) {
  const [x, y] = affine(actual)
  assert.ok(abs(sub(x, expected.x)) + abs(sub(y, expected.y)) < epsilon * Math.max(1, abs(expected.x), abs(expected.y)), message)
}

test('all 200 CP center indices extend the ordinary catalog, including the Euler infinity point', () => {
  for (let index = 1; index <= 200; index++) for (const vertices of triangles) {
    const actual = projectiveTriangleCenter(lift(vertices), index)
    if (index === 30) {
      assert.equal(pointClass(actual), 'infinite')
      const o = triangleCenter(vertices, 3), h = triangleCenter(vertices, 4)
      assert.ok(projectiveDistance(actual, homogeneous(h.x - o.x, h.y - o.y, 0)) < 1e-12)
    } else {
      near(actual, triangleCenter(vertices, index), `X(${index})`)
    }
  }
})

test('every center respects independent homogeneous scale and phase of its vertices', () => {
  const vertices = [homogeneous(c(0, 0.03), c(0, -0.01)), homogeneous(c(4, 0.02), c(0, 0.04)), homogeneous(c(1, -0.02), c(3, 0.01))]
  const scaled = vertices.map((p, i) => p.map(z => mul(z, [c(2, -1), c(-3, 4), c(0, -2)][i])))
  for (let index = 1; index <= 200; index++) {
    assert.ok(projectiveDistance(projectiveTriangleCenter(vertices, index), projectiveTriangleCenter(scaled, index)) < 2e-9, `X(${index})`)
  }
})

test('all centers have a complex similarity extension on a consistent square-root sheet', () => {
  const vertices = [homogeneous(c(0, 0.03), c(0, -0.01)), homogeneous(c(4, 0.02), c(0, 0.04)), homogeneous(c(1, -0.02), c(3, 0.01))]
  const scale = c(1.2, 0.025), dx = c(-0.5, 0.3), dy = c(0.25, -0.1)
  const transform = p => homogeneous(add(mul(scale, p[0]), mul(dx, p[2])), add(mul(scale, p[1]), mul(dy, p[2])), p[2])
  for (let index = 1; index <= 200; index++) {
    const original = projectiveTriangleCenter(vertices, index)
    const changed = projectiveTriangleCenter(vertices.map(transform), index)
    assert.ok(projectiveDistance(changed, transform(original)) < 2e-8, `X(${index})`)
  }
})

test('rational centers remain defined on isotropic sides and do not request length roots', () => {
  const vertices = [homogeneous(0, 0), homogeneous(1, c(0, 1)), homogeneous(2, 0)]
  const root = () => { throw new Error('A rational construction must not request square roots.') }
  const o = projectiveTriangleCenter(vertices, 3, root)
  near(o, { x: 1, y: c(0, 1) }, 'isotropic circumcenter')
  for (const p of vertices) assert.ok(abs(distanceSquared(o, p)) < 1e-14)
  near(projectiveTriangleCenter(vertices, 4, root), { x: 1, y: c(0, -1) }, 'isotropic orthocenter')
  for (const index of [2, 5, 6, 20, 30]) assert.ok(projectiveTriangleCenter(vertices, index, root))
  assert.equal(pointClass(projectiveTriangleCenter(vertices, 30, root)), 'infinite')
})

test('every root-free center clears isotropic chart denominators before evaluation', () => {
  const vertices = [homogeneous(0, 0), homogeneous(1, c(0, 1)), homogeneous(2, 1)]
  const root = () => { throw new Error('A rational construction must not request square roots.') }
  assert.equal(rationalTriangleCenterIndices.length, 81)
  for (const index of rationalTriangleCenterIndices) {
    const result = projectiveTriangleCenter(vertices, index, root)
    assert.ok(result.every(z => Number.isFinite(z.re) && Number.isFinite(z.im)), `X(${index})`)
  }
  near(projectiveTriangleCenter(vertices, 32, root), { x: c(1.1, 0.2), y: c(-0.2, 1.1) }, 'X(32) with isotropic side')
  // The Brocard diameter is isotropic here. Its squared radius is zero, so
  // inversion in the Brocard circle maps X(125) to the circle's center X(182).
  const o = projectiveTriangleCenter(vertices, 3, root), k = projectiveTriangleCenter(vertices, 6, root)
  const n = projectiveTriangleCenter(vertices, 182, root), j = projectiveTriangleCenter(vertices, 125, root)
  assert.ok(abs(distanceSquared(o, k)) < 1e-12)
  assert.ok(abs(distanceSquared(j, n)) > 0.1)
  assert.ok(projectiveDistance(projectiveTriangleCenter(vertices, 184, root), n) < 1e-12)
  // X(31) needs selected side roots, but no cosine/half-angle chart.
  assert.ok(projectiveTriangleCenter(vertices, 31))
  assert.throws(() => projectiveTriangleCenter(vertices, 173), /half-angle chart.*isotropic/)
})

test('rational trigonometric formulas agree with complex tangential, orthic, and Kosnita constructions', () => {
  const vertices = [homogeneous(c(0, 0.03), c(0, -0.01)), homogeneous(c(4, 0.02), c(0, 0.04)), homogeneous(c(1, -0.02), c(3, 0.01))]
  const root = () => { throw new Error('A rational construction must not request square roots.') }
  const center = (points, index) => projectiveTriangleCenter(points, index, root)
  const o = center(vertices, 3), circumcircle = circle(o, distanceSquared(o, vertices[0]))
  const tangential = vertices.map((_, i) => meet(polar(circumcircle.coefficients, vertices[(i + 1) % 3]), polar(circumcircle.coefficients, vertices[(i + 2) % 3])))
  assert.ok(projectiveDistance(center(vertices, 26), center(tangential, 3)) < 1e-10)
  const orthic = vertices.map((p, i) => {
    const [x, y] = affine(p), [ax, ay] = affine(vertices[(i + 1) % 3]), [bx, by] = affine(vertices[(i + 2) % 3])
    const ux = sub(bx, ax), uy = sub(by, ay)
    const t = div(add(mul(sub(x, ax), ux), mul(sub(y, ay), uy)), add(mul(ux, ux), mul(uy, uy)))
    return homogeneous(add(ax, mul(t, ux)), add(ay, mul(t, uy)))
  })
  for (const [index, reference] of [[51, 2], [52, 4], [53, 6]]) {
    assert.ok(projectiveDistance(center(vertices, index), center(orthic, reference)) < 1e-10, `X(${index})`)
  }
  const kosnitaLines = vertices.map((p, i) => lineThrough(p, center([o, vertices[(i + 1) % 3], vertices[(i + 2) % 3]], 3)).coefficients)
  const kosnita = meet(kosnitaLines[0], kosnitaLines[1])
  assert.ok(projectiveDistance(center(vertices, 54), kosnita) < 1e-10)
  assert.ok(projectiveDistance(kosnita, meet(kosnitaLines[1], kosnitaLines[2])) < 1e-10)
})

test('excenters and both Brocard branches extend their real definitions', () => {
  for (const vertices of triangles) {
    near(projectiveExcenter(lift(vertices)), excenter(vertices), 'excenter')
    for (const index of [1, 2]) near(projectiveBrocardPoint(lift(vertices), index), brocardPoint(vertices, index), `Brocard ${index}`)
  }
})

test('selected side and area roots distinguish center sheets coherently', () => {
  const vertices = lift(triangles[0])
  const sideSheet = projectiveTriangleCenter(vertices, 1, (value, key) => key === 'side0' ? neg(sqrt(value)) : sqrt(value))
  assert.ok(projectiveDistance(sideSheet, projectiveExcenter(vertices)) < 1e-12)
  const areaSheet = projectiveTriangleCenter(vertices, 13, (value, key) => key === 'area' ? neg(sqrt(value)) : sqrt(value))
  assert.ok(projectiveDistance(areaSheet, projectiveTriangleCenter(vertices, 14)) < 1e-12)
})

test('all centers retain a normalized calculation frame at very small and large scales', () => {
  for (let index = 1; index <= 200; index++) for (const scale of [1e-100, 1e100]) {
    const vertices = lift(triangles[0]).map(p => homogeneous(mul(scale, p[0]), mul(scale, p[1]), p[2]))
    const result = projectiveTriangleCenter(vertices, index)
    const restored = homogeneous(div(result[0], scale), div(result[1], scale), result[2])
    assert.ok(projectiveDistance(restored, projectiveTriangleCenter(lift(triangles[0]), index)) < 1e-8, `X(${index}), scale ${scale}`)
  }
})

test('symmetric indeterminacy, invalid indices, and affine metric exclusions are explicit', () => {
  const equilateral = [homogeneous(0, 0), homogeneous(2, 0), homogeneous(1, Math.sqrt(3))]
  for (const index of [11, 14, 16, 23, 30, 36, 99, 115, 125, 187]) assert.throws(() => projectiveTriangleCenter(equilateral, index), /indeterminate/)
  for (const index of [0, 201, 1.5]) assert.throws(() => projectiveTriangleCenter(lift(triangles[0]), index), /not supported/)
  assert.throws(() => projectiveTriangleCenter([homogeneous(1, 0, 0), homogeneous(0, 1), homogeneous(1, 2)], 2), /infinity/)
  assert.throws(() => projectiveTriangleCenter([homogeneous(0, 0), homogeneous(0, 0), homogeneous(0, 0)], 2), /indeterminate/)
})
