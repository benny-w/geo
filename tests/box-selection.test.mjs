/* Tests rectangle selection against shared curve paths and even-odd region fills. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { hitTestRectangle } = await import(moduleUrl('src/canvas/rendering/hit-test.ts'))
const { toScreen } = await import(moduleUrl('src/canvas/view.ts'))

function pick(source, bounds, view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }) {
  const first = toScreen({ x: bounds[0], y: bounds[3] }, view)
  const last = toScreen({ x: bounds[2], y: bounds[1] }, view)
  const document = createDocument(source)
  assert.deepEqual(document.result.errors, [])
  const graphs = document.result.graphs
  return hitTestRectangle(view, graphs.map(graph => graph.equation), {
    left: first.x, top: first.y, right: last.x, bottom: last.y,
  }).map(index => graphs[index].row)
}

for (const [source, hits, misses] of [
  ['Graph("y=0")', [[-1, -0.1, 1, 0.1], [-1, 0, 1, 1]], [[-1, 1, 1, 2]]],
  ['Ray((0,0),(1,0))', [[0, -1, 1, 1], [3, -1, 4, 1]], [[-2, -1, -1, 1]]],
  ['Segment((-2,0),(2,0))', [[-0.1, -1, 0.1, 1], [-3, -1, 3, 1]], [[3, -1, 4, 1]]],
  ['Circle((0,0),2)', [[-3, -3, 3, 3], [1.9, -0.1, 2.1, 0.1], [2, -0.1, 3, 0.1]], [[-0.5, -0.5, 0.5, 0.5], [3, 3, 4, 4]]],
  ['Graph("5*x^2+6*x*y+5*y^2=16")', [[-4, -4, 4, 4], [0.5, 0.5, 1.5, 1.5]], [[-0.1, -0.1, 0.1, 0.1], [3, 3, 4, 4]]],
  ['Graph("y=x^2")', [[-0.1, -0.1, 0.1, 0.1], [0.9, 0.9, 1.1, 1.1], [-1, -1, 1, 0]], [[-0.1, 1, 0.1, 2], [-1, -2, 1, -1]]],
  ['Graph("(x+y)^2=x-y")', [[-0.1, -0.1, 0.1, 0.1]], [[-2, 1, -1, 2]]],
  ['Graph("x^2-y^2=1")', [[0.9, -0.1, 1.1, 0.1], [-1.1, -0.1, -0.9, 0.1]], [[-0.5, -0.5, 0.5, 0.5]]],
  ['Graph("x*y=1")', [[0.9, 0.9, 1.1, 1.1], [-1.1, -1.1, -0.9, -0.9]], [[-0.5, -0.5, 0.5, 0.5]]],
  ['Graph("x^2=1")', [[0.9, -1, 1.1, 1], [-1.1, -1, -0.9, 1]], [[-0.5, -1, 0.5, 1]]],
  ['Graph("x^2-y^2=0")', [[0.9, 0.9, 1.1, 1.1]], [[-0.1, 1, 0.1, 2]]],
  ['Circle((0,0),0)', [[-0.1, -0.1, 0.1, 0.1]], [[1, 1, 2, 2]]],
  ['Graph("x^2+y^2=-1")', [], [[-1, -1, 1, 1]]],
]) {
  test(`rectangle selection follows the path of ${source}`, () => {
    for (const bounds of hits) assert.deepEqual(pick(source, bounds), [1], `${bounds} should hit`)
    for (const bounds of misses) assert.deepEqual(pick(source, bounds), [], `${bounds} should miss`)
  })
}

test('region selection detects enclosing, enclosed, and partial overlap without selecting empty space in its bounds', () => {
  const triangle = 'Region((0,0),(4,0),(0,4))'
  for (const bounds of [[-1, -1, 5, 5], [0.5, 0.5, 1, 1], [3.8, -0.1, 3.9, 2]]) {
    assert.deepEqual(pick(triangle, bounds), [1])
  }
  assert.deepEqual(pick(triangle, [3, 3, 4, 4]), [])
  const concave = 'Region((0,0),(4,0),(4,1),(1,1),(1,4),(0,4))'
  assert.deepEqual(pick(concave, [2, 2, 3, 3]), [])
  assert.deepEqual(pick(concave, [0.5, 2, 1.5, 3]), [1])
})

test('region selection respects even-odd holes, self intersections, and empty retraced fills', () => {
  const hole = 'Region((-3,-3),(3,-3),(3,3),(-3,3),(-3,-3),(-1,-1),(1,-1),(1,1),(-1,1),(-1,-1),(-3,-3))'
  assert.deepEqual(pick(hole, [-0.5, -0.5, 0.5, 0.5]), [])
  assert.deepEqual(pick(hole, [1.5, -0.5, 2, 0.5]), [1])
  assert.deepEqual(pick('Region((-2,-1),(2,1),(-2,1),(2,-1))', [-0.1, 0.5, 0.1, 0.75]), [1])
  assert.deepEqual(pick('Region((-2,-2),(2,-2),(2,2),(-2,2),(-2,-2),(2,-2),(2,2),(-2,2))', [-3, -3, 3, 3]), [])
})

test('rectangle selection shares view conversion across pan, zoom, and resize and excludes offscreen geometry', () => {
  const source = 'P=(1,1)\ng=Graph("y=1")\nc=Circle((1,1),1)\nr=Region((0,0),(2,0),(0,2))'
  for (const view of [
    { center: { x: 0, y: 0 }, scale: 30, width: 800, height: 600 },
    { center: { x: 1, y: 1 }, scale: 120, width: 1000, height: 500 },
  ]) {
    assert.deepEqual(pick(source, [-0.1, -0.1, 2.1, 2.1], view), [1, 2, 3, 4])
    assert.deepEqual(pick(source, [0.9, 0.9, 1.1, 1.1], view), [1, 2, 4])
  }
  assert.deepEqual(pick('P=(100,100)\nc=Circle((100,100),1)\nr=Region((99,99),(101,99),(100,101))', [90, 90, 110, 110]), [])
})
