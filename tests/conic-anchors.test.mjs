/* Checks intrinsic conic anchors, including canonical vertices and degeneracies. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { conicAnchor, conicPaths } = await import(moduleUrl('src/geometry/conics.ts'))
const { parseEquation } = await import(moduleUrl('src/language/graph.ts'))
const { reduceConic } = await import(moduleUrl('src/geometry/conic-analysis.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))

function near(actual, expected, tolerance = 1e-10) {
  assert.ok(actual)
  assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) < tolerance,
    `${JSON.stringify(actual)} should be near ${JSON.stringify(expected)}`)
}

test('circles use a 45-degree anchor and parabolas/hyperbolas use canonical vertices', () => {
  for (const [source, expected] of [
    ['(x-2)^2+(y+1)^2=4', { x: 2 + Math.SQRT2, y: -1 + Math.SQRT2 }],
    ['(x-1)^2=2*(y+3)', { x: 1, y: -3 }],
    ['(y+2)^2=-3*(x-1)', { x: 1, y: -2 }],
    ['(x+y-2)^2=x-y', { x: 1, y: 1 }],
    ['(x-1)^2/4-(y+2)^2/9=1', { x: 3, y: -2 }],
    ['(y+2)^2/9-(x-1)^2/4=1', { x: 1, y: 1 }],
    ['x*y=1', { x: 1, y: 1 }],
  ]) near(conicAnchor(parseEquation(source).conic), expected)
})

test('ellipses anchor at a fixed quarter-diagonal in their principal axes', () => {
  near(conicAnchor(parseEquation('x^2+4*y^2=4').conic), { x: -Math.SQRT2, y: Math.SQRT1_2 })
  near(conicAnchor(parseEquation('5*x^2+6*x*y+5*y^2=16').conic), { x: -Math.SQRT1_2, y: 3 * Math.SQRT1_2 })
})

test('circumcircle labels stay at 45 degrees through nearby drags of each defining point', () => {
  const points = [{ x: -0.5243, y: 3.141 }, { x: -2.094, y: -1.672 }, { x: 0.9902, y: -0.6543 }]
  for (const order of ['A,B,C', 'A,C,B', 'B,A,C', 'B,C,A', 'C,A,B', 'C,B,A']) {
    for (const [index, point] of points.entries()) {
      const document = createDocument(`A=(-0.5243,3.141)\nB=(-2.094,-1.672)\nC=(0.9902,-0.6543)\nabc=Circle(${order})`)
      for (const delta of [0, 0.0001, -0.0001, 0.001, -0.001, 0]) {
        document.beginPointMove(index + 1).move({ x: point.x + delta, y: point.y - delta })
        assert.deepEqual(document.result.errors, [])
        const circle = document.result.variables.get('abc')
        const { focus: center, l: radius } = circle.parameterization
        near(conicAnchor(circle.equation.conic), {
          x: center.x + radius * Math.SQRT1_2,
          y: center.y + radius * Math.SQRT1_2,
        })
      }
    }
  }
})

test('equal circular coefficients keep equal reduced axes without arbitrary rotation', () => {
  const circle = { a: 0.21697475909057845, b: 0, c: 0.21697475909057845,
    d: 0.5043640285705538, e: -0.297947593395675, f: -1 }
  for (const scale of [1, -1, 8, -0.125, 1e-100, 1e100]) {
    const axes = reduceConic(Object.fromEntries(Object.entries(circle).map(([key, value]) => [key, value * scale])))
    assert.equal(axes.angle, 0)
    assert.equal(axes.local.a, axes.local.c)
  }
})

test('nearly circular ellipses retain their principal-axis orientation', () => {
  assert.equal(reduceConic({ a: 1, b: 0, c: 1 + 1e-12, d: 0, e: 0, f: -1 }).angle, Math.PI / 2)
  assert.equal(reduceConic({ a: 1, b: 1e-12, c: 1, d: 0, e: 0, f: -1 }).angle, Math.PI / 4)
})

test('degenerate conics have real fixed anchors while empty conics have none', () => {
  for (const [source, expected] of [
    ['(x-1)^2+(y+2)^2=0', { x: 1, y: -2 }],
    ['(x-2)*(y+3)=0', { x: 2, y: -3 }],
    ['(x-2)^2=1', { x: 3, y: 0 }],
    ['(x-2)^2=0', { x: 2, y: 0 }],
    ['(y-2)^2=1', { x: 0, y: 3 }],
  ]) near(conicAnchor(parseEquation(source).conic), expected)
  for (const source of ['x^2+y^2=-1', '(x-1)^2+(y-1)^2=-1e-14', '(x-1)^2=-1e-14']) {
    assert.equal(conicAnchor(parseEquation(source).conic), undefined, source)
  }
})

test('anchor normalization agrees for equivalent equations and small translated circles', () => {
  for (const source of ['x^2+4*y^2=4', 'x^2-y^2=1', 'y=x^2', 'x*y=1']) {
    const conic = parseEquation(source).conic
    const expected = conicAnchor(conic)
    for (const scale of [-1, 8, -0.125]) {
      near(conicAnchor(Object.fromEntries(Object.entries(conic).map(([key, value]) => [key, value * scale]))), expected)
    }
  }
  const conic = parseEquation('(x-1000)^2+y^2=1e-8').conic
  const path = conicPaths(conic, { left: 999, right: 1001, bottom: -1, top: 1 }, 1e-6)[0]
  assert.equal(path.kind, 'ellipse')
  // Completing squares loses some radius precision here; anchors must agree
  // with the actual geometry drawn rather than collapsing to the center.
  assert.ok(path.rx > 0)
  near(conicAnchor(conic), { x: 1000 + path.rx * Math.SQRT1_2, y: path.ry * Math.SQRT1_2 })
})
