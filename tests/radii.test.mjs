/* Radius overloads, numeric scaling, validation, and dependency updates. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))

function number(expression) {
  const result = runProgram(`r=${expression}`)
  assert.deepEqual(result.errors, [], expression)
  assert.deepEqual(result.graphs, [])
  return result.variables.get('r').value
}
function near(actual, expected) {
  assert.ok(Math.abs(actual / expected - 1) < 1e-12, `${actual} != ${expected}`)
}

test('Radius reads constructed, implicit, aliased, extracted, and transformed circles', () => {
  for (const [expression, radius] of [
    ['Circle((2,3),5)', 5], ['Circle((0,0),(3,4))', 5],
    ['Circle((0,0),(4,0),(0,3))', 2.5], ['Graph("x^2+y^2=4")', 2],
    ['Graph("-x^2-y^2=-4")', 2], ['Rotate(Circle((2,3),5),37,(1,2))', 5],
    ['[Circle((0,0),3)][0]', 3],
  ]) near(number(`Radius(${expression})`), radius)
  assert.equal(number('Radius(Circle((2,3),0))'), 0)
  const result = runProgram('c=Circle((2,3),5)\ncopy=c\nr=Radius(copy)')
  assert.deepEqual(result.errors, [])
  near(result.variables.get('r').value, 5)
  const points = [0.13, 1.1, 2.4, 3.7, 5.1].map(angle => `(${2 + 3 * Math.cos(angle)},${-4 + 3 * Math.sin(angle)})`)
  near(number(`Radius(Conic(${points.join(',')}))`), 3)
})

test('triangle radii accept three points, triangle boundaries, regions, aliases and extracted regions', () => {
  const prefix = 'A=(0,0)\nB=(4,0)\nC=(0,3)\np=Polygon(A,B,C)\na,b,c,t=Polygon(A,B,C)\ncopy=t\nitems=[copy]'
  for (const [name, expected] of [['Inradius', 1], ['Circumradius', 2.5]]) {
    for (const args of ['A,B,C', 'p', 't', 'copy', 'items[0]', 'Region(A,B,C)', 'Polygon(A,B,C)']) {
      const result = runProgram(`${prefix}\nr=${name}(${args})`)
      assert.deepEqual(result.errors, [], `${name}(${args})`)
      near(result.variables.get('r').value, expected)
    }
    for (const order of ['(0,0),(4,0),(0,3)', '(0,3),(4,0),(0,0)', '(4,0),(0,0),(0,3)']) near(number(`${name}(${order})`), expected)
  }
})

test('triangle radii avoid area underflow and overflow and preserve translated coordinates', () => {
  for (const scale of [1e-200, 1e-100, 1, 1e100, 1e200]) {
    near(number(`Inradius((0,0),(${4 * scale},0),(0,${3 * scale}))`), scale)
    near(number(`Circumradius((0,0),(${4 * scale},0),(0,${3 * scale}))`), 2.5 * scale)
  }
  near(number('Inradius((1e10,-1e10),(10000000004,-1e10),(1e10,-9999999997))'), 1)
  near(number('Circumradius((1e10,-1e10),(10000000004,-1e10),(1e10,-9999999997))'), 2.5)
})

test('radius errors are local for noncircles, invalid triangles and invalid arguments', () => {
  for (const expression of ['Radius()', 'Radius(1)', 'Radius((0,0))', 'Radius(Graph("x=0"))',
    'Radius(Graph("x^2/4+y^2=1"))', 'Radius(Graph("y=x^2"))', 'Radius(Graph("x^2=1"))', 'Radius(Graph("x^2+y^2=-1"))',
    ...['Inradius', 'Circumradius'].flatMap(name => [`${name}()`, `${name}((0,0),(1,0))`, `${name}([1,2,3])`,
      `${name}((0,0),(1,0),(2,0))`, `${name}((0,0),(0,0),(0,1))`, `${name}(Region((0,0),(1,0),(1,1),(0,1)))`])]) {
    const result = runProgram(`r=${expression}\ns=r+1\nZ=(7,8)`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2], expression)
    assert.deepEqual(result.graphs.map(graph => graph.row), [3], expression)
  }
  for (const name of ['Radius', 'Inradius', 'Circumradius']) assert.equal(runProgram(`${name}=1`).errors[0].kind, 'syntax')
})

test('radius values update during point drags and roll back with the document', () => {
  const document = createDocument('A=(0,0)\nB=(4,0)\nC=(0,3)\nr=Inradius(A,B,C)\nR=Circumradius(A,B,C)\ns=Radius(Circle(A,B,C))')
  const drag = document.beginPointMove(2)
  drag.move({ x: 8, y: 0 })
  assert.deepEqual(document.result.errors, [])
  near(document.result.variables.get('r').value, (11 - Math.sqrt(73)) / 2)
  near(document.result.variables.get('R').value, Math.sqrt(73) / 2)
  near(document.result.variables.get('s').value, Math.sqrt(73) / 2)
  drag.cancel()
  near(document.result.variables.get('r').value, 1)
  near(document.result.variables.get('R').value, 2.5)
})
