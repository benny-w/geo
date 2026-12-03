/* Tests real intersections, multiplicities, degenerate conics, and language integration. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { runProgram, parseProgram, evaluateProgram } = await import(moduleUrl('src/language/program.ts'))
const { intersectionPoints } = await import(moduleUrl('src/geometry/intersections.ts'))
const { circleWithRadius } = await import(moduleUrl('src/geometry/circles.ts'))

function intersections(a, b) {
  const result = runProgram(`a=Graph("${a}")\nb=Graph("${b}")\nIntersectList(a,b)`)
  assert.deepEqual(result.errors, [], `${a}; ${b}`)
  return result.lineValues.get(3).items.map(item => item.point)
}

function close(actual, expected) {
  assert.equal(actual.length, expected.length, JSON.stringify(actual))
  for (const point of expected) assert.ok(actual.some(p => Math.hypot(p.x - point[0], p.y - point[1]) < 1e-6), JSON.stringify({ actual, expected }))
}

function orderedClose(actual, expected) {
  assert.equal(actual.length, expected.length)
  actual.forEach((point, i) => assert.ok(
    Math.hypot(point.x - expected[i][0], point.y - expected[i][1]) < 1e-6,
    JSON.stringify({ actual, expected })))
}

test('lines, conics, tangencies, and up to four real intersections', () => {
  for (const [a, b, expected] of [
    ['x=2', 'y=3', [[2, 3]]],
    ['x=2', 'x=3', []],
    ['y=0', 'x^2+y^2=1', [[-1, 0], [1, 0]]],
    ['x=1', 'x^2+y^2=1', [[1, 0]]],
    ['x=2', 'x^2+y^2=1', []],
    ['x^2+y^2=1', '(x-2)^2+y^2=1', [[1, 0]]],
    ['x^2+y^2=1', '(x-1)^2+y^2=1', [[.5, -Math.sqrt(.75)], [.5, Math.sqrt(.75)]]],
    ['x^2+y^2=1', '(x-3)^2+y^2=1', []],
    ['x^2+y^2=5', 'xy=2', [[-2,-1],[-1,-2],[1,2],[2,1]]],
    ['y=x^2', 'x=y^2', [[0,0],[1,1]]],
    ['y=x^2', 'y=2x^2', [[0,0]]],
    ['xy=1', 'x=1', [[1,1]]],
    ['xy=1', 'y=1', [[1,1]]],
    ['x^2+y^2=2', 'x^2-y^2=0', [[-1,-1],[-1,1],[1,-1],[1,1]]],
    ['x^2=1', 'y^2=4', [[-1,-2],[-1,2],[1,-2],[1,2]]],
    ['xy=0', 'x+y=1', [[0,1],[1,0]]],
    ['(x+y-2)^2=0', 'x=0', [[0,2]]],
    ['x^2+y^2=0', 'x=0', [[0,0]]],
    ['x^2+y^2=0', 'x^2+y^2=0', [[0,0]]],
    ['x^2+y^2=-1', 'x^2+y^2=-1', []],
    ['x^2=-1', 'y=0', []],
    ['(x-3)^2+(y+2)^2=0', 'y=-2', [[3,-2]]],
    ['(x+y-1)^2+3(x-y+1)^2=0', 'x=0', [[0,1]]],
  ]) {
    close(intersections(a,b), expected)
    close(intersections(b,a), expected)
    assert.deepEqual(intersections(a,b), intersections(a,b))
  }
})

test('shared real components produce infinite-intersection errors, including line factors', () => {
  for (const [a, b] of [
    ['x=1', '2x=2'], ['x^2+y^2=1', '2x^2+2y^2=2'],
    ['xy=0', 'x=0'], ['xy=0', 'x*(x+y-1)=0'],
    ['(x+y-2)^2=0', 'x+y=2'], ['x^2=1', 'x=1'],
    ['y=x^2', '2y=2x^2'],
  ]) {
    const result = runProgram(`a=IntersectList(Graph("${a}"),Graph("${b}"))\nb=a\n7`)
    assert.deepEqual(result.errors.map(error => error.row), [1,2], `${a}; ${b}`)
    assert.equal(result.errors[0].message, 'Curves intersect at infinitely many points.')
    assert.equal(result.lineValues.get(3).value, 7)
  }
})

test('IntersectList validates arguments and returns fixed extractable points', () => {
  for (const expression of ['IntersectList()', 'IntersectList(1,2)', 'IntersectList(Point(),Graph("x=0"))', 'IntersectList([],[])', 'IntersectList(Graph("x=0"))']) {
    const result = runProgram(`${expression}\n7`)
    assert.equal(result.errors[0].message, 'IntersectList() expects two curve arguments.')
    assert.equal(result.lineValues.get(2).value, 7)
  }
  const result = runProgram('a=Graph("x=1")\nb=Graph("y=2")\nl=IntersectList(a,b)\nP=l[0]\nQ=P\nIntersectList=2')
  assert.deepEqual(result.graphs.map(graph => graph.row), [1,2,4,5])
  assert.deepEqual([...result.editablePoints], [])
  assert.deepEqual(result.dependencyGraph.references.get(3), new Set(['a','b']))
  assert.equal(result.errors[0].kind, 'syntax')
})

test('Intersect returns the first or one-based indexed intersection for every curve type', () => {
  for (const [a, b] of [
    ['Graph("x=2")', 'Graph("y=3")'],
    ['Circle((0,0),1)', 'Graph("y=0")'],
    ['Circle((0,0),1)', 'Graph("x=1")'],
    ['Segment((0,0),(2,0))', 'Circle((0,0),1)'],
    ['Graph("x^2+y^2=5")', 'Graph("xy=2")'],
    ['Graph("x^2=1")', 'Graph("y^2=4")'],
  ]) {
    const source = `a=${a}\nb=${b}\nl=IntersectList(a,b)`
    const items = runProgram(source).variables.get('l').items
    for (let i = 1; i <= items.length; i++) {
      const result = runProgram(`${source}\nchecks=[Intersect(a,b),Intersect(b,a,${i})]\nP=Intersect(a,b,${i})\nQ=P\nP`)
      assert.deepEqual(result.errors, [], source)
      assert.deepEqual(result.variables.get('P'), items[i - 1])
      assert.deepEqual(result.variables.get('Q'), items[i - 1])
      assert.deepEqual(result.variables.get('checks').items, [items[0], items[i - 1]])
      assert.deepEqual(result.lineValues.get(7), items[i - 1])
      assert.deepEqual(result.graphs.map(graph => graph.row), [1,2,5,6,7])
      assert.deepEqual([...result.editablePoints], [])
    }
  }
})

test('Intersect validates arity, curve arguments, integer indices, bounds, and its reserved name', () => {
  const a = 'Graph("x^2=1")'
  const b = 'Graph("y=0")'
  const argumentError = 'Intersect() expects two curves, an optional integer index, and an optional fourth condition.'
  const boundsError = 'List index is out of range.'
  for (const [expression, message] of [
    ...['', a, `${a},${b},1,2,3`, '1,2', `Point(),${b}`, `${a},[]`,
      `${a},${b},1.5`, `${a},${b},Point()`, `${a},${b},[]`]
      .map(args => [`Intersect(${args})`, argumentError]),
    [`Intersect(${a},${b},1,2)`, 'Intersect() requires a comparison or geometric condition as its fourth argument.'],
    ...[0, -1, 3, 1e20].map(index => [`Intersect(${a},${b},${index})`, boundsError]),
    ['Intersect(Graph("x=1"),Graph("x=2"))', boundsError],
    ['Intersect(Graph("x=1"),Graph("x=2"),1)', boundsError],
    ['Intersect(Graph("x=1"),Graph("x=1"))', 'Curves intersect at infinitely many points.'],
  ]) {
    const result = runProgram(`P=${expression}\nQ=P\n7`)
    assert.deepEqual(result.errors.map(error => error.row), [1,2], expression)
    assert.equal(result.errors[0].kind, 'value')
    assert.equal(result.errors[0].message, message, expression)
    assert.equal(result.lineValues.get(3).value, 7)
  }
  assert.deepEqual(runProgram('Intersect=2').errors, [
    { row: 1, kind: 'syntax', message: "'Intersect' is reserved." },
  ])
})

test('prepared Intersect calls reevaluate curves and index expressions and recover with fixed aliases', () => {
  const lines = parseProgram('P=Point()\na=Graph("y=P.x")\nb=Graph("y=x^2")\nQ=Intersect(a,b,P.y+1)\nR=Q\n7')
  for (const [x, y, expected] of [
    [1,0,{x:1,y:1}], [1,1,{x:-1,y:1}], [0,1,undefined],
    [-1,0,undefined], [4,1,{x:-2,y:4}], [4,.5,undefined], [0,0,{x:0,y:0}],
  ]) {
    const result = evaluateProgram(lines, new Map([[1,{x,y}]]))
    assert.deepEqual(result.errors.map(error => error.row), expected ? [] : [4,5])
    if (expected) {
      close([result.variables.get('Q').point], [[expected.x, expected.y]])
      assert.deepEqual(result.variables.get('R'), result.variables.get('Q'))
    }
    assert.deepEqual([...result.editablePoints], [[1,1]])
    assert.deepEqual(result.dependencyGraph.references.get(4), new Set(['a','b','P']))
    assert.equal(result.lineValues.get(6).value, 7)
  }
  const coincident = parseProgram('P=Point()\nQ=Intersect(Graph("y=P.x*x"),Graph("y=0"))\nR=Q')
  assert.equal(evaluateProgram(coincident).errors[0].message, 'Curves intersect at infinitely many points.')
  assert.deepEqual(evaluateProgram(coincident, new Map([[1,{x:1,y:0}]])).errors, [])
})

test('prepared intersections track points, recover from infinitely many intersections, and keep fixed aliases', () => {
  const lines = parseProgram('P=Point()\na=Graph("y=P.x")\nb=Graph("y=x^2")\nl=IntersectList(a,b)\nQ=l[0]\nR=Q')
  for (const x of [1,0,-1,4]) {
    const result = evaluateProgram(lines, new Map([[1,{x,y:0}]]))
    assert.equal(result.variables.get('l').items.length, x > 0 ? 2 : x === 0 ? 1 : 0)
    assert.deepEqual([...result.editablePoints], [[1,1]])
    assert.deepEqual(result.errors.map(error => error.row), x < 0 ? [5,6] : [])
  }
  const coincident = parseProgram('P=Point()\nl=IntersectList(Graph("y=P.x*x"),Graph("y=0"))\nl[0]')
  assert.equal(evaluateProgram(coincident).errors[0].message, 'Curves intersect at infinitely many points.')
  assert.deepEqual(evaluateProgram(coincident,new Map([[1,{x:1,y:0}]])).errors, [])
})

test('rotated and translated conics keep a deterministic order on repeated evaluation and argument swaps', () => {
  const a = '(x+y-3)^2+(x-y+1)^2=5'
  const b = '(x+y-3)*(x-y+1)=2'
  const points = intersections(a,b)
  close(points, [[2.5,1.5],[2.5,2.5],[-.5,2.5],[-.5,1.5]])
  assert.deepEqual(points, intersections(b,a))
  assert.deepEqual(points, intersections(a,b))
  close(intersections('y=x^2', 'x^2+(y-.5)^2=.25'), [[0,0]])
  close(intersections('x^2+y^2=1', 'x^2+2y^2=1'), [[-1,0],[1,0]])
  close(intersections('x^2-y^2=1', 'y=x'), [])
})

test('conic intersections follow ascending elimination roots and recovered y roots in the rotated frame', () => {
  const left = (10 - Math.sqrt(295)) / 40
  const right = (10 + Math.sqrt(295)) / 40
  const small = (Math.sqrt(5) - 1) / 2
  const large = (Math.sqrt(5) + 1) / 2
  for (const [a, b, angle, expected] of [
    // The chosen 67.5-degree rotation reverses world x order for these two points.
    ['4x^2+y^2=4', '4(x-.5)^2+(y-.5)^2=4', 3 * Math.PI / 8,
      [[right,1.25-4*right], [left,1.25-4*left]]],
    // Each elimination root has two points, ordered by their recovered rotated y.
    ['x^2+y^2=5', 'xy=2', Math.PI / 4, [[-1,-2],[-2,-1],[2,1],[1,2]]],
    // Four distinct elimination roots, including intersections with a parabola.
    ['y=x^2', 'x^2+(y-2)^2=3', 3 * Math.PI / 8,
      [[-small,small*small],[small,small*small],[-large,large*large],[large,large*large]]],
  ]) {
    const points = intersections(a,b)
    orderedClose(points, expected)
    assert.deepEqual(points, intersections(b,a))
    assert.deepEqual(points, intersections(a,b))
    const rotated = points.map(({ x, y }) => ({
      x: Math.cos(angle) * x + Math.sin(angle) * y,
      y: -Math.sin(angle) * x + Math.cos(angle) * y,
    }))
    for (let i = 1; i < rotated.length; i++) {
      const delta = rotated[i].x - rotated[i-1].x
      assert.ok(delta >= -1e-12)
      if (Math.abs(delta) < 1e-12) assert.ok(rotated[i].y >= rotated[i-1].y)
    }
  }
})

test('line and segment intersections follow ascending parameter roots, retaining direction and bounds', () => {
  const diagonal = Math.SQRT1_2
  for (const [line, expected] of [
    ['Graph("y=0")', [[1,0],[-1,0]]],
    ['Graph("x=0")', [[0,-1],[0,1]]],
    ['Graph("x+y=0")', [[diagonal,-diagonal],[-diagonal,diagonal]]],
    ['Graph("-x-y=0")', [[-diagonal,diagonal],[diagonal,-diagonal]]],
    ['Segment((-2,0),(2,0))', [[-1,0],[1,0]]],
    ['Segment((2,0),(-2,0))', [[1,0],[-1,0]]],
    ['Segment((0,0),(2,0))', [[1,0]]],
    ['Graph("y=1")', [[0,1]]],
  ]) {
    const result = runProgram(`a=${line}\nb=Circle((0,0),1)\nIntersectList(a,b)\nIntersectList(b,a)\nIntersect(a,b)`)
    assert.deepEqual(result.errors, [], line)
    const items = result.lineValues.get(3).items
    orderedClose(items.map(item => item.point), expected)
    assert.deepEqual(result.lineValues.get(4).items, items)
    assert.deepEqual(result.lineValues.get(5), items[0])
  }
})

test('degenerate conics retain component root order on swaps and deduplicate repeated crossings', () => {
  for (const [a, b, expected] of [
    ['x^2=1', 'y^2=4', [[-1,-2],[1,-2],[-1,2],[1,2]]],
    ['xy=0', 'x^2+y^2=1', [[1,0],[-1,0],[0,1],[0,-1]]],
    ['xy=0', '(x-1)*(y-1)=0', [[0,1],[1,0]]],
    ['xy=0', 'x+y=0', [[0,0]]],
  ]) {
    const points = intersections(a,b)
    orderedClose(points, expected)
    assert.deepEqual(points, intersections(b,a))
    assert.deepEqual(points, intersections(a,b))
  }
})

test('small curves retain distinct roots and nearby parallel curves stay disjoint', () => {
  const result = runProgram('IntersectList(Circle((0,0),1e-10),Graph("y=0"))\nIntersectList(Circle((0,0),1e-10),Circle((1e-10,0),1e-10))\nIntersectList(Graph("y=0"),Graph("y=1e-10"))\nIntersectList(Circle((0,0),1e-10),Circle((0,0),2e-10))')
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.lineValues.get(1).items.map(item => item.point.x), [1e-10,-1e-10])
  const points = result.lineValues.get(2).items.map(item => item.point)
  assert.equal(points.length, 2)
  for (const p of points) {
    assert.ok(Math.abs(p.x - 5e-11) < 1e-24)
    assert.ok(Math.abs(Math.abs(p.y) - Math.sqrt(.75)*1e-10) < 1e-24)
  }
  assert.deepEqual(result.lineValues.get(3).items, [])
  assert.deepEqual(result.lineValues.get(4).items, [])
})

test('circle tangencies tolerate upstream roundoff while nearby secants and disjoint lines stay distinct', () => {
  for (const scale of [1e-10, 1, 1e10]) {
    const center = { x: -4.6 * scale, y: 0.1 * scale }, radius = 0.476 * scale
    const circle = circleWithRadius(center, radius).equation
    for (const angle of [0, 0.2, 0.7, 1.8, 3]) for (const factor of [1, -1, 1e-100, 1e100]) {
      const conic = { kind: 'conic', conic: Object.fromEntries(
        Object.entries(circle.conic).map(([name, value]) => [name, value * factor])) }
      const a = Math.cos(angle), b = Math.sin(angle)
      for (const [offset, count] of [[0, 1], [-1e-8, 2], [1e-8, 0]]) {
        const line = { kind: 'line', line: { a, b, c: a * center.x + b * center.y + radius * (1 + offset) } }
        const points = intersectionPoints(conic, line)
        assert.equal(points.length, count, JSON.stringify({ scale, angle, factor, offset, points }))
        assert.deepEqual(intersectionPoints(line, conic), points)
        if (count === 1) {
          assert.ok(Math.hypot((points[0].x - center.x) / radius - a,
            (points[0].y - center.y) / radius - b) < 1e-10)
        }
      }
    }
  }
})

test('translating intersections away from the origin does not merge distinct points', () => {
  for (const offset of [-1e9, 0, 1e9]) {
    for (const [a, b, expected] of [
      [`x=${offset}`, 'y^2=1', [[offset, -1], [offset, 1]]],
      [`y=${offset}`, 'x^2=1', [[-1, offset], [1, offset]]],
    ]) {
      close(intersections(a, b), expected)
      close(intersections(b, a), expected)
    }
  }
  // Both components contain this crossing; it must still appear only once.
  close(intersections('xy=0', 'x+y=0'), [[0, 0]])
})

test('almost tangent circles have one stable contact while genuine secants and gaps stay distinct', () => {
  for (const scale of [1e-10, 1, 1e10]) {
    const center = { x: -4.6 * scale, y: 0.1 * scale }, radius = 0.476 * scale, otherRadius = 0.21 * scale
    const first = circleWithRadius(center, radius).equation
    for (const internal of [false, true]) for (const angle of [0, 0.2, 0.7, 1.8, 3]) {
      const u = { x: Math.cos(angle), y: Math.sin(angle) }
      for (const offset of [-1e-6, -1e-8, -2e-13, 0, 2e-13, 1e-8, 1e-6]) {
        const distance = (internal ? radius - otherRadius : radius + otherRadius) * (1 + offset)
        const second = circleWithRadius({ x: center.x + u.x * distance, y: center.y + u.y * distance }, otherRadius).equation
        for (const factor of [1, -1, 1e-100, 1e100]) {
          const scaled = { kind: 'conic', conic: Object.fromEntries(Object.entries(first.conic).map(([key, value]) => [key, value * factor])) }
          const points = intersectionPoints(scaled, second)
          const count = Math.abs(offset) <= 1e-8 ? 1 : (internal ? offset > 0 : offset < 0) ? 2 : 0
          assert.equal(points.length, count, JSON.stringify({ scale, internal, angle, offset, factor, points }))
          assert.deepEqual(intersectionPoints(second, scaled), points)
          if (count === 1) {
            // Check the contact against the construction, not the implicit coefficients.
            assert.ok(Math.hypot((points[0].x - center.x) / radius - u.x,
              (points[0].y - center.y) / radius - u.y) < 2e-8)
          }
        }
      }
    }
  }
})

test('nearly concentric equal circles keep both intersections instead of becoming internally tangent', () => {
  for (const distance of [1e-5, 1e-8, 1e-10]) {
    const first = circleWithRadius({ x: 0, y: 0 }, 1).equation
    const second = circleWithRadius({ x: distance, y: 0 }, 1).equation
    const points = intersectionPoints(first, second)
    assert.equal(points.length, 2)
    for (const point of points) assert.ok(Math.abs(Math.abs(point.y) - 1) < 1e-8)
  }
})
