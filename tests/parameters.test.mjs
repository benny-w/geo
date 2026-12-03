/*
 * Tests persistent curve parameters through construction changes, dragging,
 * degeneracies, cache history, and snapshot restoration. near() compares world
 * positions; position() reads P; move() performs a document point move.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { createHistory } = await import(moduleUrl('src/document/history.ts'))
const { closestPoint } = await import(moduleUrl('src/geometry/projection.ts'))

function near(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) <= tolerance,
    `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}

function position(document) {
  assert.deepEqual(document.result.errors, [])
  return document.result.variables.get('P').point
}

function move(document, row, x, y) {
  assert.ok(document.beginPointMove(row).move({ x, y }))
}

test('circle points retain their absolute argument while the center moves', () => {
  const document = createDocument('O=(0,0)\nP=Point(Circle(O,1))\nQ=P\nP.x')
  move(document, 3, 3, 4)
  const original = position(document)
  near(original, { x: 0.6, y: 0.8 })
  const parameter = document.snapshot().named.get('P').parameters
  const dependencies = document.result.dependencyGraph
  for (const [x, y] of [[2, 3], [-1, 2], [6, -5], [0, 0]]) {
    move(document, 1, x, y)
    near(position(document), { x: x + 0.6, y: y + 0.8 })
    near(document.result.variables.get('Q').point, position(document))
    assert.equal(document.snapshot().named.get('P').parameters, parameter)
    assert.equal(document.result.dependencyGraph, dependencies)
  }
  assert.deepEqual(position(document), original)
  assert.equal(document.source, 'O=(0,0)\nP=Point(Circle(O,1))\nQ=P\nP.x')
})

test('circle radius changes preserve arguments through collapse, initial zero radius, and point dragging', () => {
  const document = createDocument('A=(0,0)\nP=Point(Circle((0,0),A))')
  near(position(document), { x: 0, y: 0 })
  move(document, 1, 2, 0)
  near(position(document), { x: 2, y: 0 })
  move(document, 2, 0, -9)
  near(position(document), { x: 0, y: -2 })
  const parameter = document.snapshot().named.get('P').parameters
  for (const [x, y, radius] of [[0, 3, 3], [-3, 4, 5], [0, 0, 0], [1, 0, 1], [2, 0, 2]]) {
    move(document, 1, x, y)
    near(position(document), { x: 0, y: -radius })
    assert.equal(document.snapshot().named.get('P').parameters, parameter)
  }
  move(document, 1, 0, 0)
  move(document, 2, 9, 8) // A collapsed circle cannot determine a new argument.
  move(document, 1, 4, 0)
  near(position(document), { x: 0, y: -4 })
  move(document, 2, -7, 0)
  move(document, 1, 0, 2)
  near(position(document), { x: -2, y: 0 })
})

test('constructed lines and segments preserve affine ratios through translation, rotation, reversal, and invalidity', () => {
  for (const constructor of ['Line', 'Segment', 'Ray']) {
    for (const t of constructor === 'Line' ? [-2, 0.25, 1.5] : constructor === 'Ray' ? [0, 0.25, 1.5] : [0, 0.25, 1]) {
      const source = `A=(0,0)\nB=(1,0)\nw=${constructor}(A,B)\ng=w\nP=Point(g)`
      const document = createDocument(source)
      move(document, 5, t, 9)
      const original = position(document)
      const parameter = document.snapshot().named.get('P').parameters
      let a = { x: 0, y: 0 }, b = { x: 1, y: 0 }
      for (const [row, x, y] of [[1, 3, 2], [2, 3, 6], [2, -4, -2], [1, 0, 0], [2, 1, 0]]) {
        move(document, row, x, y)
        if (row === 1) a = { x, y }
        else b = { x, y }
        near(position(document), { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) })
        assert.equal(document.snapshot().named.get('P').parameters, parameter)
      }
      assert.deepEqual(position(document), original)
      move(document, 2, 0, 0)
      assert.deepEqual(document.result.errors.map(error => error.row), [3, 4, 5])
      move(document, 2, 0, 4)
      near(position(document), { x: 0, y: 4 * t })
      assert.equal(document.snapshot().named.get('P').parameters, parameter)
      if (constructor === 'Segment') {
        move(document, 5, 9, 20)
        near(position(document), { x: 0, y: 4 })
        move(document, 2, 2, 6)
        near(position(document), { x: 2, y: 6 })
      }
    }
  }
})

test('implicit conics return to exactly the same position after closed loops and family changes', () => {
  for (const expression of [
    '(x-A.x)^2/9+(y-A.y)^2/4=1',
    '(x+y-A.x)^2/18+(x-y-A.y)^2/8=1',
    'y-A.y=(x-A.x)^2',
    '(x+y-A.x)^2=x-y-A.y',
    '(x-A.x)^2/4-(y-A.y)^2=1',
    '(x+y-A.x)^2/8-(x-y-A.y)^2/2=1',
    '(x-A.x)*(y-A.y)=0',
    '(x-A.x)^2=4',
    '(x-y-A.x)^2=0',
  ]) {
    const source = `A=(0,0)\nw=Graph("${expression}")\nP=Point(w)`
    const document = createDocument(source)
    move(document, 3, 2, -3)
    const original = position(document)
    for (const [x, y] of [[2, 5], [-1, 3], [7, -2], [0, 0]]) move(document, 1, x, y)
    assert.deepEqual(position(document), original, expression)
    document.updateSource('A=(0,0)\nw=Graph("x=7")\nP=Point(w)')
    position(document)
    document.updateSource('A=(0,0)\nw=Graph("x^2+y^2=-1")\nP=Point(w)')
    assert.deepEqual(document.result.errors.map(error => error.row), [3])
    document.updateSource(source)
    assert.deepEqual(position(document), original, expression)
  }
})

test('ellipse parameters survive changes of axes, coefficient signs, empty curves, and singleton collapse', () => {
  const source = 'A=(3,2)\nw=Graph("x^2/A.x^2+y^2/A.y^2=1")\nP=Point(w)'
  const document = createDocument(source)
  move(document, 3, 2, 3)
  const original = position(document)
  for (const [x, y] of [[1, 5], [2, 2], [7, 1], [-3, -2], [3, 2]]) move(document, 1, x, y)
  assert.deepEqual(position(document), original)
  document.updateSource('A=(3,2)\nw=Graph("-x^2/9-y^2/4=-1")\nP=Point(w)')
  near(position(document), original)
  document.updateSource('A=(3,2)\nw=Graph("x^2/9+y^2/4=0")\nP=Point(w)')
  near(position(document), { x: 0, y: 0 })
  document.updateSource(source)
  assert.deepEqual(position(document), original)
})

test('parameterized dragging still chooses the closest point on every curve family', () => {
  for (const expression of [
    'Line((1,2),(4,6))', 'Ray((1,2),(4,6))', 'Ray((2,3),(2,-3))', 'Segment((1,2),(4,6))', 'Segment((2,3),(2,-3))',
    'Circle((2,3),5)', 'Circle((2,3),0)',
    'Graph("x^2/9+y^2/4=1")', 'Graph("(x+y-2)^2/18+(x-y+4)^2/8=1")',
    'Graph("y=x^2")', 'Graph("(x+y)^2=x-y")',
    'Graph("x^2/4-y^2=1")', 'Graph("y^2/4-x^2=1")',
    'Graph("(x+y-2)^2/8-(x-y+4)^2/2=1")',
    'Graph("xy=0")', 'Graph("x^2=4")', 'Graph("(x-y)^2=0")',
  ]) {
    const document = createDocument(`w=${expression}\nP=Point(w)`)
    for (const target of [{ x: 3, y: 4 }, { x: -2, y: 1 }, { x: -3, y: -5 }]) {
      move(document, 2, target.x, target.y)
      near(position(document), closestPoint(document.result.variables.get('w').equation, target), 1e-8)
    }
  }
})

test('a new placement replaces parameters retained from previous curve families', () => {
  const source = 'w=Circle((0,0),1)\nP=Point(w)'
  const document = createDocument(source)
  move(document, 2, -1, 0)
  document.updateSource('w=Graph("y=0")\nP=Point(w)')
  move(document, 2, 5, 0)
  document.updateSource(source)
  near(position(document), { x: 1, y: 0 })
})

test('parameters follow named and surviving line history, snapshots, cancelled moves, and undo branches', () => {
  const source = 'O=(0,0)\nP=Point(Circle(O,1))'
  const document = createDocument(source)
  move(document, 2, 3, 4)
  const original = position(document)
  const saved = document.snapshot()
  const history = createHistory(saved)
  const movement = document.beginPointMove(2)
  movement.move({ x: -4, y: 3 })
  movement.cancel()
  assert.deepEqual(document.snapshot(), saved)
  move(document, 1, 2, 3)
  history.record(document.snapshot())
  move(document, 2, 9, 8)
  history.record(document.snapshot())
  document.restore(history.step(-1))
  near(position(document), { x: 2.6, y: 3.8 })
  document.restore(history.step(-1))
  assert.deepEqual(position(document), original)
  document.restore(history.step(1))
  document.restore(history.step(1))
  const latest = position(document)
  move(document, 1, 0, 0)
  near(position(document), { x: latest.x - 2, y: latest.y - 3 })
  document.restore(saved)
  document.updateSource('O=(0,0)\nQ=Point(Circle(O,1))', { start: source.indexOf('P='), end: source.indexOf('P=') + 1 })
  move(document, 1, 2, 3)
  near(document.result.variables.get('Q').point, { x: 2.6, y: 3.8 })
  document.updateSource('')
  document.updateSource('O=(4,5)\nP=Point(Circle(O,2))')
  near(position(document), { x: 5.2, y: 6.6 })
  document.updateSource('O=(4,5)\nQ=Point(Circle(O,2))')
  near(document.result.variables.get('Q').point, { x: 5.2, y: 6.6 })
  const start = document.source.indexOf('Q=')
  document.updateSource('O=(4,5)\nR=Point(Circle(O,2))', { start, end: document.source.length })
  assert.ok(Math.hypot(document.result.variables.get('R').point.x - 5.2, document.result.variables.get('R').point.y - 6.6) > 1)
})
