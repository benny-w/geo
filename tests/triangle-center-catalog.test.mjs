/* ETC coordinate identities checked against geometric constructions and conjugacy. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { triangleCenter, supportedTriangleCenters } = await import(moduleUrl('src/geometry/triangle-centers.ts'))
const { isogonalConjugate } = await import(moduleUrl('src/geometry/isogonal.ts'))
const { excenter } = await import(moduleUrl('src/geometry/triangle-centers.ts'))
const { lineThroughPoints } = await import(moduleUrl('src/geometry/lines.ts'))
const { closestPoint } = await import(moduleUrl('src/geometry/projection.ts'))
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { functionSignatures } = await import(moduleUrl('src/language/signatures.ts'))
const { functionSuggestions } = await import(moduleUrl('src/language/suggestions.ts'))

const triangles = [
  [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 1, y: 3 }],
  [{ x: -1, y: 2 }, { x: 4, y: -1 }, { x: 2, y: 5 }],
  [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: -1, y: 0.5 }],
]
const named = new Map([
  ['KosnitaPoint', 54], ['PrasolovPoint', 68], ['ThirdBrocardPoint', 76], ['TarryPoint', 98],
  ['SteinerPoint', 99], ['ParryPoint', 111], ['KiepertHyperbolaCenter', 115], ['JerabekHyperbolaCenter', 125],
  ['IsoperimetricPoint', 175], ['EqualDetourPoint', 176], ['ApolloniusPoint', 181],
  ['BrocardCircleCenter', 182], ['SchouteCenter', 187],
])
const args = triangle => triangle.map(p => `(${p.x},${p.y})`).join(',')
function near(actual, expected, label = '') {
  assert.ok(actual && expected, label)
  assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) <
    2e-8 * Math.max(1, Math.hypot(expected.x, expected.y)), `${label}: ${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}
const middle = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const reflection = (a, b) => ({ x: 2 * b.x - a.x, y: 2 * b.y - a.y })

test('the finite catalog covers the first 200 ETC indices except the Euler infinity point', () => {
  assert.deepEqual(supportedTriangleCenters, Array.from({ length: 200 }, (_, i) => i + 1).filter(n => n !== 30))
})

test('ETC isogonal pairs agree with reflected-cevian conjugation in acute and obtuse triangles', () => {
  const pairs = [[9, 57], [10, 58], [11, 59], [12, 60], [17, 61], [18, 62], [19, 63],
    [20, 64], [22, 66], [23, 67], [24, 68], [26, 70], [27, 71], [28, 72], [29, 73],
    [31, 75], [32, 76], [33, 77], [34, 78], [35, 79], [36, 80], [37, 81], [38, 82],
    [39, 83], [40, 84], [42, 86], [43, 87], [44, 88], [45, 89], [46, 90], [47, 91],
    [48, 92], [49, 93], [50, 94], [51, 95], [52, 96], [53, 97], [189, 198]]
  for (const triangle of triangles) for (const [first, second] of pairs) {
    const point = triangleCenter(triangle, first)
    near(triangleCenter(triangle, second), isogonalConjugate(point, triangle), `X(${first}) / X(${second})`)
  }
})

test('orthic, intouch, tangential and excentral triangle constructions validate catalog centers', () => {
  for (const triangle of triangles.slice(0, 2)) {
    const side = i => ({ kind: 'line', line: lineThroughPoints(triangle[(i + 1) % 3], triangle[(i + 2) % 3]) })
    const orthic = triangle.map((p, i) => closestPoint(side(i), p))
    const incenter = triangleCenter(triangle, 1)
    const intouch = triangle.map((_, i) => closestPoint(side(i), incenter))
    const excentral = triangle.map((_, i) => excenter([triangle[i], triangle[(i + 1) % 3], triangle[(i + 2) % 3]]))
    for (const [index, reference] of [[51, 2], [52, 4], [53, 6], [128, 74], [129, 98],
      [130, 99], [131, 102], [132, 105], [133, 106], [134, 107], [135, 108],
      [136, 109], [137, 110], [138, 111], [139, 112], [143, 5]]) {
      near(triangleCenter(triangle, index), triangleCenter(orthic, reference), `X(${index})`)
    }
    near(triangleCenter(triangle, 65), triangleCenter(intouch, 4), 'intouch orthocenter')
    near(triangleCenter(triangle, 177), triangleCenter(intouch, 1), 'intouch incenter')
    for (const [index, reference] of [[164, 1], [165, 2], [166, 7], [167, 8], [168, 9], [170, 76]]) {
      near(triangleCenter(triangle, index), triangleCenter(excentral, reference), `X(${index})`)
    }
    const tangential = triangle.map((_, i) => {
      const result = runProgram(`c=Circle(${args(triangle)})\nP=Tangent((${triangle[(i + 1) % 3].x},${triangle[(i + 1) % 3].y}),c)\nQ=Tangent((${triangle[(i + 2) % 3].x},${triangle[(i + 2) % 3].y}),c)\nIntersect(P,Q)`)
      assert.deepEqual(result.errors, [])
      return result.lineValues.get(4).point
    })
    for (const [index, reference] of [[26, 3], [154, 2], [155, 4], [156, 5], [157, 6], [159, 9], [160, 37], [161, 63]]) {
      near(triangleCenter(triangle, index), triangleCenter(tangential, reference), `X(${index})`)
    }
  }
})

test('isoperimetric and equal-detour points satisfy their distance definitions', () => {
  for (const triangle of triangles.slice(0, 2)) for (const [index, sign] of [[175, 1], [176, -1]]) {
    const point = triangleCenter(triangle, index)
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
    const detours = triangle.map((_, i) => {
      const b = triangle[(i + 1) % 3], c = triangle[(i + 2) % 3]
      return distance(point, b) + distance(point, c) + sign * distance(b, c)
    })
    assert.ok(Math.max(...detours) - Math.min(...detours) < 1e-10, `X(${index})`)
  }
})

test('circle inversions, antipodes and midpoints validate additional centers independently', () => {
  for (const triangle of triangles) {
    const o = triangleCenter(triangle, 3), n = triangleCenter(triangle, 5), i = triangleCenter(triangle, 1)
    const radiusSquared = (o.x - triangle[0].x) ** 2 + (o.y - triangle[0].y) ** 2
    for (const [index, original] of [[36, 1], [186, 4], [187, 6]]) {
      const p = triangleCenter(triangle, original), denominator = (p.x - o.x) ** 2 + (p.y - o.y) ** 2
      near(triangleCenter(triangle, index), { x: o.x + radiusSquared * (p.x - o.x) / denominator,
        y: o.y + radiusSquared * (p.y - o.y) / denominator }, `X(${index})`)
    }
    near(triangleCenter(triangle, 80), reflection(i, triangleCenter(triangle, 11)), 'Feuerbach reflection')
    near(triangleCenter(triangle, 119), reflection(triangleCenter(triangle, 11), n), 'Feuerbach antipode')
    near(triangleCenter(triangle, 140), middle(o, n), 'Euler midpoint')
    near(triangleCenter(triangle, 182), middle(o, triangleCenter(triangle, 6)), 'Brocard circle center')
    near(triangleCenter(triangle, 193), reflection(triangleCenter(triangle, 69), triangleCenter(triangle, 6)), 'X(193)')
  }
})

test('all catalog centers preserve generic triangle permutations, reflection, and scaling', () => {
  for (const index of supportedTriangleCenters) for (const triangle of triangles) {
    const expected = triangleCenter(triangle, index)
    assert.ok(expected, `X(${index})`)
    for (const order of [[0, 2, 1], [1, 2, 0], [2, 0, 1]]) {
      near(triangleCenter(order.map(i => triangle[i]), index), expected, `X(${index})`)
    }
    near(triangleCenter(triangle.map(p => ({ x: 10 - 3 * p.y, y: 20 - 3 * p.x })), index),
      { x: 10 - 3 * expected.y, y: 20 - 3 * expected.x }, `X(${index})`)
  }
})

test('new named commands expose point/region/polygon overloads and function suggestions', () => {
  for (const [name, index] of named) {
    const triangle = triangles[0]
    for (const argument of [args(triangle), `Polygon(${args(triangle)})`, `Region(${args(triangle)})`]) {
      const result = runProgram(`${name}(${argument})`)
      assert.deepEqual(result.errors, [], name)
      near(result.lineValues.get(1).point, triangleCenter(triangle, index), name)
    }
    assert.equal(functionSignatures(name).length, 3)
    const partial = name.slice(0, -1)
    assert.ok(functionSuggestions(partial, partial.length).names.includes(name), name)
    assert.equal(runProgram(`${name}=1`).errors[0].kind, 'syntax')
  }
})
