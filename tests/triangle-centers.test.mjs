/* Triangle-center identities, overloads, Fermat configurations, and document updates. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { triangleCenter, supportedTriangleCenters } = await import(moduleUrl('src/geometry/triangle-centers.ts'))

const aliases = ['Incenter', 'Centroid', 'Circumcenter', 'Orthocenter', 'NinePointCenter',
  'SymmedianPoint', 'GergonnePoint', 'NagelPoint']
const additionalAliases = new Map([
  ['Mittenpunkt', 9], ['SpiekerCenter', 10], ['FeuerbachPoint', 11],
  ['FirstIsogonicCenter', 13], ['SecondIsogonicCenter', 14],
  ['FirstIsodynamicPoint', 15], ['SecondIsodynamicPoint', 16],
  ['FirstNapoleonPoint', 17], ['SecondNapoleonPoint', 18], ['ClawsonPoint', 19],
  ['DeLongchampsPoint', 20], ['SchifflerPoint', 21], ['ExeterPoint', 22],
  ['BrocardMidpoint', 39], ['BevanPoint', 40],
])
const namedCenters = [...aliases, ...additionalAliases.keys()]
const vertices = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 3 }]
const source = 'A=(0,0)\nB=(4,0)\nC=(0,3)\nt=Polygon(A,B,C)'
const assignedTriangle = 'A=(-3.779,1.642)\nB=(-5.254,-3.384)\nC=(1.657,-3.487)\nc,a,b,t=Polygon(A,B,C)'

function near(actual, expected, tolerance = 1e-11) {
  assert.ok(actual, 'expected a finite center')
  assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) <= tolerance,
    `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}

function evaluate(expression) {
  const result = runProgram(expression)
  assert.deepEqual(result.errors, [], expression)
  return result.lineValues.get(1).point
}

test('ETC centers have the expected positions in a 3-4-5 triangle', () => {
  for (const [index, x, y] of [
    [1, 1, 1], [2, 4 / 3, 1], [3, 2, 1.5], [4, 0, 0], [5, 1, 0.75],
    [6, 0.72, 0.96], [7, 8 / 11, 9 / 11], [8, 2, 1], [9, 18 / 11, 12 / 11],
    [10, 1.5, 1], [11, 1, 2], [12, 1, 8 / 9], [19, 0, 0],
    [20, 4, 3], [21, 28 / 19, 21 / 19], [22, 4, 3], [23, -4, -3],
    [24, 0, 0], [25, 0, 0], [39, 738 / 769, 816 / 769], [40, 3, 2],
  ]) near(evaluate(`TriangleCenter((0,0),(4,0),(0,3),${index})`), { x, y })
})

test('isogonic centers agree with ETC barycentrics, including 60 and 120 degree angles', () => {
  // Independent ETC polynomial weights avoid singular trilinears at 60/120 degrees.
  for (const triangle of [vertices,
    [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 1, y: 2 }],
    [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: -1, y: 0.5 }],
    [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 0.5, y: Math.sqrt(3) / 2 }],
    [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: -0.5, y: Math.sqrt(3) / 2 }],
  ]) {
    const squaredSides = triangle.map((_, i) => {
      const a = triangle[(i + 1) % 3], b = triangle[(i + 2) % 3]
      return (a.x - b.x) ** 2 + (a.y - b.y) ** 2
    })
    const [a, b, c] = triangle
    const area = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2
    for (const index of [13, 14]) {
      const weights = squaredSides.map((a, i) => {
        const b = squaredSides[(i + 1) % 3], c = squaredSides[(i + 2) % 3]
        return a * a - 2 * (b - c) ** 2 + a * (b + c + (index === 13 ? 1 : -1) * 4 * Math.sqrt(3) * area)
      })
      const total = weights.reduce((sum, w) => sum + w, 0)
      const expected = {
        x: triangle.reduce((sum, p, i) => sum + p.x * weights[i], 0) / total,
        y: triangle.reduce((sum, p, i) => sum + p.y * weights[i], 0) / total,
      }
      near(triangleCenter(triangle, index), expected)
    }
  }
})

test('new coordinate centers agree with independent ETC trilinears in acute and obtuse triangles', () => {
  for (const triangle of [
    [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 1, y: 3 }],
    [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: -1, y: 0.5 }],
    [{ x: 0, y: 2 }, { x: -1, y: 0 }, { x: 1, y: 0 }],
  ]) {
    const sides = triangle.map((_, i) => {
      const b = triangle[(i + 1) % 3], c = triangle[(i + 2) % 3]
      return Math.hypot(b.x - c.x, b.y - c.y)
    })
    const angles = triangle.map((a, i) => {
      const b = triangle[(i + 1) % 3], c = triangle[(i + 2) % 3]
      return Math.acos(((b.x - a.x) * (c.x - a.x) + (b.y - a.y) * (c.y - a.y)) /
        (Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - a.x, c.y - a.y)))
    })
    const formulas = new Map([
      [12, (_, b, c) => 1 + Math.cos(b - c)],
      [15, a => Math.sin(a + Math.PI / 3)], [16, a => Math.sin(a - Math.PI / 3)],
      [17, a => 1 / Math.sin(a + Math.PI / 6)], [18, a => 1 / Math.sin(a - Math.PI / 6)],
      [19, a => Math.tan(a)], [21, (_, b, c) => 1 / (Math.cos(b) + Math.cos(c))],
      [24, a => Math.cos(2 * a) / Math.cos(a)], [25, a => Math.sin(a) * Math.tan(a)],
    ])
    for (const [index, trilinear] of formulas) {
      const weights = angles.map((a, i) => sides[i] * trilinear(a, angles[(i + 1) % 3], angles[(i + 2) % 3]))
      const total = weights.reduce((sum, weight) => sum + weight, 0)
      near(triangleCenter(triangle, index), {
        x: triangle.reduce((sum, point, i) => sum + weights[i] * point.x, 0) / total,
        y: triangle.reduce((sum, point, i) => sum + weights[i] * point.y, 0) / total,
      }, 1e-9)
    }
  }
})

test('Feuerbach contacts, Bevan circumcenters, and Euler-line centers satisfy geometric identities', () => {
  for (const triangle of [vertices,
    [{ x: -1, y: 2 }, { x: 4, y: -1 }, { x: 2, y: 5 }],
    [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: -1, y: 0.5 }],
    [{ x: 0, y: 2 }, { x: -1, y: 0 }, { x: 1, y: 0 }],
  ]) {
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
    const i = triangleCenter(triangle, 1), g = triangleCenter(triangle, 2)
    const o = triangleCenter(triangle, 3), n = triangleCenter(triangle, 5)
    const f = triangleCenter(triangle, 11), bevan = triangleCenter(triangle, 40)
    const [a, b, c] = triangle
    const r = Math.abs((b.x - a.x) * (i.y - a.y) - (b.y - a.y) * (i.x - a.x)) / distance(a, b)
    const radius = distance(o, a)
    assert.ok(Math.abs(distance(f, i) - r) < 1e-10)
    assert.ok(Math.abs(distance(f, n) - radius / 2) < 1e-10)
    const args = triangle.map(p => `(${p.x},${p.y})`)
    for (let j = 0; j < 3; j++) {
      const excenter = evaluate(`Excenter(${[args[j], args[(j + 1) % 3], args[(j + 2) % 3]].join(',')})`)
      assert.ok(Math.abs(distance(bevan, excenter) - 2 * radius) < 1e-10)
    }
    const sw = (distance(a, b) ** 2 + distance(b, c) ** 2 + distance(c, a) ** 2) / 2
    for (const [index, gWeight, oWeight] of [
      [22, 3 * radius ** 2, -sw], [23, 9 * radius ** 2, -2 * sw], [25, 6 * radius ** 2, -sw],
    ]) near(triangleCenter(triangle, index), {
      x: (gWeight * g.x + oWeight * o.x) / (gWeight + oWeight),
      y: (gWeight * g.y + oWeight * o.y) / (gWeight + oWeight),
    }, 1e-9)
  }
})

test('Napoleon centers handle zero denominators and indeterminate concurrency', () => {
  const angle = 150 * Math.PI / 180
  const triangle = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: Math.cos(angle), y: Math.sin(angle) }]
  near(triangleCenter(triangle, 17), triangle[0])
  const ambiguous = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: -0.5, y: Math.sqrt(3) / 2 }]
  for (const order of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) {
    assert.equal(triangleCenter(order.map(i => ambiguous[i]), 18), undefined)
  }
})

test('X(12) stays finite in a thin nondegenerate triangle when a side-length gap rounds to zero', () => {
  const triangle = [{ x: 0, y: 1e-9 }, { x: -1, y: 0 }, { x: 1, y: 0 }]
  near(triangleCenter(triangle, 12), triangle[0], 1e-18)
})

test('new named commands match their ETC indices and remain fixed through vertex drags', () => {
  const entries = [...additionalAliases]
  const document = createDocument(`${source}\n${entries.map(([name], i) => `P${i}=${name}(t)`).join('\n')}`)
  assert.deepEqual(document.result.errors, [])
  for (let i = 0; i < entries.length; i++) {
    near(document.result.variables.get(`P${i}`).point, triangleCenter(vertices, entries[i][1]))
    assert.equal(document.beginPointMove(5 + i), undefined)
  }
  const before = document.snapshot(), dependencies = document.result.dependencyGraph
  const movement = document.beginPointMove(3)
  movement.move({ x: -1, y: 0.5 })
  assert.deepEqual(document.result.errors, [])
  assert.equal(document.result.dependencyGraph, dependencies)
  entries.forEach(([, index], i) => near(document.result.variables.get(`P${i}`).point,
    triangleCenter([vertices[0], vertices[1], { x: -1, y: 0.5 }], index)))
  movement.move({ x: 2, y: 0 })
  assert.deepEqual(document.result.errors.map(error => error.row), entries.map((_, i) => 5 + i))
  movement.move({ x: 0, y: 3 })
  assert.deepEqual(document.result.errors, [])
  movement.cancel()
  assert.deepEqual(document.snapshot(), before)
})

test('all centers preserve vertex permutations, similarities, and very small/large scales', () => {
  for (const index of supportedTriangleCenters) {
    const expected = triangleCenter(vertices, index)
    for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
      const result = triangleCenter(order.map(i => vertices[i]), index)
      if (!expected) assert.equal(result, undefined, `X(${index})`)
      else near(result, expected)
    }
    for (const scale of [1e-100, 1e100]) {
      const result = triangleCenter(vertices.map(p => ({ x: -scale * p.y, y: scale * p.x })), index)
      if (!expected) assert.equal(result, undefined, `X(${index})`)
      else near({ x: result.x / scale, y: result.y / scale }, { x: -expected.y, y: expected.x })
    }
    const result = triangleCenter(vertices.map(p => ({ x: p.x + 1e10, y: p.y - 1e10 })), index)
    if (!expected) assert.equal(result, undefined, `X(${index})`)
    else near(result, { x: expected.x + 1e10, y: expected.y - 1e10 }, 4e-6)
  }
})

test('aliases and polygon overloads share results, accept nested/list values, and display only outputs', () => {
  const calls = aliases.flatMap((name, i) => [`${name}(A,B,C)`, `${name}(t)`, `TriangleCenter(t,${i + 1})`])
  const result = runProgram(`${source}\ncopy=t\nitems=[A,B,C,copy]\n${calls.join('\n')}\nFermatPoint(t)\nFermatPoint(A,B,C)\nTriangleCenter(items[3],13)\nIncenter(items[0],items[1],items[2])\nCentroid(Polygon(A,B,C))`)
  assert.deepEqual(result.errors, [])
  calls.forEach((_, i) => near(result.lineValues.get(7 + i).point, triangleCenter(vertices, Math.floor(i / 3) + 1)))
  near(result.lineValues.get(7 + calls.length).point, triangleCenter(vertices, 13))
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 3, 4, 4, 4, 4, 5, 5, 5, 5,
    ...Array.from({ length: calls.length + 5 }, (_, i) => i + 7)])
  assert.deepEqual([...result.editablePoints.keys()], [1, 2, 3])
})

test('the reported multiple-assignment triangle supports Orthocenter(t)', () => {
  const result = runProgram(`${assignedTriangle}\nH=Orthocenter(t)\nexpected=Orthocenter(A,B,C)`)
  assert.deepEqual(result.errors, [])
  assert.equal(result.variables.get('t').kind, 'region')
  const h = result.variables.get('H').point
  near(h, result.variables.get('expected').point)
  const points = ['A', 'B', 'C'].map(name => result.variables.get(name).point)
  points.forEach((vertex, i) => {
    const p = points[(i + 1) % 3], q = points[(i + 2) % 3]
    assert.ok(Math.abs((h.x - vertex.x) * (q.x - p.x) + (h.y - vertex.y) * (q.y - p.y)) < 1e-10)
  })
  assert.deepEqual([...result.editablePoints.keys()], [1, 2, 3])
})

test('all triangle commands accept triangular regions, aliases, and list-extracted regions', () => {
  const calls = [...namedCenters, 'FermatPoint', 'Incircle'].map(name => args => `${name}(${args})`)
  calls.push(...supportedTriangleCenters.map(index => args => `TriangleCenter(${args},${index})`))
  for (const call of calls) for (const argument of ['t', 'copy', 'items[0]', 'Region(A,B,C)']) {
    const result = runProgram(`${assignedTriangle}\ncopy=t\nitems=[copy]\nactual=${call(argument)}\nexpected=${call('A,B,C')}`)
    assert.deepEqual(result.errors, [], call(argument))
    assert.deepEqual(result.variables.get('actual'), result.variables.get('expected'), call(argument))
    assert.equal(result.graphs.filter(graph => graph.row === 7).length, 1)
    assert.deepEqual([...result.editablePoints.keys()], [1, 2, 3])
  }
})

test('multiple-assignment triangle regions follow vertex drags, recover from invalid polygons, and roll back', () => {
  const document = createDocument(`${assignedTriangle}\nH=Orthocenter(t)\ncopy=t\nitems=[copy]\nO=Orthocenter(items[0])\nI=Incircle(copy)`)
  assert.deepEqual(document.result.errors, [])
  const before = document.snapshot(), dependencies = document.result.dependencyGraph
  const movement = document.beginPointMove(1)
  movement.move({ x: -3, y: 2 })
  assert.deepEqual(document.result.errors, [])
  assert.equal(document.result.dependencyGraph, dependencies)
  const current = ['A', 'B', 'C'].map(name => document.result.variables.get(name).point)
  near(document.result.variables.get('H').point, triangleCenter(current, 4))
  near(document.result.variables.get('O').point, document.result.variables.get('H').point)
  near(document.result.variables.get('I').parameterization.focus, triangleCenter(current, 1))
  movement.move(document.result.variables.get('B').point)
  assert.deepEqual(document.result.errors.map(error => error.row), [4, 5, 6, 7, 8, 9])
  movement.move({ x: -3, y: 2 })
  assert.deepEqual(document.result.errors, [])
  movement.cancel()
  assert.deepEqual(document.snapshot(), before)
})

test('FermatPoint minimizes distance, switching to the wide vertex at 120 degrees', () => {
  for (const angle of [90, 119.999, 120, 120.001, 140, 170]) {
    const radians = angle * Math.PI / 180
    const triangle = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: Math.cos(radians), y: Math.sin(radians) }]
    for (const order of [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1]]) {
      const args = order.map(i => `(${triangle[i].x},${triangle[i].y})`).join(',')
      const point = evaluate(`FermatPoint(${args})`)
      if (angle >= 120) near(point, triangle[0])
      else {
        assert.ok(Math.hypot(point.x, point.y) > 1e-7)
        const unitVectors = triangle.map(p => {
          const length = Math.hypot(p.x - point.x, p.y - point.y)
          return { x: (p.x - point.x) / length, y: (p.y - point.y) / length }
        })
        near(unitVectors.reduce((sum, p) => ({ x: sum.x + p.x, y: sum.y + p.y }), { x: 0, y: 0 }),
          { x: 0, y: 0 }, 1e-9)
      }
      if (angle > 120) assert.ok(Math.hypot(...Object.values(evaluate(`TriangleCenter(${args},13)`))) > 1e-6)
    }
  }
})

test('equilateral centers coincide except for centers without a unique finite position', () => {
  const triangle = [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: Math.sqrt(3) }]
  for (const index of supportedTriangleCenters) {
    if ([11, 14, 16, 23, 36, 44, 50, 59, 67, 74, 80, 88, 94, 98, 99, 100,
      ...Array.from({ length: 39 }, (_, i) => 101 + i), ...Array.from({ length: 8 }, (_, i) => 146 + i),
      162, 163, 186, 187, 190].includes(index)) {
      assert.equal(triangleCenter(triangle, index), undefined, `X(${index})`)
    }
    else near(triangleCenter(triangle, index), { x: 1, y: Math.sqrt(3) / 3 })
  }
  near(evaluate('FermatPoint((0,0),(2,0),(1,sqrt(3)))'), { x: 1, y: Math.sqrt(3) / 3 })
})

test('invalid overloads, unsupported indices, and degenerate triangles fail only their rows', () => {
  const invalid = [
    'TriangleCenter()', 'TriangleCenter(A,B,C)', 'TriangleCenter(t)', 'TriangleCenter(t,1,2)',
    'TriangleCenter(A,B,1,1)', 'TriangleCenter(A,B,C,t)',
    ...[0, -1, 1.5, 1e100].map(index => `TriangleCenter(t,${index})`),
    'TriangleCenter(Region(A,B,(4,3),C),1)', 'TriangleCenter([A,B,C],1)',
    'TriangleCenter(Polygon(A,B,(4,3),C),1)',
    ...[...namedCenters, 'FermatPoint'].flatMap(name => [`${name}()`, `${name}(A,B)`, `${name}(1)`,
      `${name}(t,1)`, `${name}(A,B,1)`, `${name}(Region(A,B,(4,3),C))`, `${name}(Polygon(A,B,(4,3),C))`]),
    ...supportedTriangleCenters.flatMap(index => [
      `TriangleCenter(A,A,C,${index})`, `TriangleCenter(A,B,(2,0),${index})`,
      `TriangleCenter(Polygon(A,B,(2,0)),${index})`,
    ]),
    'FermatPoint(A,A,C)', 'FermatPoint(A,B,(2,0))',
    ...[11, 14, 16, 23].map(index => `TriangleCenter((0,0),(2,0),(1,sqrt(3)),${index})`),
    'SecondNapoleonPoint((0,0),(1,0),(-0.5,sqrt(3)/2))',
    'ExeterPoint((0,sqrt(2sqrt(3)-3)),(-1,0),(1,0))',
  ]
  for (const expression of invalid) {
    const result = runProgram(`${source}\nP=${expression}\nQ=P\n42`)
    assert.deepEqual(result.errors.map(error => error.row), [5, 6], expression)
    assert.ok(result.errors.every(error => error.kind === 'value'), expression)
    assert.equal(result.lineValues.get(7).value, 42)
  }
  for (const index of [30, 201, 999]) {
    assert.equal(runProgram(`${source}\nTriangleCenter(t,${index})`).errors[0].message,
      `Triangle center X(${index}) is not supported.`)
  }
  for (const name of ['TriangleCenter', ...namedCenters, 'FermatPoint']) {
    assert.equal(runProgram(`${name}=1`).errors[0].kind, 'syntax')
  }
})

test('vertex drags reevaluate fixed centers and aliases, recover from degeneracy, and roll back', () => {
  const document = createDocument(`${source}\nI=Incenter(t)\nJ=I\nO=TriangleCenter(A,B,C,3)\nF=FermatPoint(t)\nI.x`)
  const before = document.snapshot(), dependencies = document.result.dependencyGraph
  for (const row of [5, 6, 7, 8]) assert.equal(document.beginPointMove(row), undefined)
  const movement = document.beginPointMove(3)
  movement.move({ x: 0, y: 4 })
  assert.equal(document.result.dependencyGraph, dependencies)
  near(document.result.variables.get('I').point, { x: 4 - 2 * Math.sqrt(2), y: 4 - 2 * Math.sqrt(2) })
  assert.equal(document.result.variables.get('I'), document.result.variables.get('J'))
  movement.move({ x: 2, y: 0 })
  assert.deepEqual(document.result.errors.map(error => error.row), [5, 6, 7, 8, 9])
  movement.move({ x: -1, y: 0.5 })
  assert.deepEqual(document.result.errors, [])
  near(document.result.variables.get('F').point, { x: 0, y: 0 })
  movement.cancel()
  assert.deepEqual(document.snapshot(), before)
  near(document.result.variables.get('I').point, { x: 1, y: 1 })
})
