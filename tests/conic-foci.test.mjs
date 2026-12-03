/* Foci extraction, list selectors, and fixed outputs through prepared edits. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { conicFoci } = await import(moduleUrl('src/geometry/conic-foci.ts'))
const { focalConic, focusDirectrixParabola } = await import(moduleUrl('src/geometry/focal-conics.ts'))
const { lineThroughPoints } = await import(moduleUrl('src/geometry/lines.ts'))
const { parameterizeEquation } = await import(moduleUrl('src/geometry/parameterization.ts'))

function near(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) <= tolerance,
    JSON.stringify({ actual, expected }))
}
function sameFoci(actual, expected, tolerance = 1e-9) {
  assert.equal(actual.length, expected.length)
  const remaining = [...actual]
  for (const point of expected) {
    const index = remaining.findIndex(found => Math.hypot(found.x - point.x, found.y - point.y) <= tolerance)
    assert.notEqual(index, -1, JSON.stringify({ actual, expected }))
    remaining.splice(index, 1)
  }
}
function run(source) {
  const result = runProgram(source)
  assert.deepEqual(result.errors, [], source)
  return result
}

test('constructed and implicit conics recover foci across rotations, translations, and scales', () => {
  for (const scale of [1e-100, 1, 1e100]) {
    const map = (x, y) => ({ x: scale * (3 + .6*x - .8*y), y: scale * (-2 + .8*x + .6*y) })
    for (const hyperbola of [false, true]) {
      const radius = hyperbola ? 5 : 4
      const expected = [map(-radius, 0), map(radius, 0)]
      for (const foci of [expected, [...expected].reverse()]) {
        const curve = focalConic(...foci, hyperbola ? map(3, 0) : map(0, 3), hyperbola)
        sameFoci(conicFoci(curve), expected, scale * 1e-8)
        const implicit = { ...curve, parameterization: parameterizeEquation(curve.equation) }
        sameFoci(conicFoci(implicit), expected, scale * 1e-8)
        const conic = Object.fromEntries(Object.entries(curve.equation.conic).map(([key, value]) => [key, -value]))
        const equation = { kind: 'conic', conic }
        sameFoci(conicFoci({ equation, parameterization: parameterizeEquation(equation) }), expected, scale * 1e-8)
      }
    }
    const expected = map(0, 1)
    const directrix = { kind: 'line', line: lineThroughPoints(map(-3, -1), map(3, -1)) }
    const parabola = focusDirectrixParabola(expected, directrix)
    sameFoci(conicFoci(parabola), [expected], scale * 1e-8)
    sameFoci(conicFoci({ ...parabola, parameterization: parameterizeEquation(parabola.equation) }), [expected], scale * 1e-8)
  }
})

test('FocusList handles implicit, five-point, focal, and transformed conics', () => {
  for (const [curve, expected] of [
    ['Graph("x^2/25+y^2/9=1")', [{ x: -4, y: 0 }, { x: 4, y: 0 }]],
    ['Graph("x^2/9-y^2/16=1")', [{ x: -5, y: 0 }, { x: 5, y: 0 }]],
    ['Graph("y=x^2")', [{ x: 0, y: .25 }]],
    ['Graph("x^2+y^2=4")', [{ x: 0, y: 0 }]],
    ['Circle((2,3),0)', [{ x: 2, y: 3 }]],
    ['Arc((1,0),(0,1),(-1,0))', [{ x: 0, y: 0 }]],
    ['Conic((5,0),(-5,0),(0,3),(0,-3),(3,2.4))', [{ x: -4, y: 0 }, { x: 4, y: 0 }]],
    ['Translate(Ellipse((-4,0),(4,0),(0,3)),(2,3))', [{ x: -2, y: 3 }, { x: 6, y: 3 }]],
    ['Rotate(Hyperbola((-5,0),(5,0),(3,0)),90,(0,0))', [{ x: 0, y: -5 }, { x: 0, y: 5 }]],
    ['Parabola((2,3),Graph("y=1"))', [{ x: 2, y: 3 }]],
  ]) {
    const result = run(`fs=FocusList(${curve})`)
    sameFoci(result.variables.get('fs').items.map(item => item.point), expected)
    assert.deepEqual(result.graphs, [])
  }
})

test('Focus uses one-based selectors while list extraction stays zero-based, including aliases', () => {
  const result = run('c=Ellipse((-4,0),(4,0),(0,3))\ncopy=c\ncurves=[copy]\nfs=FocusList(curves[0])\nA=Focus(copy)\nB=Focus(c,1)\nC=Focus(c,2)\nD=fs[0]\nE=fs[1]\nF=C')
  for (const [first, second] of [['A','B'], ['A','D'], ['C','E'], ['C','F']]) {
    near(result.variables.get(first).point, result.variables.get(second).point)
  }
  sameFoci([result.variables.get('A').point, result.variables.get('C').point], [{ x: -4, y: 0 }, { x: 4, y: 0 }])
  assert.deepEqual(result.graphs.map(graph => graph.row), [1,2,5,6,7,8,9,10])
  assert.equal(result.editablePoints.size, 0)
  for (const name of ['Focus', 'FocusList']) assert.equal(runProgram(`${name}=1`).errors[0].kind, 'syntax')
})

test('empty and degenerate line conics have no foci; circles and parabolas have one', () => {
  for (const equation of ['x^2+y^2=-1', 'xy=0', 'x^2=1', 'x^2=0', 'x^2=-1']) {
    const result = run(`FocusList(Graph("${equation}"))`)
    assert.deepEqual(result.lineValues.get(1), { kind: 'list', items: [] })
    const missing = runProgram(`Focus(Graph("${equation}"))\n42`)
    assert.equal(missing.errors[0].message, 'List index is out of range.')
    assert.equal(missing.lineValues.get(2).value, 42)
  }
  for (const curve of ['Circle((2,3),2)', 'Circle((2,3),0)', 'Graph("y=x^2")']) {
    const result = run(`c=${curve}\nfs=FocusList(c)\nF=Focus(c)\nG=Focus(c,1)`)
    assert.equal(result.variables.get('fs').items.length, 1)
    near(result.variables.get('F').point, result.variables.get('G').point)
    assert.equal(runProgram(`Focus(${curve},2)`).errors[0].message, 'List index is out of range.')
  }
})

test('invalid focus arguments and indices fail locally without blocking independent rows', () => {
  for (const expression of ['Focus()', 'FocusList()', 'Focus(1)', 'FocusList((0,0))',
    'FocusList(Graph("y=0"))', 'Focus(Line((0,0),(1,0)))', 'FocusList(Circle((0,0),1),1)',
    'Focus(Circle((0,0),1),1,2)', 'Focus(Circle((0,0),1),(0,0))',
    'Focus(Circle((0,0),1),1.5)', 'Focus(Circle((0,0),1),0)',
    'Focus(Circle((0,0),1),-1)', 'Focus(Circle((0,0),1),2)']) {
    const result = runProgram(`a=${expression}\nb=a\n42`)
    assert.deepEqual(result.errors.map(error => error.row), [1,2], expression)
    assert.equal(result.lineValues.get(3).value, 42)
  }
})

test('foci update through prepared drags, degeneration, rollback, and snapshot restoration and stay fixed', () => {
  const document = createDocument('A=(2,3)\nc=Graph("(x-A.x)^2/25+y^2/9=1")\nfs=FocusList(c)\nF=Focus(c)\nG=Focus(c,2)\nH=fs[0]\nI=G')
  assert.deepEqual(document.result.errors, [])
  const before = document.snapshot()
  for (const row of [4,5,6,7]) assert.equal(document.beginPointMove(row), undefined)
  assert.equal(document.beginTranslation([4,5,6,7]), undefined)
  const move = document.beginPointMove(1)
  move.move({ x: 7, y: 2 })
  assert.deepEqual(document.result.errors, [])
  sameFoci(document.result.variables.get('fs').items.map(item => item.point), [{ x: 3, y: 0 }, { x: 11, y: 0 }])
  near(document.result.variables.get('H').point, document.result.variables.get('F').point)
  near(document.result.variables.get('I').point, document.result.variables.get('G').point)
  const moved = document.snapshot()
  move.cancel()
  assert.deepEqual(document.snapshot(), before)
  document.restore(moved)
  sameFoci(document.result.variables.get('fs').items.map(item => item.point), [{ x: 3, y: 0 }, { x: 11, y: 0 }])

  const changing = createDocument('A=(1,0)\nc=Graph("x^2+A.x*y^2=1")\nfs=FocusList(c)\nF=Focus(c)')
  const drag = changing.beginPointMove(1)
  drag.move({ x: 0, y: 0 })
  assert.deepEqual(changing.result.errors.map(error => error.row), [4])
  assert.deepEqual(changing.result.variables.get('fs').items, [])
  drag.move({ x: -1, y: 0 })
  assert.deepEqual(changing.result.errors, [])
  assert.equal(changing.result.variables.get('fs').items.length, 2)
  drag.cancel()
  assert.equal(changing.result.variables.get('fs').items.length, 1)
})
