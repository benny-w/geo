/* Checks focus-side fill closure for all proper conic families, rotations, and coefficient signs. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { conicFillPaths, conicFocusContains } = await import(moduleUrl('src/geometry/conic-fill.ts'))
const { regionContainsPoint } = await import(moduleUrl('src/geometry/regions.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))

function polygon(path) {
  const curve = path.boundary
  let points
  if (curve.kind === 'ellipse') points = Array.from({ length: 1024 }, (_, index) => {
    const t = index * 2 * Math.PI / 1024, x = curve.rx * Math.cos(t), y = curve.ry * Math.sin(t)
    return { x: curve.center.x + x * Math.cos(curve.angle) - y * Math.sin(curve.angle),
      y: curve.center.y + x * Math.sin(curve.angle) + y * Math.cos(curve.angle) }
  })
  else if (curve.kind === 'quadratic') points = Array.from({ length: 1025 }, (_, index) => {
    const t = index / 1024, u = 1 - t
    return { x: u * u * curve.start.x + 2 * u * t * curve.control.x + t * t * curve.end.x,
      y: u * u * curve.start.y + 2 * u * t * curve.control.y + t * t * curve.end.y }
  })
  else points = curve.points
  return { kind: 'region', points: [...points, ...path.closing] }
}

for (const [source, contains, foci] of [
  ['Circle((1,-1),2)', (x, y) => (x - 1) ** 2 + (y + 1) ** 2 < 4, [[1, -1]]],
  ['Graph("5*x^2+6*x*y+5*y^2=16")', (x, y) => 5 * x * x + 6 * x * y + 5 * y * y < 16, [[Math.sqrt(3), -Math.sqrt(3)], [-Math.sqrt(3), Math.sqrt(3)]]],
  ['Graph("y=x^2")', (x, y) => y > x * x, [[0, 0.25]]],
  ['Graph("x=-y^2")', (x, y) => x < -y * y, [[-0.25, 0]]],
  ['Graph("(x+y)^2=x-y")', (x, y) => (x + y) ** 2 < x - y, [[0.125, -0.125]]],
  ['Graph("x^2-y^2=1")', (x, y) => x * x - y * y > 1, [[Math.SQRT2, 0], [-Math.SQRT2, 0]]],
  ['Graph("x*y=1")', (x, y) => x * y > 1, [[Math.SQRT2, Math.SQRT2], [-Math.SQRT2, -Math.SQRT2]]],
]) {
  test(`focus-side paths correctly fill ${source} through panning and coefficient scaling`, () => {
    const conic = createDocument(source).result.graphs[0].equation.conic
    for (const scale of [1, -7, 1e-20, 1e20]) {
      const q = Object.fromEntries(Object.entries(conic).map(([key, value]) => [key, value * scale]))
      for (const [x, y] of foci) assert.equal(conicFocusContains(q, { x, y }), true)
      for (const bounds of [
        { left: -4, right: 4, bottom: -4, top: 4 },
        { left: 1.1, right: 5.1, bottom: -0.7, top: 3.3 },
        { left: -5.1, right: -1.1, bottom: -3.3, top: 0.7 },
      ]) {
        const fills = conicFillPaths(q, bounds, 1e-5).map(polygon)
        for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) {
          const x = bounds.left + (i + 0.37) * (bounds.right - bounds.left) / 10
          const y = bounds.bottom + (j + 0.43) * (bounds.top - bounds.bottom) / 10
          assert.equal(conicFocusContains(q, { x, y }), contains(x, y), `analytic ${x},${y}`)
          assert.equal(fills.some(region => regionContainsPoint(region, { x, y })), contains(x, y), `path ${x},${y}`)
        }
      }
    }
  })
}

test('empty, singleton, and degenerate conics have no focus-side fill', () => {
  const bounds = { left: -4, right: 4, bottom: -4, top: 4 }
  for (const source of ['Graph("x^2+y^2=-1")', 'Circle((0,0),0)', 'Graph("x^2-y^2=0")', 'Graph("x^2=1")']) {
    const q = createDocument(source).result.graphs[0].equation.conic
    assert.deepEqual(conicFillPaths(q, bounds, 0.01), [], source)
    assert.equal(conicFocusContains(q, { x: 0, y: 0 }), false, source)
  }
})
