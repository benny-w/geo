/*
 * Tests nearest-point projection on lines, restricted segments, and all conic
 * families, including degenerate curves and global minima on separate branches.
 * near() compares points; equation() obtains geometry through the public language.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { closestPoint } = await import(moduleUrl('src/geometry/projection.ts'))
const { runProgram } = await import(moduleUrl('src/language/program.ts'))

function equation(source) {
  const result = runProgram(source)
  assert.deepEqual(result.errors, [])
  return result.graphs.at(-1).equation
}

function near(actual, expected, tolerance = 1e-9) {
  assert.ok(actual)
  assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) <= tolerance,
    `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}

test('lines project orthogonally and segments clamp to their endpoints', () => {
  near(closestPoint(equation('Line((1,2),(4,6))'), { x: 4, y: 1 }), { x: 1.6, y: 2.8 })
  for (const source of ['Segment((1,2),(4,6))', 'Segment((4,6),(1,2))']) {
    const curve = equation(source)
    near(closestPoint(curve, { x: -10, y: -10 }), { x: 1, y: 2 })
    near(closestPoint(curve, { x: 10, y: 20 }), { x: 4, y: 6 })
    near(closestPoint(curve, { x: 4, y: 1 }), { x: 1.6, y: 2.8 })
  }
  near(closestPoint(equation('Segment((2,-1),(2,3))'), { x: 9, y: 8 }), { x: 2, y: 3 })
  near(closestPoint(equation('Segment((-2,1),(3,1))'), { x: -9, y: 8 }), { x: -2, y: 1 })
})

test('circles project radially, with a valid arbitrary center tie and singleton support', () => {
  const circle = equation('Circle((2,3),5)')
  near(closestPoint(circle, { x: 8, y: 11 }), { x: 5, y: 7 })
  near(closestPoint(circle, { x: 2.6, y: 3.8 }), { x: 5, y: 7 })
  const tie = closestPoint(circle, { x: 2, y: 3 })
  assert.ok(Math.abs(Math.hypot(tie.x - 2, tie.y - 3) - 5) < 1e-9)
  near(closestPoint(equation('Circle((2,3),0)'), { x: 8, y: 11 }), { x: 2, y: 3 })
})

test('degenerate conics project onto the nearest component or report an empty set', () => {
  near(closestPoint(equation('Graph("xy=0")'), { x: 2, y: 1 }), { x: 2, y: 0 })
  near(closestPoint(equation('Graph("(x-2)^2=0")'), { x: 8, y: 3 }), { x: 2, y: 3 })
  near(closestPoint(equation('Graph("(x-2)^2=0")'), { x: 2 + 1e-7, y: 3 }), { x: 2, y: 3 }, 1e-12)
  near(closestPoint(equation('Graph("x^2=4")'), { x: -1, y: 3 }), { x: -2, y: 3 })
  const parallel = closestPoint(equation('Graph("(x-y)^2=2")'), { x: 2, y: 2 })
  assert.ok(Math.abs(Math.abs(parallel.x - parallel.y) - Math.SQRT2) < 1e-9)
  assert.ok(Math.abs(Math.hypot(parallel.x - 2, parallel.y - 2) - 1) < 1e-9)
  assert.equal(closestPoint(equation('Graph("x^2+y^2=-1")'), { x: 0, y: 0 }), undefined)
  assert.equal(closestPoint(equation('Graph("x^2=-1")'), { x: 0, y: 0 }), undefined)
})

test('ellipse, parabola, and both hyperbola branches choose global nearest points', () => {
  const cases = [
    ['Graph("x^2/9+y^2/4=1")', t => ({ x: 3 * Math.cos(t), y: 2 * Math.sin(t) }), 0, 2 * Math.PI],
    ['Graph("(x-2)^2/9+(y+3)^2/4=1")', t => ({ x: 2 + 3 * Math.cos(t), y: -3 + 2 * Math.sin(t) }), 0, 2 * Math.PI],
    ['Graph("(x+y)^2/18+(x-y)^2/8=1")', t => ({ x: (3 * Math.cos(t) + 2 * Math.sin(t)) / Math.SQRT2, y: (3 * Math.cos(t) - 2 * Math.sin(t)) / Math.SQRT2 }), 0, 2 * Math.PI],
    ['Graph("y=x^2")', t => ({ x: t, y: t * t }), -8, 8],
    ['Graph("y+3=2(x-2)^2")', t => ({ x: 2 + t, y: -3 + 2 * t * t }), -8, 8],
    ['Graph("x=y^2")', t => ({ x: t * t, y: t }), -8, 8],
    ['Graph("(x+y)^2=x-y")', t => ({ x: (t + t * t) / 2, y: (t - t * t) / 2 }), -8, 8],
    ...[-1, 1].map(sign => ['Graph("x^2/4-y^2=1")', t => ({ x: sign * 2 * Math.cosh(t), y: Math.sinh(t) }), -5, 5]),
    ...[-1, 1].map(sign => ['Graph("y^2/4-x^2=1")', t => ({ x: Math.sinh(t), y: sign * 2 * Math.cosh(t) }), -5, 5]),
    ...[-1, 1].map(sign => ['Graph("(x+y-2)^2/8-(x-y+4)^2/2=1")', t => ({ x: -1 + (sign * 2 * Math.cosh(t) + Math.sinh(t)) / Math.SQRT2, y: 3 + (sign * 2 * Math.cosh(t) - Math.sinh(t)) / Math.SQRT2 }), -5, 5]),
  ]
  const targets = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -3, y: 4 }, { x: 6, y: -5 }, { x: -2, y: -3 }]
  for (const [source, at, min, max] of cases) {
    const curve = equation(source)
    for (const target of targets) {
      const point = closestPoint(curve, target)
      const distance = Math.hypot(point.x - target.x, point.y - target.y)
      const q = curve.conic
      assert.ok(Math.abs(q.a * point.x ** 2 + q.b * point.x * point.y + q.c * point.y ** 2 + q.d * point.x + q.e * point.y + q.f) < 1e-8, source)
      for (let i = 0; i <= 2000; i++) {
        const candidate = at(min + (max - min) * i / 2000)
        assert.ok(distance <= Math.hypot(candidate.x - target.x, candidate.y - target.y) + 1e-9, `${source}: ${JSON.stringify(target)}`)
      }
    }
  }
})
