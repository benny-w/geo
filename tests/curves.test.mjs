/*
 * Tests equation conversion, line clipping, conic paths, and high-DPI rendering.
 * pathsFor() parses a conic and generates paths; onCurve() checks a point against its
 * equation; verifyPaths() samples each path representation and verifies its points.
 * Test callbacks cover conic families, degeneracies, syntax, and renderer output.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { parseEquation } = await import(moduleUrl('src/language/graph.ts'))
const { conicPaths } = await import(moduleUrl('src/geometry/conics.ts'))
const { clipLine } = await import(moduleUrl('src/geometry/lines.ts'))
const { draw } = await import(moduleUrl('src/canvas/rendering/renderer.ts'))
const bounds = { left: -8, right: 8, bottom: -6, top: 6 }
const pathsFor = (source, viewport = bounds, tolerance = 0.005) => {
  const equation = parseEquation(source)
  assert.equal(equation?.kind, 'conic', source)
  return conicPaths(equation.conic, viewport, tolerance)
}

function onCurve(source, point) {
  const { a, b, c, d, e, f } = parseEquation(source).conic
  assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y))
  const terms = [a * point.x ** 2, b * point.x * point.y, c * point.y ** 2, d * point.x, e * point.y, f]
  const residual = Math.abs(terms.reduce((sum, term) => sum + term, 0))
  assert.ok(residual < 1e-9 * Math.max(1, ...terms.map(Math.abs)), `${source}: residual ${residual}`)
}

function verifyPaths(source) {
  const paths = pathsFor(source)
  assert.ok(paths.length > 0)
  for (const path of paths) {
    if (path.kind === 'ellipse') {
      for (let t = 0; t < 2 * Math.PI; t += 0.1) {
        const u = path.rx * Math.cos(t)
        const v = path.ry * Math.sin(t)
        onCurve(source, {
          x: path.center.x + Math.cos(path.angle) * u - Math.sin(path.angle) * v,
          y: path.center.y + Math.sin(path.angle) * u + Math.cos(path.angle) * v,
        })
      }
    } else if (path.kind === 'quadratic') {
      for (let t = 0; t <= 1; t += 0.05) {
        onCurve(source, Object.fromEntries(['x', 'y'].map(axis => [axis,
          (1 - t) ** 2 * path.start[axis] + 2 * (1 - t) * t * path.control[axis] + t ** 2 * path.end[axis],
        ])))
      }
    } else if (path.kind === 'polyline') {
      for (const point of path.points) onCurve(source, point)
    } else onCurve(source, path.point)
  }
  return paths
}

test('parses either side, implicit coefficients, decimals, squares, and scientific notation', () => {
  for (const source of ['x+y=3', 'y=x^2', 'x²+y²=9', '2*x^2 + 4*y^2=16', '-xy=-2', '.5x^2=2y', '1e-2x^2+y^2=4', '(x-1)^2=3', 'x++y=1']) {
    assert.ok(parseEquation(source), source)
  }
  assert.deepEqual(parseEquation('x + y = 3'), { kind: 'line', line: { a: 1 / 3, b: 1 / 3, c: 1 } })
  for (const source of ['', 'x=', 'x=y=1', 'x^3=2', 'sin(x)=y', '0x+0y=1', 'x=x', 'x y z=1', '2*=0', 'x^2=Infinity', '1e999x^2=1']) {
    assert.equal(parseEquation(source), null, source)
  }
})

test('existing horizontal, vertical, and oblique lines still clip correctly', () => {
  for (const source of ['x + y = 3', '2x - 3y = 6', 'x + 0y = 2', '0x+y=-3', 'x=1', 'y=2']) {
    const equation = parseEquation(source)
    assert.equal(equation.kind, 'line')
    const segment = clipLine(equation.line, bounds)
    assert.ok(segment)
    for (const p of segment) assert.ok(Math.abs(equation.line.a * p.x + equation.line.b * p.y - equation.line.c) < 1e-10)
  }
})

test('circles, ellipses, translations, and rotated ellipses lie on their equations', () => {
  for (const source of ['x^2+y^2=9', 'x^2+4y^2=16', 'x^2+y^2-4x+6y=3', '5x^2+6xy+5y^2-4x+2y=16', '-x^2-y^2=-9']) {
    assert.equal(verifyPaths(source)[0].kind, 'ellipse')
  }
})

test('vertical, horizontal, translated, and rotated parabolas are exact Bézier curves', () => {
  for (const source of ['y=x^2', 'x=y^2', 'y=-2x^2+4x+3', 'x^2+2xy+y^2=x-y', '-y^2=x']) {
    assert.equal(verifyPaths(source)[0].kind, 'quadratic')
  }
})

test('hyperbolas retain two independent branches, including rotated and shifted cases', () => {
  for (const source of ['x^2-y^2=4', 'y^2-x^2=4', 'xy=2', 'xy-2x+3y=4', 'x^2+4xy-y^2=2']) {
    const paths = verifyPaths(source)
    assert.equal(paths.length, 2)
    assert.ok(paths.every(path => path.kind === 'polyline' && path.points.length > 2))
  }
  const coarse = pathsFor('xy=2', bounds, 0.1)
  const fine = pathsFor('xy=2', bounds, 0.001)
  assert.ok(fine[0].points.length > coarse[0].points.length)
  const moved = { left: 10, right: 12, bottom: -2, top: 2 }
  for (const path of pathsFor('y^2-x^2=4', moved)) {
    assert.ok(path.points[0].x >= moved.left - 1e-8)
    assert.ok(path.points.at(-1).x <= moved.right + 1e-8)
  }
})

test('empty and degenerate conics do not produce invalid paths', () => {
  for (const source of ['x^2+y^2=-1', 'x^2=-1']) assert.deepEqual(pathsFor(source), [])
  for (const source of ['x^2-y^2=0', 'xy=0', 'x^2=1', 'y^2=0', 'x^2+2xy+y^2=1', 'x^2+y^2=0']) verifyPaths(source)
})

test('renderer draws all curve types and retains high-DPI scaling', () => {
  const calls = []
  const ctx = new Proxy({ canvas: { width: 1600, height: 1200 } }, {
    get(target, key) { return key in target ? target[key] : (...args) => calls.push([key, ...args]) },
  })
  const equations = ['x+y=3', 'x^2+y^2=9', 'y=x^2', 'xy=2'].map(parseEquation)
  draw(ctx, { center: { x: 0, y: 0 }, width: 800, height: 600, scale: 60 }, equations.map(equation => ({ equation })))
  assert.deepEqual(calls[0], ['setTransform', 2, 0, 0, 2, 0, 0])
  assert.ok(calls.some(([name]) => name === 'ellipse'))
  assert.ok(calls.some(([name]) => name === 'quadraticCurveTo'))
  for (const [, ...args] of calls) for (const value of args) if (typeof value === 'number') assert.ok(Number.isFinite(value))
})


