/* Both directed regular constructions, ordinary polygon outputs, and reversible drags. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { regularPolygon, polygonDirection } = await import(moduleUrl('src/geometry/regular-polygons.ts'))
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const close = (actual, expected, tolerance = 1e-10) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≠ ${expected}`)

test('directed side and center constructions have equal sides and prescribed winding at different scales', () => {
  for (const sides of [3, 4, 5, 12, 1000]) for (const direction of [-1, 1]) {
    for (const scale of [1e-100, 1, 1e100]) for (const byCenter of [false, true]) {
      const first = { x: 2 * scale, y: -3 * scale }, second = { x: 5 * scale, y: scale }
      const points = regularPolygon(first, second, sides, direction, byCenter)
      assert.equal(points.length, sides)
      assert.equal(points[0], byCenter ? second : first)
      if (!byCenter) assert.equal(points[1], second)
      const length = byCenter ? 10 * scale * Math.sin(Math.PI / sides) : 5 * scale
      let area = 0
      for (let i = 0; i < sides; i++) {
        const a = points[i], b = points[(i + 1) % sides]
        close(Math.hypot(b.x - a.x, b.y - a.y) / length, 1)
        area += (a.x / scale) * (b.y / scale) - (a.y / scale) * (b.x / scale)
        if (byCenter) close(Math.hypot(a.x - first.x, a.y - first.y) / scale, 5)
      }
      assert.equal(Math.sign(area), direction)
    }
  }
})

test('regular polygons support aliases, ordinary indexing, multiple outputs, queries and constrained sides', () => {
  const result = runProgram(`A=(0,0)
B=(2,0)
p=RegularPolygon(A,B,4)
q=p
e,f,g,h,r=q
v=Vertex(p,3)
s=Side(q,1)
P=Point(s)
area=Area(p)
perimeter=Perimeter(q)
angles=InteriorAngles(r)
c=RegularPolygonByCenter(A,B,4,-1)
center=Centroid(Vertex(c,1),Vertex(c,2),Vertex(c,3))`)
  assert.deepEqual(result.errors, [])
  assert.equal(result.variables.get('p'), result.variables.get('q'))
  assert.equal(result.variables.get('s'), result.variables.get('e'))
  assert.equal(result.variables.get('s').parameterization.segment, true)
  close(result.variables.get('v').point.x, 2)
  close(result.variables.get('v').point.y, 2)
  close(result.variables.get('area').value, 4)
  close(result.variables.get('perimeter').value, 8)
  result.variables.get('angles').items.forEach(value => close(value.value, 90))
  assert.equal(result.graphs.filter(graph => graph.row === 3).length, 5)
  assert.equal(result.graphs.filter(graph => graph.row === 5).length, 5)
  assert.equal(result.editablePoints.has(6), false)
  assert.ok(result.isPointOnCurve(result.variables.get('A'), result.variables.get('s').equation))
  assert.ok(result.isPointOnCurve(result.variables.get('B'), result.variables.get('s').equation))
  assert.ok(result.isPointOnCurve(result.variables.get('v'), result.variables.get('f').equation))
  assert.ok(result.isPointOnCurve(result.variables.get('P'), result.variables.get('s').equation))
})

test('input drags reuse prepared dependencies and recover from coincident inputs with exact rollback', () => {
  for (const command of ['RegularPolygon', 'RegularPolygonByCenter']) {
    const document = createDocument(`A=Point()\nB=(2,0)\np=${command}(A,B,4)\nv=Vertex(p,2)\ns=Side(p,1)\nP=Point(s)\na=Area(p)`)
    const original = document.snapshot(), dependencies = document.result.dependencyGraph
    const move = document.beginPointMove(1)
    move.move({ x: 1, y: 1 })
    assert.deepEqual(document.result.errors, [])
    close(document.result.variables.get('a').value, command === 'RegularPolygon' ? 2 : 4)
    assert.equal(document.result.dependencyGraph, dependencies)
    assert.equal(document.beginPointMove(4), undefined)
    const moved = document.snapshot()
    move.move({ x: 2, y: 0 })
    assert.deepEqual(document.result.errors.map(error => error.row), [3, 4, 5, 6, 7])
    move.move({ x: -1, y: 0 })
    assert.deepEqual(document.result.errors, [])
    move.cancel()
    assert.deepEqual(document.snapshot(), original)
    document.restore(moved)
    close(document.result.variables.get('a').value, command === 'RegularPolygon' ? 2 : 4)
  }
})

test('whole-polygon translations move only original free inputs once, including aliases', () => {
  for (const command of ['RegularPolygon', 'RegularPolygonByCenter']) {
    const document = createDocument(`A=(0,0)\nB=(2,0)\np=${command}(A,B,5)\nq=p\nv=Vertex(p,3)\nfixed=${command}(A,v,4)`)
    assert.deepEqual(document.translationTargets.get(3), [1, 2])
    assert.deepEqual(document.translationTargets.get(4), [1, 2])
    assert.equal(document.translationTargets.has(5), false)
    assert.equal(document.translationTargets.has(6), false)
    const before = document.snapshot(), points = document.result.variables.get('p').region.points
    const move = document.beginTranslation([1, 3, 4])
    move.move({ x: 3, y: -2 })
    document.result.variables.get('p').region.points.forEach((p, i) => {
      close(p.x, points[i].x + 3); close(p.y, points[i].y - 2)
    })
    move.cancel()
    assert.deepEqual(document.snapshot(), before)
  }
})

test('side counts and directions fail locally without allocating unbounded polygons', () => {
  for (const command of ['RegularPolygon', 'RegularPolygonByCenter']) {
    for (const args of ['(0,0),(1,0),2', '(0,0),(1,0),3.5', '(0,0),(1,0),1001',
      '(0,0),(1,0),1e100', '(0,0),(1,0),4,0', '(0,0),(1,0),4,2',
      '(0,0),(0,0),4', '(0,0),3,4', '(0,0),(1,0)', '(0,0),(1,0),4,1,1']) {
      const result = runProgram(`bad=${command}(${args})\ndependent=bad\nindependent=42`)
      assert.deepEqual(result.errors.map(error => error.row), [1, 2], `${command}(${args})`)
      assert.equal(result.variables.get('independent').value, 42)
    }
  }
})

test('side picking follows the oriented input line at any scale and rejects clicks on it', () => {
  for (const scale of [1e-150, 1, 1e150]) {
    const a = { x: 0, y: 0 }, b = { x: 2 * scale, y: 2 * scale }
    const left = { x: scale, y: 3 * scale }, right = { x: 3 * scale, y: scale }
    assert.equal(polygonDirection(a, b, left), 1)
    assert.equal(polygonDirection(a, b, right), -1)
    assert.equal(polygonDirection(b, a, left), -1)
    assert.equal(polygonDirection(a, b, { x: scale, y: scale }), undefined)
    assert.equal(polygonDirection(a, a, left), undefined)
  }
  assert.equal(polygonDirection({ x: 0, y: 0 }, { x: 1e-200, y: 0 }, { x: 0, y: 1e200 }), 1)
})

test('tool outputs reuse selected vertices and create fixed, incident named vertices that follow input drags', () => {
  for (const command of ['RegularPolygon', 'RegularPolygonByCenter']) {
    const document = createDocument('A=Point()\nB=(2,0)\nC=missing\nQ=B')
    const polygonRow = document.appendCommand(command, 'A, Q, 4, -1')
    const firstGenerated = command === 'RegularPolygon' ? 3 : 2
    const vertexRows = Array.from({ length: 5 - firstGenerated }, (_, i) => polygonRow + i + 1)
    assert.equal(document.result.lineValues.get(polygonRow).kind, 'polygon')
    assert.deepEqual(document.result.errors.map(error => error.row), [3])
    assert.equal(document.result.graphs.filter(graph => graph.row === polygonRow).length, 5)
    assert.equal((document.source.match(/Vertex\(/g) ?? []).length, vertexRows.length)
    assert.match(document.source, /D = Vertex\(/, 'failed definitions still reserve their names')
    const check = () => {
      const polygon = document.result.lineValues.get(polygonRow)
      vertexRows.forEach((row, i) => {
        const vertex = document.result.lineValues.get(row), index = firstGenerated - 1 + i
        assert.deepEqual(vertex.point, polygon.region.points[index])
        assert.equal(document.beginPointMove(row), undefined)
        assert.ok(document.result.isPointOnCurve(vertex, polygon.edges[index].equation))
        assert.ok(document.result.isPointOnCurve(vertex, polygon.edges[(index + 3) % 4].equation))
      })
    }
    check()
    const before = document.snapshot(), move = document.beginPointMove(1)
    move.move({ x: -1, y: 1 })
    check()
    const moved = document.snapshot()
    move.cancel(); assert.deepEqual(document.snapshot(), before); check()
    document.restore(moved); check()
    const source = document.source
    document.updateSource(`${source}\nn=7`); check()
    const stable = document.snapshot()
    assert.throws(() => document.appendCommand(command, 'A, Q, 2'))
    assert.deepEqual(document.snapshot(), stable)
  }
})

test('regular polygon output names avoid collisions and include nested initial vertices without creating free points', () => {
  const occupied = Array.from({ length: 26 }, (_, i) => `${String.fromCharCode(65 + i)}=(${i},0)`).join('\n')
  const document = createDocument(occupied)
  const row = document.appendCommand('RegularPolygon', 'A, B, 4')
  assert.equal(document.result.lineValues.get(row).kind, 'polygon')
  assert.ok(document.source.endsWith('A_1 = Vertex(a, 3)\nB_1 = Vertex(a, 4)'))
  assert.deepEqual(document.result.errors, [])
  for (const command of ['RegularPolygon', 'RegularPolygonByCenter']) {
    const nested = createDocument()
    nested.appendCommand(command, '(0,0), (2,0), 4')
    assert.equal(nested.result.graphs.filter(graph => graph.equation.kind === 'point').length, 4)
    assert.equal(nested.result.editablePoints.size, 0)
    assert.deepEqual(nested.result.errors, [])
  }
})
