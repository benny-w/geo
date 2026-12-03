/* Incircle overloads, tangency, curve representations, and moving triangle inputs. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { pointAt } = await import(moduleUrl('src/geometry/parameterization.ts'))

const tangentSource = `A=(-4.823,0.5006)
B=(-5.702,-0.4748)
C=(2.123,-0.5487)
c,a,b,t=Polygon(A,B,C)
w=Incircle(A,B,C)
D=Intersect(w,a)
E=Intersect(w,b)
F=Intersect(w,c)
contacts=[IntersectList(w,a),IntersectList(w,b),IntersectList(w,c)]
feet=[Foot(Incenter(A,B,C),a),Foot(Incenter(A,B,C),b),Foot(Incenter(A,B,C),c)]`

function near(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) <= tolerance,
    `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}

function checkContacts(result) {
  assert.deepEqual(result.errors, [])
  const lists = result.variables.get('contacts').items
  const feet = result.variables.get('feet').items
  for (let i = 0; i < 3; i++) {
    assert.equal(lists[i].items.length, 1, `side ${i} must have exactly one tangent contact`)
    near(lists[i].items[0].point, feet[i].point)
    near(result.variables.get(['D', 'E', 'F'][i]).point, feet[i].point)
  }
}

test('incircle contacts survive completion-of-squares roundoff in the reported triangle', () => {
  checkContacts(runProgram(tangentSource))
})

test('all three incircle contacts stay single and follow their sides through nearby drags', () => {
  for (let row = 1; row <= 3; row++) {
    const document = createDocument(tangentSource)
    const before = document.snapshot()
    const original = document.result.lineValues.get(row).point
    const movement = document.beginPointMove(row)
    for (const delta of [0.0001, -0.0001, 0.001, -0.001, 0.01, -0.01, 0]) {
      movement.move({ x: original.x + delta, y: original.y - delta })
      checkContacts(document.result)
    }
    movement.cancel()
    assert.deepEqual(document.snapshot(), before)
    checkContacts(document.result)
  }
})

test('incircles are tangent to all three sides for either orientation and varied scales', () => {
  for (const vertices of [
    [[0, 0], [4, 0], [0, 3]],
    [[0, 0], [2, 0], [1, Math.sqrt(3)]],
    [[1, 2], [5, 3], [-1, 2.5]],
  ]) for (const [scale, offset] of [[1, 0], [1e-100, 0], [1e100, 0], [1, 1e6]]) {
    const points = vertices.map(([x, y]) => [x * scale + offset, y * scale - offset])
    for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
      const expression = `Incircle(${order.map(i => `(${points[i]})`).join(',')})`
      const result = runProgram(expression)
      assert.deepEqual(result.errors, [], expression)
      assert.deepEqual(result.graphs.map(graph => graph.row), [1])
      const value = result.lineValues.get(1), frame = value.parameterization
      assert.equal(value.kind, 'curve')
      assert.equal(value.equation.kind, 'conic')
      assert.equal(frame.kind, 'conic')
      assert.equal(frame.eccentricity, 0)
      const center = { x: (frame.focus.x - offset) / scale, y: (frame.focus.y + offset) / scale }
      const radius = frame.l / scale
      assert.ok(radius > 0)
      for (let i = 0; i < 3; i++) {
        const [x, y] = vertices[i], [nx, ny] = vertices[(i + 1) % 3]
        const distance = Math.abs((nx - x) * (center.y - y) - (ny - y) * (center.x - x)) / Math.hypot(nx - x, ny - y)
        assert.ok(Math.abs(distance - radius) < 1e-9, expression)
      }
      for (const angle of [0, 0.7, Math.PI, 5]) {
        const point = pointAt(frame, { value: angle })
        near({ x: (point.x - offset) / scale, y: (point.y + offset) / scale },
          { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) }, 1e-9)
      }
    }
  }
})

test('point and polygon overloads reuse the incenter circle without displaying intermediates', () => {
  const result = runProgram('A=(0,0)\nB=(4,0)\nC=(0,3)\nt=Polygon(A,B,C)\ncopy=t\nitems=[A,B,C,copy]\ni=Incircle(items[3])\nj=Incircle(items[0],items[1],items[2])\nk=Incircle(Polygon(A,B,C))\nI=Incenter(t)\nc=Circle(I,Foot(I,Line(A,B)))\nalias=i\nhits=IntersectList(i,Line(A,B))\nTangent(A,i)')
  assert.deepEqual(result.errors, [])
  for (const name of ['i', 'j', 'k']) assert.deepEqual(result.variables.get(name), result.variables.get('c'))
  assert.equal(result.variables.get('alias'), result.variables.get('i'))
  near(result.variables.get('i').parameterization.focus, { x: 1, y: 1 })
  assert.equal(result.variables.get('i').parameterization.l, 1)
  assert.deepEqual(result.variables.get('hits').items.map(value => value.point), [{ x: 1, y: 0 }])
  assert.equal(result.graphs.filter(graph => graph.row === 9).length, 1)
  assert.equal(result.graphs.filter(graph => graph.row === 14).length, 1)
  assert.deepEqual([...result.editablePoints.keys()], [1, 2, 3])
})

test('invalid incircle arguments and degenerate triangles produce local errors', () => {
  for (const expression of [
    'Incircle()', 'Incircle((0,0),(1,0))', 'Incircle((0,0),(1,0),(0,1),1)',
    'Incircle(1)', 'Incircle((0,0),1,(0,1))', 'Incircle([(0,0),(1,0),(0,1)])',
    'Incircle(Region((0,0),(1,0),(1,1),(0,1)))', 'Incircle(Polygon((0,0),(1,0),(1,1),(0,1)))',
    'Incircle((0,0),(0,0),(0,1))', 'Incircle((0,0),(1,0),(2,0))',
    'Incircle(Polygon((0,0),(1,0),(2,0)))',
  ]) {
    const result = runProgram(`c=${expression}\nd=c\n42`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2], expression)
    assert.equal(result.errors[0].kind, 'value')
    assert.match(result.errors[0].message, /^Incircle\(\)/)
    assert.equal(result.lineValues.get(3).value, 42)
    assert.deepEqual(result.graphs, [])
  }
  assert.equal(runProgram('Incircle=1').errors[0].kind, 'syntax')
})

test('incircles and constrained points update during dragging, recover from collinearity, and roll back', () => {
  const document = createDocument('A=(0,0)\nB=(4,0)\nC=(0,3)\nt=Polygon(A,B,C)\ni=Incircle(t)\nj=Incircle(A,B,C)\ncopy=i\nP=Point(copy)')
  document.beginPointMove(8).move({ x: 5, y: 1 })
  near(document.result.variables.get('P').point, { x: 2, y: 1 })
  const before = document.snapshot(), dependencies = document.result.dependencyGraph
  const movement = document.beginPointMove(3)
  movement.move({ x: 0, y: 4 })
  const radius = 4 - 2 * Math.sqrt(2)
  assert.equal(document.result.dependencyGraph, dependencies)
  assert.deepEqual(document.result.variables.get('i'), document.result.variables.get('j'))
  assert.equal(document.result.variables.get('i'), document.result.variables.get('copy'))
  near(document.result.variables.get('P').point, { x: 2 * radius, y: radius })
  movement.move({ x: 2, y: 0 })
  assert.deepEqual(document.result.errors.map(error => error.row), [5, 6, 7, 8])
  movement.move({ x: 0, y: 3 })
  assert.deepEqual(document.result.errors, [])
  near(document.result.variables.get('P').point, { x: 2, y: 1 })
  movement.cancel()
  assert.deepEqual(document.snapshot(), before)
})
