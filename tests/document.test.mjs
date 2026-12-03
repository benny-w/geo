/*
 * Tests document point precision, snapshots, rollback, cache history, and redo branches.
 * point() reads a named point value; the local moveTo() helper performs and records
 * a point move. Test callbacks check state across edits and history navigation.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { createHistory } = await import(moduleUrl('src/document/history.ts'))

function point(document, name = 'A') {
  return document.result.variables.get(name).point
}

test('line creation uses the first unused lowercase name and then numbered suffixes without underscores', () => {
  const letters = Array.from({ length: 26 }, (_, index) => String.fromCharCode(97 + index))
  const source = `P=(0,0)\nQ=(2,1)\n${letters.map(name => `${name}=0`).join('\n')}\na1=missing\nb1=(`
  const document = createDocument(source)
  document.appendLine('P', 'Q')
  assert.ok(document.source.endsWith('c1 = Line(P, Q)'))
  document.deleteRows(new Set([4])) // Free the name b.
  document.appendLine('P', 'Q')
  assert.ok(document.source.endsWith('b = Line(P, Q)'))
  const before = document.snapshot()
  assert.equal(document.appendLine('P', 'P'), undefined)
  assert.equal(document.appendLine('P', 'missing'), undefined)
  assert.equal(document.appendLine('a', 'Q'), undefined)
  assert.deepEqual(document.snapshot(), before)
})

test('naming an existing Point preserves its full precision and parameters despite a stale name cache', () => {
  const document = createDocument('A=Point()\nPoint()\nQ=(4,0)')
  document.beginPointMove(1).move({ x: -2, y: 3 })
  document.beginPointMove(2).move({ x: 1 / 3, y: 2 / 3 })
  document.deleteRows(new Set([1]))
  const before = document.snapshot()
  assert.equal(document.ensurePointName(1), 'A')
  assert.deepEqual(document.getPoint('A'), { x: 1 / 3, y: 2 / 3 })
  assert.equal(document.ensurePointName(1), 'A')
  assert.equal(document.ensurePointName(9), undefined)
  assert.equal(document.appendLine('A', 'Q'), 3)
  const after = document.snapshot()
  document.restore(before)
  assert.equal(document.source, 'Point()\nQ=(4,0)')
  document.restore(after)
  assert.deepEqual(document.getPoint('A'), { x: 1 / 3, y: 2 / 3 })
  document.beginPointMove(1).move({ x: 1, y: 1 })
  const curve = document.result.variables.get('a').equation.line
  assert.equal(curve.a + curve.b, curve.c)
  assert.equal(4 * curve.a, curve.c)
})

test('appended points use literal coordinates, skip every defined name, and reuse deleted names', () => {
  const document = createDocument('A=2\nB=missing\nC=(\nE=(0,0)\n')
  assert.equal(document.appendPoint({ x: 1 / 3, y: -1.234567 }), 5)
  assert.equal(document.source, 'A=2\nB=missing\nC=(\nE=(0,0)\nD = (0.3333, -1.235)')
  assert.deepEqual(point(document, 'D'), { x: 0.3333, y: -1.235 })
  assert.equal(document.result.editablePoints.get(5), 5)
  assert.deepEqual(document.result.errors.map(error => error.row), [2, 3])
  document.deleteRows(new Set([1]))
  document.appendPoint({ x: 0, y: -0 })
  assert.ok(document.source.endsWith('A = (0, 0)'))
})

test('point names continue through all letters and numbered suffixes using the first gap', () => {
  const document = createDocument()
  for (let index = 0; index < 79; index++) document.appendPoint({ x: index, y: 0 })
  const names = document.result.graphs.map(graph => graph.name)
  assert.deepEqual(names.slice(24, 29), ['Y', 'Z', 'A_1', 'B_1', 'C_1'])
  assert.deepEqual(names.slice(50, 55), ['Y_1', 'Z_1', 'A_2', 'B_2', 'C_2'])
  assert.equal(names[78], 'A_3')
  document.deleteRows(new Set([28]))
  document.appendPoint({ x: 4, y: 5 })
  assert.equal(document.result.graphs.at(-1).name, 'B_1')
  assert.deepEqual(document.result.errors, [])
})

test('appending points preserves existing source, internal positions, and snapshot precision', () => {
  for (const source of ['', '\n', '  ', 'A=Point()', 'A=Point()\n\n']) {
    const document = createDocument(source)
    const move = document.beginPointMove(1)
    move?.move({ x: 1 / 3, y: 2 / 3 })
    const before = document.snapshot()
    const row = document.appendPoint({ x: 1e-8, y: -12345678 })
    assert.equal(document.source.split('\n')[row - 1], `${move ? 'B' : 'A'} = (1e-8, -1.235e7)`)
    assert.ok(document.source.startsWith(source))
    if (move) assert.deepEqual(point(document), { x: 1 / 3, y: 2 / 3 })
    const after = document.snapshot()
    document.restore(before)
    assert.equal(document.source, source)
    document.restore(after)
    assert.deepEqual(document.snapshot(), after)
    for (const x of [NaN, Infinity, -Infinity, Number.MAX_VALUE]) {
      assert.equal(document.appendPoint({ x, y: 0 }), undefined)
      assert.deepEqual(document.snapshot(), after)
    }
  }
})

test('constrained moves project full-precision inputs, reuse parsing, and restore snapshots and cancellation', () => {
  const source = 'w=Circle((0,0),1)\nA=Point(w)\nB=A\nA.x+A.y'
  const document = createDocument(source)
  const before = document.snapshot()
  const dependencies = document.result.dependencyGraph
  const move = document.beginPointMove(3)
  assert.equal(move.constrained, true)
  move.move({ x: 2, y: 3 })
  const position = { ...point(document) }
  assert.ok(Math.abs(position.x - 2 / Math.sqrt(13)) < 1e-15)
  assert.ok(Math.abs(position.y - 3 / Math.sqrt(13)) < 1e-15)
  assert.deepEqual(point(document, 'B'), position)
  assert.equal(document.source, source)
  assert.equal(document.result.dependencyGraph, dependencies)
  const saved = document.snapshot()
  const priorResult = document.result
  const nextMove = document.beginPointMove(2)
  nextMove.move({ x: -1, y: 0 })
  nextMove.cancel()
  assert.equal(document.result, priorResult)
  assert.deepEqual(document.snapshot(), saved)
  document.updateSource(`${source}\nt=2`)
  assert.deepEqual(point(document), position)
  document.restore(before)
  assert.deepEqual(point(document), { x: 1, y: 0 })
  document.restore(saved)
  assert.deepEqual(point(document), position)
  document.updateSource('w=Graph("(x+y-2)^2/8-(x-y+4)^2/2=1")\nA=Point(w)')
  document.beginPointMove(2).move({ x: 1 / 3, y: 2 / 3 })
  const rotatedPosition = { ...point(document) }
  const rotatedState = document.snapshot()
  document.updateSource(`${document.source}\nt=2`)
  assert.deepEqual(point(document), rotatedPosition)
  document.restore(rotatedState)
  assert.deepEqual(point(document), rotatedPosition)
})

test('curve changes preserve parameters and invalid or empty curves retain their last valid state', () => {
  const document = createDocument('O=Point()\nw=Circle(O,1)\nA=Point(w)\nA.x\nGraph("y=9")')
  document.beginPointMove(3).move({ x: 0, y: 4 })
  const moveCenter = document.beginPointMove(1)
  moveCenter.move({ x: 2, y: 0 })
  const expected = { x: 2, y: 1 }
  assert.ok(Math.hypot(point(document).x - expected.x, point(document).y - expected.y) < 1e-14)
  const saved = { ...point(document) }
  document.updateSource('O=Point()\nw=Circle(O,-1)\nA=Point(w)\nA.x\nGraph("y=9")')
  assert.deepEqual(document.result.errors.map(error => error.row), [2, 3, 4])
  assert.ok(document.result.graphs.some(graph => graph.row === 5))
  document.updateSource('O=Point()\nw=Graph("x^2+y^2=-1")\nA=Point(w)')
  assert.deepEqual(document.result.errors.map(error => error.row), [3])
  document.updateSource('O=Point()\nw=Circle(O,1)\nA=Point(w)')
  assert.deepEqual(point(document), saved)
  document.updateSource('O=Point()\nw=Graph("y=5")\nA=Point(w)')
  assert.deepEqual(point(document), { x: saved.x, y: 5 })
})

test('constrained point name and line caches share Point state through renames, deletion, and replacement', () => {
  const document = createDocument('w=Graph("y=2")\nA=Point(w)')
  document.beginPointMove(2).move({ x: 7 / 60, y: 9 })
  const saved = { x: 7 / 60, y: 2 }
  document.updateSource('w=Graph("y=2")\nB=Point(w)', { start: 15, end: 16 })
  assert.deepEqual(point(document, 'B'), saved)
  document.updateSource('w=Graph("y=2")\nB=Point(')
  document.updateSource('t=1\nw=Graph("y=2")\nC=Point(')
  document.updateSource('t=1\nw=Graph("y=2")\nC=Point(w)')
  assert.deepEqual(point(document, 'C'), saved)
  document.updateSource('')
  document.updateSource('w=Graph("y=2")\nA=Point(w)')
  assert.deepEqual(point(document), saved)
  const start = document.source.indexOf('A=')
  document.updateSource('w=Graph("y=2")\nD=Point(w)', { start, end: document.source.length })
  assert.deepEqual(point(document, 'D'), { x: 0, y: 2 })
  document.updateSource('w=Graph("y=2")\nA=Point(w)')
  assert.deepEqual(point(document), saved)
  document.updateSource('w=Graph("y=2")\nA=Point()')
  assert.deepEqual(point(document), saved)
  const anonymous = createDocument('Point(Graph("y=2"))')
  anonymous.beginPointMove(1).move({ x: 3, y: 4 })
  anonymous.updateSource('t=2\nPoint(Graph("y=2"))')
  assert.deepEqual(anonymous.result.lineValues.get(2).point, { x: 3, y: 2 })
  anonymous.updateSource('')
  anonymous.updateSource('Point(Graph("y=2"))')
  assert.deepEqual(anonymous.result.lineValues.get(1).point, { x: 0, y: 2 })
})

test('rounded literal positions and dependent values survive unrelated edits and history restoration exactly', () => {
  const document = createDocument('A=(0,0)\nB=A\nGraph("x=A.x")\nA.x*60')
  const before = document.snapshot()
  const history = createHistory(before)
  const dependencies = document.result.dependencyGraph
  const movement = document.beginPointMove(2)
  assert.ok(movement.move({ x: 7 / 60, y: -1 / 60 }))
  assert.equal(document.source, 'A=(0.1167,-0.01667)\nB=A\nGraph("x=A.x")\nA.x*60')
  assert.equal(document.result.dependencyGraph, dependencies)
  const position = { ...point(document) }
  const graph = document.result.graphs.find(graph => graph.row === 3)
  const value = document.result.lineValues.get(4).value
  history.record(document.snapshot())
  document.updateSource(`${document.source}\nt=1`)
  assert.deepEqual(point(document), position)
  assert.deepEqual(document.result.graphs.find(graph => graph.row === 3), graph)
  assert.equal(document.result.lineValues.get(4).value, value)
  document.restore(history.step(-1))
  assert.deepEqual(point(document), { x: 0, y: 0 })
  document.restore(history.step(1))
  assert.deepEqual(point(document), position)
  assert.equal(document.result.lineValues.get(4).value, value)
  document.restore(before)
  assert.deepEqual(point(document), { x: 0, y: 0 })
})

test('Point inputs retain full precision in snapshots, cancellation, and name/line fallbacks', () => {
  const document = createDocument('A=Point()\nB=A')
  const coordinates = { x: 7 / 60, y: -1 / 60 }
  document.beginPointMove(2).move(coordinates)
  assert.deepEqual(point(document), coordinates)
  assert.equal(document.source, 'A=Point()\nB=A')
  const saved = document.snapshot()
  const priorResult = document.result
  const move = document.beginPointMove(1)
  move.move({ x: 5, y: 6 })
  move.cancel()
  assert.equal(document.result, priorResult) // Rollback retains the prepared evaluation.
  assert.deepEqual(point(document), coordinates)
  document.updateSource('C=Point()\nB=C', { start: 0, end: 1 })
  assert.deepEqual(point(document, 'C'), coordinates)
  document.restore(saved)
  assert.deepEqual(point(document), coordinates)
  document.updateSource('')
  document.updateSource('A=Point()')
  assert.deepEqual(point(document), coordinates)
})

test('cancelled literal moves restore original text and cached evaluation, and stale moves cannot overwrite edits', () => {
  const document = createDocument(' A = (-0,+0) \nA.x\nGraph("x+=0")')
  const result = document.result
  const source = document.source
  const move = document.beginPointMove(1)
  move.move({ x: 1 / 3, y: 2 / 3 })
  move.cancel()
  assert.equal(document.source, source)
  assert.equal(document.result, result)
  document.updateSource('A=(8,9)')
  assert.equal(move.move({ x: 1, y: 2 }), false)
  move.cancel()
  assert.deepEqual(point(document), { x: 8, y: 9 })
  assert.equal(document.beginPointMove(99), undefined)
  document.updateSource('t=1\nA=(t,0)')
  assert.equal(document.beginPointMove(2), undefined)
})

test('new edits after undo discard redo without losing the earlier snapshots', () => {
  const document = createDocument('A=Point()')
  const history = createHistory(document.snapshot())
  const moveTo = x => {
    document.beginPointMove(1).move({ x, y: 0 })
    history.record(document.snapshot())
  }
  moveTo(1)
  moveTo(2)
  document.restore(history.step(-1))
  assert.equal(point(document).x, 1)
  moveTo(3)
  assert.equal(history.step(1), undefined)
  document.restore(history.step(-1))
  assert.equal(point(document).x, 1)
  document.restore(history.step(-1))
  assert.equal(point(document).x, 0)
  assert.equal(history.step(-1), undefined)
})

test('row deletion preserves surviving identical Point histories and named positions', () => {
  const document = createDocument('Point()\nPoint()\nA=Point()')
  document.beginPointMove(1).move({ x: 1, y: 2 })
  document.beginPointMove(2).move({ x: 3, y: 4 })
  document.beginPointMove(3).move({ x: 5, y: 6 })
  const before = document.snapshot()
  document.deleteRows(new Set([1, 3]))
  assert.equal(document.source, 'Point()')
  assert.deepEqual(document.result.graphs[0].equation.point, { x: 3, y: 4 })
  document.updateSource('Point()\nA=Point()')
  assert.deepEqual(point(document), { x: 5, y: 6 })
  document.restore(before)
  assert.deepEqual(document.result.graphs.map(graph => graph.equation.point),
    [{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }])
  document.deleteRows(new Set([1, 2, 3]))
  assert.equal(document.source, '')
  assert.deepEqual(document.result.graphs, [])
})

test('history snapshots retain a bounded undo/redo window and exclude provisional construction entries', () => {
  const history=createHistory(0)
  for(let i=1;i<=30;i++)history.record(i)
  const end=history.snapshot(21)
  assert.equal(end.entries.length,21)
  assert.equal(end.entries[0],10)
  assert.equal(end.entries[end.index],30)
  history.step(-1)
  history.step(-1)
  const state=history.snapshot(21)
  const restored=createHistory(28,state)
  assert.equal(restored.step(1),29)
  assert.equal(restored.step(1),30)
  restored.record(31)
  restored.record(32)
  const committed=restored.snapshot(21,2)
  assert.equal(committed.entries.at(-1),30)
  assert.equal(committed.entries[committed.index],30)
  assert.equal(committed.entries.includes(31),false)
})
