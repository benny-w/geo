/* Tests Region values, dependency recovery, point updates, and even-odd interior labels. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { regionAnchor, regionArea } = await import(moduleUrl('src/geometry/regions.ts'))
const { formatValue } = await import(moduleUrl('src/utils/format-value.ts'))

const region = points => ({ kind: 'region', points: points.map(([x, y]) => ({ x, y })) })

test('shoelace areas handle concavity, either winding, degeneracy, and translated coordinates', () => {
  for (const [vertices, area] of [
    [[[0, 0], [4, 0], [0, 3]], 6],
    [[[0, 0], [4, 0], [4, 2], [0, 2]], 8],
    // A U-shaped polygon has area 6*6 - 4*5.
    [[[0, 0], [6, 0], [6, 6], [5, 6], [5, 1], [1, 1], [1, 6], [0, 6]], 16],
    [[[0, 0], [1, 1], [2, 2]], 0],
    [[[0, 0], [0, 0], [0, 0]], 0],
    [[], 0],
  ]) {
    for (const points of [vertices, [...vertices].reverse()]) {
      assert.equal(regionArea(region(points)), area)
      assert.equal(regionArea(region(points.map(([x, y]) => [x + 1e12, y - 1e12]))), area)
    }
  }
})

test('self-intersecting areas use absolute signed shoelace contributions rather than even-odd fill area', () => {
  // The two equal lobes cancel even though both are shaded.
  assert.equal(regionArea(region([[-2, -1], [2, 1], [-2, 1], [2, -1]])), 0)
  const unequal = [[0, 0], [4, 4], [0, 4], [2, 0]]
  assert.equal(regionArea(region(unequal)), 4)
  assert.equal(regionArea(region([...unequal].reverse())), 4)
})

// Independent ray crossing oracle, also used to distinguish even-odd from nonzero filling.
function inside(points, { x, y }) {
  let hits = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length]
    if (Math.min(a.y, b.y) <= y && y < Math.max(a.y, b.y)) {
      if (a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y) > x) hits++
    }
  }
  return hits % 2 === 1
}

test('Region accepts arbitrary point expressions and draws only top-level results, aliases, and list extractions', () => {
  const result = runProgram(`A=(0,0)
B=(3,0)
C=(3,2)
D=(0,2)
r=Region(A,B,C,D)
s=r
items=[r,Region((0,0),(1,0),(0,1))]
t=items[1]
Region(A,Midpoint(B,C),C,D,(A.x-1,1))`)
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.graphs.map(({ row, equation }) => [row, equation.kind]), [
    [1, 'point'], [2, 'point'], [3, 'point'], [4, 'point'], [5, 'region'], [6, 'region'], [8, 'region'], [9, 'region'],
  ])
  assert.equal(result.variables.get('s'), result.variables.get('r'))
  assert.equal(result.graphs.at(-1).equation.points.length, 5)
  assert.deepEqual(result.graphs[4].equation, region([[0, 0], [3, 0], [3, 2], [0, 2]]))
  assert.equal(formatValue(result.variables.get('r')), 'Region((0,0),(3,0),(3,2),(0,2))')
})

test('invalid regions report row-local errors and reject use as curves or numbers', () => {
  for (const call of ['Region()', 'Region((0,0))', 'Region((0,0),(1,0))',
    'Region((0,0),2,(0,1))', 'Region([(0,0),(1,0),(0,1)])', 'Region((0,0),Line((0,0),(1,0)),(0,1))']) {
    const result = runProgram(`r=${call}\ns=r\nRegion((0,0),(1,0),(0,1))`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2], call)
    assert.equal(result.errors[0].message, 'Region() expects at least three point arguments.')
    assert.deepEqual(result.graphs.map(graph => graph.row), [3])
  }
  const result = runProgram(`r=Region((0,0),(1,0),(0,1))
Point(r)
IntersectList(r,r)
r+1
r.x
Region=1`)
  assert.deepEqual(result.errors.map(error => error.row), [2, 3, 4, 5, 6])
})

test('point dragging refreshes region aliases and lists without changing source, and supports rollback and snapshots', () => {
  const source = 'A=Point()\nB=(3,0)\nC=(0,2)\nr=Region(A,B,C)\ns=r\na=[r]\nt=a[0]'
  const document = createDocument(source)
  const original = document.snapshot()
  const move = document.beginPointMove(1)
  move.move({ x: -1.23456789, y: 0.3456789 })
  const moved = document.snapshot()
  assert.equal(document.source, source)
  for (const name of ['r', 's', 't']) {
    assert.deepEqual(document.result.variables.get(name).points[0], { x: -1.23456789, y: 0.3456789 })
  }
  move.cancel()
  assert.deepEqual(document.result.variables.get('r').points[0], { x: 0, y: 0 })
  document.restore(moved)
  assert.equal(document.result.variables.get('r').points[0].x, -1.23456789)
  document.restore(original)
  assert.equal(document.result.variables.get('r').points[0].x, 0)
  document.updateSource(source.replace('B=(3,0)', 'B=missing'))
  assert.deepEqual(document.result.graphs.map(graph => graph.row), [1, 3])
  document.updateSource(source)
  assert.equal(document.result.variables.get('r').kind, 'region')
})

test('labels use the centroid when inside and a filled lobe for concave or self-intersecting polygons', () => {
  const rectangle = region([[0, 0], [4, 0], [4, 2], [0, 2]])
  assert.deepEqual(regionAnchor(rectangle), { x: 2, y: 1 })
  const triangle = region([[0, 0], [3, 0], [0, 3]])
  assert.deepEqual(regionAnchor(triangle), { x: 1, y: 1 })
  const shapes = [
    // A U whose centroid lies outside its interior.
    region([[0, 0], [6, 0], [6, 6], [5, 6], [5, 1], [1, 1], [1, 6], [0, 6]]),
    region([[-2, -1], [2, 1], [-2, 1], [2, -1]]),
    // A pentagram's center has winding number two, so it must remain unfilled.
    region(Array.from({ length: 5 }, (_, i) => [Math.sin(i * 4 * Math.PI / 5), Math.cos(i * 4 * Math.PI / 5)])),
    // The user's example, with screen y reversed to world y.
    region([[380, -354], [436, -76], [570, -658], [85, -214], [890, -266]]),
  ]
  assert.equal(inside(shapes[2].points, { x: 0, y: 0 }), false)
  for (const shape of shapes) {
    for (const points of [shape.points, [...shape.points].reverse()]) {
      const anchor = regionAnchor({ kind: 'region', points })
      assert.ok(anchor)
      assert.ok(inside(points, anchor), JSON.stringify(points))
      const translated = points.map(p => ({ x: p.x * 7 + 20, y: p.y * 7 - 30 }))
      const moved = regionAnchor({ kind: 'region', points: translated })
      assert.ok(inside(translated, moved))
      assert.ok(Math.hypot(moved.x - (anchor.x * 7 + 20), moved.y - (anchor.y * 7 - 30)) < 1e-8)
    }
  }
})

test('repeated vertices and collinear or fully retraced polygons remain valid empty regions without labels', () => {
  for (const points of [ [[0, 0], [0, 0], [0, 0]], [[0, 0], [1, 1], [2, 2]],
    [[0, 0], [2, 0], [2, 2], [0, 2], [0, 0], [2, 0], [2, 2], [0, 2]] ]) {
    assert.equal(regionAnchor(region(points)), undefined)
    assert.deepEqual(runProgram(`Region(${points.map(([x, y]) => `(${x},${y})`).join(',')})`).errors, [])
  }
  const closed = region([[0, 0], [4, 0], [4, 2], [0, 2], [0, 0]])
  assert.deepEqual(regionAnchor(closed), { x: 2, y: 1 })
})
