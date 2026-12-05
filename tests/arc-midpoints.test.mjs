/* Arc midpoint variants share constructor endpoint, orientation, and tie rules. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const names = ['Arc', 'ComplementArc', 'MinorArc', 'MajorArc']
const literal = p => `(${p.x},${p.y})`

function program(source) {
  const result = runProgram(source)
  assert.deepEqual(result.errors, [], source)
  return result
}

function near(actual, expected, tolerance = 1e-11) {
  assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) < tolerance,
    `${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
}

test('arc and three-point midpoint overloads follow each constructor through wraparound and semicircle ties', () => {
  for (const start of [0, 2.9, -2.9]) {
    for (const sweep of [Math.PI / 2, -Math.PI / 2, 3 * Math.PI / 2, -3 * Math.PI / 2, Math.PI, -Math.PI]) {
      const at = angle => ({ x: 3 + 2 * Math.cos(angle), y: -4 + 2 * Math.sin(angle) })
      // The through point need not be the midpoint.
      const args = [at(start), at(start + sweep / 3), at(start + sweep)].map(literal).join(',')
      const complement = sweep - Math.sign(sweep) * 2 * Math.PI
      const expected = [sweep, complement, Math.abs(sweep) < Math.PI ? sweep : complement,
        Math.abs(sweep) > Math.PI ? sweep : complement]
      names.forEach((name, index) => {
        const result = program(`a=Arc(${args})\n${name}Midpoint(a)\n${name}Midpoint(${args})\nMidpoint(${name}(${args}))`)
        for (const row of [2, 3, 4]) near(result.lineValues.get(row).point, at(start + expected[index] / 2))
        assert.equal(result.editablePoints.size, 0)
      })
    }
  }
})

test('arc midpoint overloads accept major arc inputs, aliases, lists, transforms, and nested calls', () => {
  const result = program('a=MajorArc((1,0),(0.8,0.6),(0,1))\ncopy=a\nitems=[copy]\n' +
    'P=ArcMidpoint(items[0])\nQ=ComplementArcMidpoint(copy)\nR=MinorArcMidpoint(a)\nS=MajorArcMidpoint(a)\n' +
    'T=Midpoint(Translate(Reflect(Rotate(a,90,(0,0)),Line((0,0),(1,0))),(3,4)))\n' +
    'Midpoint(ArcMidpoint(a),ComplementArcMidpoint(a))')
  const diagonal = Math.SQRT1_2
  for (const name of ['P', 'S']) near(result.variables.get(name).point, { x: -diagonal, y: -diagonal })
  for (const name of ['Q', 'R']) near(result.variables.get(name).point, { x: diagonal, y: diagonal })
  near(result.variables.get('T').point, { x: 3 + diagonal, y: 4 + diagonal })
  near(result.lineValues.get(9).point, { x: 0, y: 0 })
  assert.deepEqual(result.graphs.map(graph => graph.row), [1, 2, 4, 5, 6, 7, 8, 9])
  assert.equal(result.editablePoints.size, 0)
})

test('prepared arc midpoint dependencies update, recover from collinearity, and restore after drag cancellation', () => {
  const document = createDocument('A=(1,0)\nB=(0,1)\nC=(-1,0)\na=Arc(A,B,C)\n' +
    names.map(name => `${name}Midpoint(A,B,C)`).join('\n') + '\nMidpoint(a)\n(5,6)')
  const before = document.snapshot(), dependencies = document.result.dependencyGraph
  const move = document.beginPointMove(2)
  assert.ok(move.move({ x: 0, y: 0 }))
  assert.deepEqual(document.result.errors.map(error => error.row), [4, 5, 6, 7, 8, 9])
  assert.equal(document.result.graphs.at(-1).row, 10)
  assert.ok(move.move({ x: 0, y: -1 }))
  assert.deepEqual(document.result.errors, [])
  near(document.result.lineValues.get(5).point, { x: 0, y: -1 })
  near(document.result.lineValues.get(6).point, { x: 0, y: 1 })
  near(document.result.lineValues.get(9).point, { x: 0, y: -1 })
  assert.strictEqual(document.result.dependencyGraph, dependencies)
  for (const row of [5, 6, 7, 8, 9]) assert.equal(document.beginPointMove(row), undefined)
  move.cancel()
  assert.deepEqual(document.snapshot(), before)
  near(document.result.lineValues.get(5).point, { x: 0, y: 1 })
})

test('arc midpoint diagnostics reject wrong types and degenerate points without blocking independent rows', () => {
  for (const name of names.map(name => `${name}Midpoint`)) {
    for (const args of ['', '(0,0)', '(0,0),(1,0)', '(0,0),(1,0),(0,1),(1,1)',
      'Circle((0,0),1)', 'Graph("x^2+2y^2=1")', 'Segment((0,0),(1,0))',
      '[Arc((1,0),(0,1),(-1,0))]', '(0,0),1,(0,1)']) {
      const result = runProgram(`P=${name}(${args})\nQ=P\n7`)
      assert.deepEqual(result.errors.map(error => error.row), [1, 2], `${name}(${args})`)
      assert.equal(result.errors[0].message, `${name}() expects one arc or three point arguments.`)
      assert.equal(result.lineValues.get(3).value, 7)
    }
    for (const args of ['(0,0),(1,0),(2,0)', '(0,0),(0,0),(0,1)']) {
      const result = runProgram(`${name}(${args})\n(2,3)`)
      assert.equal(result.errors[0].message, `${name}() requires three distinct noncollinear points.`)
      assert.deepEqual(result.graphs.map(graph => graph.row), [2])
    }
    assert.equal(runProgram(`${name}=1`).errors[0].kind, 'syntax')
  }
  for (const args of ['Circle((0,0),1)', 'Segment((0,0),(1,0))', 'Graph("x^2+y^2=1")']) {
    assert.equal(runProgram(`Midpoint(${args})`).errors[0].message, 'Midpoint() expects two points or one arc.')
  }
})
