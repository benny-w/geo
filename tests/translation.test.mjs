/* Tests shape provenance, atomic group translation, precision, and reversible inputs. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))

test('lines, segments, regions, polygons, and their aliases translate only through free defining points', () => {
  const document = createDocument([
    'A=(0,0)', 'B=(2,0)', 'C=(0,2)', 'Q=A',
    'g=Line(Q,B)', 'h=g', 's=Segment(A,B)', 'r=Region(A,B,C)',
    'a,b,c,t=Polygon(A,B,C)', 'edge=a', 'fill=t',
    'P=Point(g)', 'F=(1+1,0)', 'bad=Line(A,F)', 'bad2=Polygon(A,B,P)',
    'nested=Line(A,(2,2))', 'L=[A,B]', 'E=L[1]', 'bad3=Line(A,E)',
    'w=Graph("y=0")', 'bad4=Line(A,w)', 'alias=P', 'shape=Polygon(Q,B,C)', 'copy=shape',
  ].join('\n'))
  assert.deepEqual([...document.translationTargets], [
    [1, [1]], [2, [2]], [3, [3]], [4, [1]],
    [5, [1, 2]], [6, [1, 2]], [7, [1, 2]], [8, [1, 2, 3]],
    [9, [1, 2, 3]], [10, [1, 2, 3]], [11, [1, 2, 3]],
    [23, [1, 2, 3]], [24, [1, 2, 3]],
  ])
  for (const row of [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 99]) {
    assert.equal(document.beginTranslation([row]), undefined)
  }
})

test('overlapping shapes, selected vertices, and point aliases move each original once from the gesture start', () => {
  const document = createDocument('A=(0,0)\nB=(2,0)\nC=(0,2)\nQ=A\np=Polygon(A,B,C)\ng=Line(Q,B)\nh=g\nM=Midpoint(A,B)')
  const dependencies = document.result.dependencyGraph
  const movement = document.beginTranslation([1, 4, 5, 6, 7, 8])
  movement.move({ x: 3, y: -2 })
  movement.move({ x: 1, y: 4 })
  assert.deepEqual(['A', 'B', 'C', 'Q', 'M'].map(name => document.getPoint(name)), [
    { x: 1, y: 4 }, { x: 3, y: 4 }, { x: 1, y: 6 }, { x: 1, y: 4 }, { x: 2, y: 4 },
  ])
  assert.equal(document.result.dependencyGraph, dependencies)
  assert.deepEqual(document.result.errors, [])
})

test('batched moves evaluate after all vertices change, preserving constrained parameters and intersections', () => {
  const document = createDocument('A=(0,0)\nB=(2,0)\nC=(0,-2)\nD=(0,2)\ng=Line(A,B)\nh=Line(C,D)\nP=Point(g)\nI=Intersect(g,h)')
  document.beginPointMove(7).move({ x: 1, y: 0 })
  const parameters = document.snapshot().byLine.get(7).parameters
  const move = document.beginTranslation([5, 6, 7, 8])
  // Updating A alone would temporarily make g invalid by coinciding with B.
  move.move({ x: 2, y: 0 })
  assert.deepEqual(document.getPoint('P'), { x: 3, y: 0 })
  assert.deepEqual(document.getPoint('I'), { x: 2, y: 0 })
  assert.deepEqual(document.snapshot().byLine.get(7).parameters, parameters)
  assert.deepEqual(document.result.errors, [])
})

test('group moves preserve stored precision, rounded literals, snapshots, caches, and exact rollback', () => {
  const source = '  A = (-0,+0)  \nB=Point()\nQ=B\ng=Line(A,B)\nbroken=missing'
  const document = createDocument(source)
  document.beginPointMove(2).move({ x: 1 / 3, y: 2 / 3 })
  const before = document.snapshot()
  const previousResult = document.result
  const movement = document.beginTranslation([1, 2, 3, 4])
  movement.move({ x: 1 / 7, y: 1 / 11 })
  assert.equal(document.source, source.replace('(-0,+0)', '(0.1429,0.09091)'))
  assert.deepEqual(document.getPoint('B'), { x: 1 / 3 + 1 / 7, y: 2 / 3 + 1 / 11 })
  const after = document.snapshot()
  const movedPoint = document.getPoint('B')
  movement.cancel()
  assert.equal(document.result, previousResult)
  assert.deepEqual(document.snapshot(), before)
  assert.equal(document.source, source)
  document.beginPointMove(1).move({ x: 2, y: 3 })
  assert.deepEqual(document.getPoint('A'), { x: 2, y: 3 }, 'rollback restores the prepared literal AST')
  document.restore(after)
  assert.deepEqual(document.snapshot(), after)
  document.updateSource(`${document.source}\nn=2`)
  assert.deepEqual(document.getPoint('A'), { x: 0.1429, y: 0.09091 })
  assert.deepEqual(document.getPoint('B'), movedPoint)
  document.updateSource('')
  document.updateSource('B=Point()')
  assert.deepEqual(document.getPoint('B'), movedPoint, 'group moves refresh the named cache')
})

test('invalid group coordinates are atomic and stale moves cannot overwrite new source', () => {
  const document = createDocument('A=Point()\nB=(1,0)')
  const before = document.snapshot()
  const movement = document.beginTranslation([1, 2])
  for (const x of [Infinity, NaN, Number.MAX_VALUE]) {
    assert.equal(movement.move({ x, y: 1 }), false)
    assert.deepEqual(document.snapshot(), before)
  }
  movement.move({ x: 2, y: 1 })
  document.updateSource('A=(8,9)\nB=Point()')
  const edited = document.snapshot()
  assert.equal(movement.move({ x: 3, y: 4 }), false)
  movement.cancel()
  assert.deepEqual(document.snapshot(), edited)
})
