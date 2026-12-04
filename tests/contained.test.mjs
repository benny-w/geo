/* Closed-region containment, even-odd interiors, argument validation, and updates. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { regionContainsPoint, regionContainment, nearestRegionBoundaryPoint } = await import(moduleUrl('src/geometry/regions.ts'))
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { formatValue } = await import(moduleUrl('src/utils/format-value.ts'))

const region = points => ({ kind: 'region', points: points.map(([x, y]) => ({ x, y })) })
const argumentsFor = points => points.map(([x, y]) => `(${x},${y})`).join(',')

test('containment supplies continuous signed boundary distances at varied scales without widening predicate truth', () => {
  for (const scale of [1e-150, 1, 1e150]) {
    const square = region([[0, 0], [4 * scale, 0], [4 * scale, 4 * scale], [0, 4 * scale]])
    const samples = [3, 4, 5, 6].map(x => regionContainment(square, { x: x * scale, y: 2 * scale }))
    for (const sample of samples) {
      assert.equal(sample.relation, 'lessEqual')
      assert.ok(Number.isFinite(sample.value))
    }
    assert.ok(samples[0].value < 0)
    assert.equal(Math.abs(samples[1].value), 0)
    assert.ok(samples[2].value > 0)
    assert.ok(Math.abs(samples[3].value - 2 * samples[2].value) < 1e-12)
    assert.equal(samples[2].satisfied, false)
    assert.deepEqual(nearestRegionBoundaryPoint(square, { x: 5 * scale, y: 5 * scale }), { x: 4 * scale, y: 4 * scale })
  }
})

test('IsContained includes interiors, all edges, and vertices in either winding and at varied scales', () => {
  const vertices = [[0, 0], [4, 0], [4, 4], [0, 4]]
  for (const winding of [vertices, [...vertices].reverse()]) {
    for (const scale of [1e-150, 1, 1e150]) {
      const polygon = region(winding.map(([x, y]) => [x * scale, y * scale]))
      for (const [x, y, expected] of [
        [2, 2, true], [0, 0, true], [4, 0, true], [4, 4, true], [0, 4, true],
        [2, 0, true], [4, 2, true], [2, 4, true], [0, 2, true],
        [-1, 2, false], [5, 2, false], [2, -1, false], [2, 5, false],
        [5, 0, false], [0, 5, false], [2, -1e-12, false],
      ]) assert.equal(regionContainsPoint(polygon, { x: x * scale, y: y * scale }), expected)
    }
  }
  assert.equal(regionContainsPoint(region([[1e12, 1e12], [1e12 + 4, 1e12], [1e12, 1e12 + 4]]),
    { x: 1e12 + 2, y: 1e12 + 2 }), true)
  assert.equal(regionContainsPoint(region([[-1e308, -1e308], [1e308, -1e308], [0, 1e308]]),
    { x: 0, y: 5e307 }), true)
})

test('containment respects concave cutouts, sloped boundaries, and even-odd self intersections', () => {
  for (const [vertices, samples] of [
    [[[0, 0], [4, 0], [0, 4]], [[1, 1, true], [2, 2, true], [3, 3, false], [2, 2 + 1e-12, false]]],
    [[[0, 0], [4, 0], [4, 4], [2, 1], [0, 4]], [[2, 0.5, true], [2, 1, true], [2, 3, false]]],
    [[[-2, -1], [2, 1], [-2, 1], [2, -1]], [[0, 0.75, true], [0, -0.75, true], [0, 0, true], [1.5, 0, false]]],
    // Two traversals cancel the fill, while the boundary remains included.
    [[[0, 0], [4, 0], [0, 4], [0, 0], [4, 0], [0, 4]], [[1, 1, false], [2, 0, true]]],
    [[[0, 0], [0, 0], [4, 0], [0, 4], [0, 0]], [[1, 1, true], [0, 0, true], [3, 3, false]]],
    [[[0, 0], [1, 1], [2, 2]], [[1.5, 1.5, true], [1, 1.1, false], [3, 3, false]]],
    [[[2, 3], [2, 3], [2, 3]], [[2, 3, true], [3, 3, false]]],
  ]) {
    for (const winding of [vertices, [...vertices].reverse()]) {
      for (const [x, y, expected] of samples) {
        assert.equal(regionContainsPoint(region(winding), { x, y }), expected, JSON.stringify({ winding, x, y }))
        for (const constructor of ['Region', 'Polygon']) {
          if (constructor === 'Polygon' && vertices.some((a, i) => a.toString() === vertices[(i + 1) % vertices.length].toString())) continue
          const expression = `IsContained((${x},${y}),${constructor}(${argumentsFor(winding)}))`
          const result = runProgram(expression)
          assert.deepEqual(result.errors, [], expression)
          assert.equal(formatValue(result.lineValues.get(1)), String(expected), expression)
          assert.deepEqual(result.graphs, [])
        }
      }
    }
  }
})

test('IsContained works through aliases, extracted regions, transformations, and conjunctions', () => {
  const result = runProgram('p=Polygon((0,0),(4,0),(0,4))\nr=p[3]\nalias=r\nitems=[alias,p]\nP=(1,1)\npointAlias=P\nflag=IsContained(pointAlias,items[0]) && IsContained(P,items[1]) && IsConvex(p)\nIsContained((2,2),r)\nIsContained((3,3),p)\nIsContained(P,Translate(r,(1,1)))')
  assert.deepEqual(result.errors, [])
  assert.equal(formatValue(result.variables.get('flag')), 'true')
  for (const [row, expected] of [[8, 'true'], [9, 'false'], [10, 'true']]) {
    assert.equal(formatValue(result.lineValues.get(row)), expected)
  }
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 1, 1, 1, 2, 3, 5, 6])
})

test('invalid membership signatures and reserved names produce row-local errors', () => {
  for (const name of ['IsOn', 'IsContained']) {
    for (const args of ['', '(0,0)', '(0,0),Region((0,0),(1,0),(0,1)),2',
      '2,Region((0,0),(1,0),(0,1))', '(0,0),(1,1)',
      '(0,0),[(0,0),(1,0),(0,1)]', 'Region((0,0),(1,0),(0,1)),(0,0)']) {
      const result = runProgram(`bad=${name}(${args})\ndependent=bad\n42`)
      assert.deepEqual(result.errors.map(error => error.row), [1, 2], args)
      assert.equal(result.errors[0].message, `${name}() expects a point and a curve, polygon, or region.`)
      assert.equal(result.lineValues.get(3).value, 42)
    }
    assert.equal(runProgram(`${name}=1`).errors[0].kind, 'syntax')
  }
})

test('membership predicates differ only on polygon interiors, including concave and self-crossing shapes', () => {
  for (const [vertices, samples] of [
    [[[0, 0], [4, 0], [4, 4], [0, 4]], [
      [2, 2, true, false], [0, 0, true, true], [2, 0, true, true], [4, 2, true, true],
      [2, 4, true, true], [0, 2, true, true], [5, 0, false, false], [5, 2, false, false],
    ]],
    [[[0, 0], [4, 0], [4, 4], [2, 1], [0, 4]], [
      [2, 0.5, true, false], [2, 1, true, true], [3, 2.5, true, true], [2, 3, false, false],
    ]],
    [[[-2, -1], [2, 1], [-2, 1], [2, -1]], [
      [0, 0.75, true, false], [0, 0, true, true], [1.5, 0, false, false],
    ]],
  ]) {
    for (const winding of [vertices, [...vertices].reverse()]) {
      for (const scale of [1e-150, 1, 1e150]) {
        for (const [x, y, inside, boundary] of samples) {
          for (const constructor of ['Region', 'Polygon']) {
            for (const name of ['IsOn', 'IsContained']) {
              const expression = `${name}((${x * scale},${y * scale}),${constructor}(${argumentsFor(winding.map(([x, y]) => [x * scale, y * scale]))}))`
              const result = runProgram(expression)
              assert.deepEqual(result.errors, [], expression)
              assert.equal(formatValue(result.lineValues.get(1)),
                String(name === 'IsOn' && constructor === 'Polygon' ? boundary : inside), expression)
              assert.deepEqual(result.graphs, [])
            }
          }
        }
      }
    }
  }
})

test('IsOn preserves polygon versus extracted-region membership through aliases, lists, and transformations', () => {
  const result = runProgram('p=Polygon((0,0),(4,0),(0,4))\nr=p[3]\nalias=p\nitems=[Translate(alias,(1,1)),Translate(r,(1,1))]\nP=(1.5,1.5)\nQ=P\nIsOn(Q,items[0])\nIsOn(Q,items[1])\n!IsOn(Q,alias) && IsContained(Q,alias)\nIsOn((3,3),items[0])')
  assert.deepEqual(result.errors, [])
  for (const [row, expected] of [[7, 'false'], [8, 'true'], [9, 'true'], [10, 'true']]) {
    assert.equal(formatValue(result.lineValues.get(row)), expected)
  }
})

test('expanded membership predicates solve restrictions during dragging and roll back', () => {
  for (const [condition, target, expected] of [
    ['IsOn(P,Polygon((0,0),(4,0),(4,4),(0,4)))', { x: 3, y: 2 }, { x: 4, y: 2 }],
    ['IsOn(P,Region((0,0),(4,0),(4,4),(0,4)))', { x: 3, y: 2 }, { x: 3, y: 2 }],
    ['IsOn(P,Region((0,0),(4,0),(4,4),(0,4)))', { x: 5, y: 2 }, { x: 4, y: 2 }],
    ['LiesOn(P,Polygon((0,0),(4,0),(4,4),(0,4)))', { x: 3, y: 2 }, { x: 4, y: 2 }],
    ['LiesOn(P,Region((0,0),(4,0),(4,4),(0,4)))', { x: 5, y: 2 }, { x: 4, y: 2 }],
    ['IsContained(P,Segment((0,0),(4,0)))', { x: 5, y: 2 }, { x: 4, y: 0 }],
  ]) {
    const document = createDocument(`P=Point()\nRestrict(P,${condition})\nflag=${condition}`)
    assert.deepEqual(document.result.errors, [], condition)
    const before = document.snapshot()
    const drag = document.beginPointMove(1)
    assert.ok(drag?.constrained)
    assert.ok(drag.move(target))
    assert.deepEqual(document.result.errors, [], condition)
    const actual = document.result.variables.get('P').point
    assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) < 1e-6, JSON.stringify({ condition, actual, expected }))
    assert.equal(formatValue(document.result.variables.get('flag')), 'true')
    drag.cancel()
    assert.deepEqual(document.snapshot(), before)
  }
})

test('prepared drags update containment for both point and region inputs with cancellation and snapshots', () => {
  const document = createDocument('A=(4,0)\nP=(1,1)\nr=Region((0,0),A,(0,4))\nflag=IsContained(P,r)\non=IsOn(P,Polygon((0,0),A,(0,4)))')
  const flag = () => formatValue(document.result.variables.get('flag'))
  const on = () => formatValue(document.result.variables.get('on'))
  const before = document.snapshot()
  const dependencies = document.result.dependencyGraph
  assert.equal(flag(), 'true')
  assert.equal(on(), 'false')
  const move = document.beginPointMove(2)
  move.move({ x: 3, y: 3 })
  assert.equal(flag(), 'false')
  assert.equal(on(), 'false')
  move.move({ x: 2, y: 2 })
  assert.equal(flag(), 'true')
  assert.equal(on(), 'true')
  move.cancel()
  assert.deepEqual(document.snapshot(), before)
  assert.equal(on(), 'false')
  const vertex = document.beginPointMove(1)
  vertex.move({ x: 0.5, y: 0 })
  assert.equal(flag(), 'false')
  assert.equal(document.result.dependencyGraph, dependencies)
  const moved = document.snapshot()
  vertex.cancel()
  assert.equal(flag(), 'true')
  document.restore(moved)
  assert.equal(flag(), 'false')
})
