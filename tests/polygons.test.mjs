/* Tests Polygon output bindings, dependency failures, and dynamic segment constructions. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram, parseProgram, evaluateProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { getDependentRows } = await import(moduleUrl('src/language/dependencies.ts'))
const { formatValue } = await import(moduleUrl('src/utils/format-value.ts'))

const triangle = 'A=(-1,0)\nB=(1,0)\nC=(0,1)\nc, a, b, region1 = Polygon(A,B,C)'

test('polygon previews stroke shared edges once, including reversed edges and coincident aliases', () => {
  const document = createDocument('A=(0,0)\nB=(2,0)\nC=(0,2)\nD=A')
  const before = document.snapshot()
  for (const [vertices, target, count] of [
    [['A'], { x: -0.7, y: -5.5 }, 1],
    [['A', 'B'], { x: 0, y: 0 }, 1],
    [['A', 'B'], { x: 2, y: 0 }, 1],
    [['A', 'B', 'C'], { x: 0, y: 0 }, 3],
    [['A', 'B', 'D', 'C'], { x: 0, y: 0 }, 2],
    [['A', 'B', 'C'], { x: 3, y: 2 }, 4],
  ]) {
    assert.equal(document.previewPolygon(vertices, target).length, count, `${vertices} toward ${JSON.stringify(target)}`)
  }
  assert.deepEqual(document.snapshot(), before)
})

test('Polygon binds ordered ordinary segments and a region, displaying every output on its source row', () => {
  const result = runProgram(`${triangle}
ab=Segment(A,B)
bc=Segment(B,C)
ca=Segment(C,A)
fill=Region(A,B,C)
P=Point(c)
hits=IntersectList(c,a)
copy=region1`)
  assert.deepEqual(result.errors, [])
  for (const [output, expected] of [['c', 'ab'], ['a', 'bc'], ['b', 'ca'], ['region1', 'fill']]) {
    assert.deepEqual(result.variables.get(output), result.variables.get(expected))
  }
  assert.deepEqual(result.graphs.filter(graph => graph.row === 4).map(({ name, equation }) => [name, equation.kind]), [
    ['c', 'line'], ['a', 'line'], ['b', 'line'], ['region1', 'region'],
  ])
  assert.deepEqual(result.variables.get('P').point, { x: 0, y: 0 })
  assert.deepEqual(result.variables.get('hits').items, [{ kind: 'point', point: { x: 1, y: 0 } }])
  assert.equal(result.variables.get('copy'), result.variables.get('region1'))
  assert.equal(result.editablePoints.has(4), false)
})

test('Polygon supports arbitrary vertex counts and expressions, closing the final edge to the first input', () => {
  for (let count = 3; count <= 12; count++) {
    const points = Array.from({ length: count }, (_, i) => `(${i},${i % 3})`)
    const names = Array.from({ length: count }, (_, i) => `edge_${i}`)
    const result = runProgram(`${names.join(',')},r=Polygon(${points.join(',')})`)
    assert.deepEqual(result.errors, [])
    assert.equal(result.graphs.length, count + 1)
    const vertices = result.variables.get('r').points
    names.forEach((name, index) => {
      const edge = result.variables.get(name)
      assert.equal(edge.kind, 'curve')
      assert.equal(edge.parameterization.segment, true)
      assert.deepEqual(edge.parameterization.origin, vertices[index])
      const next = vertices[(index + 1) % count]
      assert.deepEqual(edge.parameterization.direction, {
        x: next.x - vertices[index].x, y: next.y - vertices[index].y,
      })
    })
  }
  const result = runProgram('s,t,u,r=Polygon(Midpoint((0,0),(2,0)),(3,0),(1,sqrt(4)))')
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.variables.get('r').points, [{ x: 1, y: 0 }, { x: 3, y: 0 }, { x: 1, y: 2 }])
})

test('invalid Polygon arguments and output counts fail atomically without blocking independent rows', () => {
  for (const [source, message] of [
    ['a,b,c,r=Polygon()', 'Polygon() expects at least three point arguments.'],
    ['a,b,c,r=Polygon((0,0),(1,0))', 'Polygon() expects at least three point arguments.'],
    ['a,b,c,r=Polygon((0,0),2,(0,1))', 'Polygon() expects at least three point arguments.'],
    ['a,b,c,r=Polygon((0,0),(0,0),(0,1))', 'Polygon() requires distinct consecutive vertices, including the closing edge.'],
    ['a,b,c,r=Polygon((0,0),(1,0),(0,0))', 'Polygon() requires distinct consecutive vertices, including the closing edge.'],
    ['a,b,c,r=Polygon((0,0),(1,0),(1,1),(0,1))', 'Polygon assignment expects 4 edge names followed by one region name.'],
    ['a,b,c,d,r=Polygon((0,0),(1,0),(0,1))', 'Polygon assignment expects 3 edge names followed by one region name.'],
    ['a,b,c,r=[1,2,3,4]', 'Multiple assignment requires a Polygon value.'],
  ]) {
    const result = runProgram(`${source}\na\nb\nc\nr\nindependent=42`)
    assert.equal(result.errors[0].message, message, source)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2, 3, 4, 5], source)
    assert.ok(result.errors.slice(1).every(error => error.message.includes('definition failed')), source)
    assert.deepEqual([...result.variables.keys()], ['independent'], source)
    assert.deepEqual(result.graphs, [], source)
    assert.equal(result.lineValues.has(1), false)
  }
})

test('all polygon names participate in duplicate, reserved, and malformed-definition diagnostics', () => {
  for (const definition of [
    'a,a,b,r=Polygon((0,0),(1,0),(0,1))',
    'a,b,Point,r=Polygon((0,0),(1,0),(0,1))',
    'a,b,x,r=Polygon((0,0),(1,0),(0,1))',
    'a,b,c,r=Polygon(',
    'a,b,c,r=@',
  ]) {
    const result = runProgram(`${definition}\na\nb\nr\nGraph("y=0")`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2, 3, 4], definition)
    assert.equal(result.errors[0].kind, 'syntax', definition)
    assert.ok(result.errors.slice(1).every(error => error.message.includes('definition failed')), definition)
    assert.deepEqual(result.graphs.map(graph => graph.row), [5])
  }
  const result = runProgram(`${triangle}\nc=1\na\nregion1\nPolygon=2`)
  assert.deepEqual(result.errors.map(error => error.row), [4, 5, 6, 7, 8])
  for (const name of ['a', 'b', 'c', 'region1']) assert.equal(result.variables.has(name), false)
  for (const source of ['a,=Polygon((0,0),(1,0),(0,1))', 'a,b r=Polygon((0,0),(1,0),(0,1))']) {
    assert.equal(runProgram(source).errors[0].kind, 'syntax')
  }
})

test('dependency links include every output, survive malformed right sides, and preserve top-to-bottom evaluation', () => {
  const result = runProgram(`${triangle}\ns=c\nt=region1\nP=Point(a)\nQ=P`)
  const graph = result.dependencyGraph
  for (const name of ['a', 'b', 'c', 'region1']) assert.deepEqual(graph.definitions.get(name), new Set([4]))
  assert.deepEqual(graph.dependencies.get(4), new Set([1, 2, 3]))
  assert.deepEqual(getDependentRows(graph, [1]), new Set([4, 5, 6, 7, 8]))
  const malformed = runProgram('a,b,c,r=Polygon(\ns=a\nt=r')
  assert.deepEqual(malformed.dependencyGraph.dependencies.get(2), new Set([1]))
  assert.deepEqual(malformed.dependencyGraph.dependencies.get(3), new Set([1]))
  const forward = runProgram(`c\n${triangle}`)
  assert.deepEqual(forward.errors.map(error => error.row), [1])
  assert.equal(forward.variables.get('c').kind, 'curve')
})

test('vertex drags update all polygon outputs and retain constrained segment parameters through failure and rollback', () => {
  const source = 'A=Point()\nB=(4,0)\nC=(0,3)\nc,a,b,r=Polygon(A,B,C)\nP=Point(c)\ns=c\nfill=r'
  const document = createDocument(source)
  document.beginPointMove(5).move({ x: 1, y: 2 })
  assert.deepEqual(document.result.variables.get('P').point, { x: 1, y: 0 })
  const original = document.snapshot()
  const move = document.beginPointMove(1)
  move.move({ x: 0, y: 4 })
  assert.deepEqual(document.result.variables.get('P').point, { x: 1, y: 3 })
  assert.deepEqual(document.result.variables.get('fill').points[0], { x: 0, y: 4 })
  assert.equal(document.result.variables.get('s'), document.result.variables.get('c'))
  const moved = document.snapshot()
  move.move({ x: 4, y: 0 })
  assert.deepEqual(document.result.errors.map(error => error.row), [4, 5, 6, 7])
  assert.deepEqual(document.result.graphs.map(graph => graph.row), [1, 2, 3])
  move.move({ x: -4, y: 0 })
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.result.variables.get('P').point, { x: -2, y: 0 })
  move.cancel()
  assert.deepEqual(document.result.variables.get('P').point, { x: 1, y: 0 })
  document.restore(moved)
  assert.deepEqual(document.result.variables.get('P').point, { x: 1, y: 3 })
  document.restore(original)
  assert.deepEqual(document.result.variables.get('P').point, { x: 1, y: 0 })
  assert.equal(document.source, source)
})

test('standalone, assigned, aliased, and list-extracted polygons draw their outputs without displaying nested polygons', () => {
  const call = 'Polygon((0,0),(1,0),(0,1))'
  const result = runProgram(`${call}\np=${call}\nq=p\nitems=[p,${call}]\nz=items[1]\na,b,c,r=p`)
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.graphs.map(graph => graph.row), [
    1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 5, 5, 5, 5, 6, 6, 6, 6,
  ])
  assert.equal(result.variables.get('p'), result.variables.get('q'))
  assert.equal(formatValue(result.variables.get('p')), '0.5')
  assert.equal(result.variables.get('r').kind, 'region')
  assert.deepEqual(result.editablePoints, new Map())
  // Prepared programs produce fresh geometry as coordinates change.
  const lines = parseProgram('A=Point()\na,b,c,r=Polygon(A,(2,0),(0,2))')
  assert.equal(evaluateProgram(lines, new Map([[1, { x: -1, y: 0 }]])).variables.get('r').points[0].x, -1)
})

test('point creation avoids every name bound by a polygon, including malformed definitions', () => {
  const document = createDocument('A,B,C,D=Polygon((0,0),(1,0),(0,1))')
  document.appendPoint({ x: 2, y: 3 })
  assert.ok(document.source.endsWith('E = (2, 3)'))
  document.updateSource('A,B,C,D=Polygon(')
  document.appendPoint({ x: 3, y: 4 })
  assert.ok(document.source.endsWith('E = (3, 4)'))
})

test('polygon annotations format only areas with normal rounding and full-precision tooltips', () => {
  for (const [call, area, tag] of [
    ['Polygon((-1,0),(1,0),(0,1))', 1, '1'],
    ['Polygon((0,0),(1,0),(0,2/3))', 1 / 3, '0.33'],
    ['Polygon((0,0),(0,2/3),(1,0))', 1 / 3, '0.33'],
    ['Polygon((0,0),(1e-50,0),(0,1e-50))', 5e-101, '5e-101'],
    ['Polygon((0,0),(1,1),(2,2))', 0, '0'],
    ['Polygon((-2,-1),(2,1),(-2,1),(2,-1))', 0, '0'],
  ]) {
    const value = runProgram(call).lineValues.get(1)
    assert.equal(formatValue(value), tag, call)
    assert.equal(formatValue(value, String), String(area), call)
  }
})

test('polygon tool triangle names follow opposite vertices and skip occupied names', () => {
  const document = createDocument('A=(0,0)\nB=(2,0)\nC=(0,2)\nc=7\nc1=missing\nt=8')
  const row = document.appendPolygon(['A', 'B', 'C'])
  assert.equal(row, 7)
  assert.ok(document.source.endsWith('c2, a, b, t1 = Polygon(A, B, C)'))
  const values = document.result.variables
  assert.deepEqual(values.get('c2').parameterization.origin, values.get('A').point)
  assert.deepEqual(values.get('a').parameterization.origin, values.get('B').point)
  assert.deepEqual(values.get('b').parameterization.origin, values.get('C').point)
  const source = document.source
  assert.equal(document.appendPolygon(['A', 'A', 'C']), undefined)
  assert.equal(document.appendPolygon(['A', 'missing', 'C']), undefined)
  assert.equal(document.appendPolygon(['A', 'B']), undefined)
  assert.equal(document.source, source)
})

test('lowercased vertex names avoid reserved functions and preserve underscores', () => {
  const document = createDocument('SQRT=(0,0)\nA_1=(2,0)\nB=(0,2)')
  document.appendPolygon(['SQRT', 'A_1', 'B'])
  assert.ok(document.source.endsWith('b, sqrt1, a_1, t = Polygon(SQRT, A_1, B)'))
  assert.deepEqual(document.result.errors, [])
})

test('nontriangular polygons reserve their region name and number available sides in order', () => {
  const document = createDocument('A=(0,0)\nB=(2,0)\nC=(2,2)\nD=(0,2)\na=7\nb1=8\nb2=9')
  document.appendPolygon(['A', 'B', 'C', 'D'])
  assert.ok(document.source.endsWith('b3, b4, b5, b6, b = Polygon(A, B, C, D)'))
  assert.deepEqual(document.result.errors, [])
  const frame = document.result.variables.get('b3').parameterization
  document.beginPointMove(1).move({ x: -1, y: -1 })
  assert.notDeepEqual(document.result.variables.get('b3').parameterization, frame)
})

test('polygon previews contain only bounded edges and never alter source or stored input state', () => {
  const document = createDocument('A=(0,0)\nB=(2,0)')
  const before = document.snapshot()
  const preview = document.previewPolygon(['A', 'B'], { x: 1, y: 2 })
  assert.equal(preview.length, 3)
  assert.ok(preview.every(equation => equation.kind === 'line' && equation.inequality))
  assert.deepEqual(document.previewPolygon([], { x: 1, y: 2 }), [])
  assert.deepEqual(document.snapshot(), before)
})
