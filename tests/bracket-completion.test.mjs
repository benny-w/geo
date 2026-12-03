/* Tests provisional bracket evaluation, editor completions, and document history. */
import assert from 'node:assert/strict'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { emit, pointApp } from './helpers/app-fixture.mjs'

const { closingBrackets } = await import(moduleUrl('src/language/completion.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { runProgram } = await import(moduleUrl('src/language/program.ts'))

function lineBreak(input, properties = {}) {
  const event = Object.assign(new Event('beforeinput', { cancelable: true }), {
    inputType: 'insertLineBreak', ...properties,
  })
  input.dispatchEvent(event)
  return event.defaultPrevented
}

test('closing suffixes follow nesting and ignore quoted brackets and escaped quotes', () => {
  for (const [source, suffix] of [
    ['Circle((0,0),sqrt(4', '))'], ['[(1,2', ')]'], ['([1,2][0', '])'],
    ['Graph("y=(x+1)")', ''], ['Graph("y=(x+1)"', ')'],
    ["Line(B',B''", ')'], ['Graph("y=B\'.x"', ')'], ["Graph('y=x'", ''],
    ['["\\\"([)]\\\""', ']'], ['["(]"', ']'],
    ['([)]', ''], ['(1))', ''], ['[1]]', ''], [')(1', ''],
    ['[1)(', ''], ['Graph("y=x', ''], ['(1@', ''],
  ]) assert.equal(closingBrackets(source), suffix, source)
})

test('documents preview valid nested parentheses, lists, and indices without changing source', () => {
  const source = 'A=(1,2\nB=[A,(3,4)\nC=B[1\nLine(A,C'
  const document = createDocument(source)
  assert.equal(document.source, source)
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual([...document.result.completions], [[1, ')'], [2, ']'], [3, ']'], [4, ')']])
  assert.deepEqual(document.result.graphs.map(graph => graph.row), [1, 3, 4])
  assert.deepEqual(document.result.variables.get('C').point, { x: 3, y: 4 })
  assert.equal(runProgram('(1,2').errors[0].kind, 'syntax') // Strict language entry stays strict.
  const before = document.snapshot()
  document.updateSource(`${source}\n5`)
  document.restore(before)
  assert.equal(document.source, source)
  assert.deepEqual(document.result.errors, [])
  assert.equal(document.result.completions.get(2), ']')
})

test('incomplete operands, mismatches, surplus closers, and value errors keep row-local errors', () => {
  const document = createDocument('A=(1,\nB=A\n[1)\n(2))\n[3]]\nsqrt(-1\nMissing(2\nGraph("y=(x+1)"\n(4,5')
  assert.deepEqual(document.result.errors.map(error => error.row), [1, 2, 3, 4, 5, 6, 7])
  assert.deepEqual([...document.result.completions], [[8, ')'], [9, ')']])
  assert.deepEqual(document.result.graphs.map(graph => graph.row), [8, 9])
  const duplicate = createDocument('A=(1,2\nA=(3,4\nB=A\n(5,6')
  assert.deepEqual(duplicate.result.errors.map(error => error.row), [1, 2, 3])
  assert.deepEqual([...duplicate.result.completions], [[4, ')']])
})

test('incomplete restrictions leave free and curve-constrained points unchanged', () => {
  for (const definition of ['P=(2,0)', 'P=Point(Circle((0,0),2))']) {
    for (const command of ['Restrict(P,P.x==0', 'Restrict(P,IsOn(P,Line((0,0),(0,1))',
      'Restrict(P,"P.x==0"', '(Restrict(P,P.x==0']) {
      const source = `${definition}\n${command}\nQ=P+(0,1\nLine(P,Q`
      const document = createDocument(source)
      assert.equal(document.source, source)
      assert.deepEqual(document.result.variables.get('P').point, { x: 2, y: 0 })
      assert.deepEqual(document.result.variables.get('Q').point, { x: 2, y: 1 })
      assert.deepEqual([...document.result.restrictedPoints], [])
      assert.deepEqual(document.result.errors.map(error => [error.row, error.kind]), [[2, 'syntax']])
      assert.deepEqual([...document.result.completions], [[3, ')'], [4, ')']])
      document.updateSource(`${definition}\n${command}${closingBrackets(command)}\nQ=P+(0,1\nLine(P,Q`)
      assert.deepEqual(document.result.errors, [])
      assert.deepEqual([...document.result.restrictedPoints], [1])
      assert.ok(Math.abs(document.result.variables.get('P').point.x) < 1e-7)
    }
  }
})

test('typing a restriction closing parenthesis enforces it with undo and redo', t => {
  const source = 'P=Point(Circle((0,0),2))\nRestrict(P,P.x==0'
  const app = pointApp(t, source)
  assert.deepEqual(app.dots(), [[520, 300]])
  assert.equal(app.elements['.editor-completions'].children[1].children[1].textContent, '')
  app.edit(`${source})`)
  assert.equal(app.errors.textContent, '')
  assert.ok(Math.abs(app.dots()[0][0] - 400) < 1e-5)
  app.undo()
  assertEditorSource(app.input, source)
  assert.deepEqual(app.dots(), [[520, 300]])
  app.undo(true)
  assertEditorSource(app.input, `${source})`)
  assert.equal(app.errors.textContent, '')
  assert.ok(Math.abs(app.dots()[0][0] - 400) < 1e-5)
})

test('typing previews geometry and gray suffixes, and Enter commits them with one undo step', t => {
  const app = pointApp(t, '')
  app.edit('P=([(1,2)][0')
  assertEditorSource(app.input, 'P=([(1,2)][0')
  assert.equal(app.errors.textContent, '')
  assert.deepEqual(app.dots(), [[460, 180]])
  const rows = () => app.elements['.editor-completions'].children
  assert.equal(rows()[0].children[0].textContent, app.input.value.split('\n')[0])
  assert.equal(rows()[0].children[1].textContent, '])')
  app.input.selectionStart = app.input.selectionEnd = app.input.value.length - 1
  assert.equal(lineBreak(app.input), true)
  assertEditorSource(app.input, 'P=([(1,2)][0])\n\n')
  assert.equal(app.input.selectionEnd, app.input.value.length - 1)
  assert.equal(rows()[0].children[1].textContent, '')
  assert.equal(rows().length, 3)
  app.undo()
  assertEditorSource(app.input, 'P=([(1,2)][0')
  assert.equal(rows()[0].children[1].textContent, '])')
  app.undo(true)
  assertEditorSource(app.input, 'P=([(1,2)][0])\n\n')
})

test('Enter completes a row before existing rows and preserves internal Point positions', t => {
  const app = pointApp(t, 'Point(\n(2,0)')
  app.drag(500, 560)
  assertEditorSource(app.input, 'Point(\n(2,0)')
  app.input.selectionStart = app.input.selectionEnd = 'Point('.length
  assert.equal(lineBreak(app.input, { inputType: 'insertParagraph' }), true)
  assertEditorSource(app.input, 'Point()\n\n(2,0)')
  assert.equal(app.input.selectionEnd, 'Point()\n'.length)
  assert.deepEqual(app.dots(), [[460, 300], [520, 300]])
  app.undo()
  assertEditorSource(app.input, 'Point(\n(2,0)')
  assert.deepEqual(app.dots(), [[460, 300], [520, 300]])
})

test('Enter leaves middle-of-line edits, selections, composition, and invalid lines to native editing', t => {
  const app = pointApp(t, '(1,2')
  app.input.selectionStart = app.input.selectionEnd = 2
  assert.equal(lineBreak(app.input), false)
  app.input.selectionEnd = app.input.value.length
  assert.equal(lineBreak(app.input), false)
  app.input.selectionStart = app.input.selectionEnd
  assert.equal(lineBreak(app.input, { isComposing: true }), false)
  assertEditorSource(app.input, '(1,2')
  for (const source of ['(1,2))', '[1]]', '([1)]', '(1+', 'sqrt(-1', '(1,2)']) {
    app.edit(source)
    app.input.selectionStart = app.input.selectionEnd = source.length
    assert.equal(lineBreak(app.input), false, source)
    assertEditorSource(app.input, source)
    assert.equal(app.elements['.editor-completions'].children[0].children[1].textContent, '')
  }
})

test('literal and group drags clear provisional suffixes and cancellation restores them', () => {
  const document = createDocument('A=(0,0\nB=(2,0\ns=Segment(A,B')
  const before = document.snapshot()
  const move = document.beginPointMove(1)
  move.move({ x: 1, y: 1 })
  assert.equal(document.source.split('\n')[0], 'A=(1,1)')
  assert.equal(document.result.completions.has(1), false)
  move.cancel()
  assert.deepEqual(document.snapshot(), before)
  assert.equal(document.result.completions.get(1), ')')
  const group = document.beginTranslation([3])
  group.move({ x: 1, y: 1 })
  assert.deepEqual([...document.result.completions], [[3, ')']])
  group.cancel()
  assert.deepEqual(document.snapshot(), before)
  assert.deepEqual([...document.result.completions], [[1, ')'], [2, ')'], [3, ')']])
  group.move({ x: 2, y: 0 })
  assert.equal(document.result.completions.has(1), false)
})

test('prepared previews disappear on value errors and recover as point inputs change', () => {
  const source = 'A=Point()\nsqrt(A.x'
  const document = createDocument(source)
  const dependencies = document.result.dependencyGraph
  const move = document.beginPointMove(1)
  move.move({ x: -1, y: 0 })
  assert.deepEqual(document.result.errors.map(error => error.row), [2])
  assert.equal(document.result.completions.has(2), false)
  move.move({ x: 4, y: 0 })
  assert.deepEqual(document.result.errors, [])
  assert.equal(document.result.completions.get(2), ')')
  assert.equal(document.result.lineValues.get(2).value, 2)
  assert.equal(document.result.dependencyGraph, dependencies)
  assert.equal(document.source, source)
})

test('result tags stay after the ghost suffix during horizontal scrolling', t => {
  const app = pointApp(t, 'sqrt(4')
  const scroller = app.elements['.editor-input-scroll']
  app.elements['.editor-input-size'].firstChild = {}
  app.input.ownerDocument.createRange = () => ({
    setStart() {}, collapse() {}, getBoundingClientRect: () => ({ left: 280 }),
  })
  scroller.getBoundingClientRect = () => ({ left: 50 })
  const suffix = app.elements['.editor-completions'].children[0].children[1]
  suffix.getBoundingClientRect = () => ({ right: 288 - scroller.scrollLeft })
  const tag = app.elements['.editor-result-lines'].children[0].firstElementChild
  tag.offsetWidth = 120
  emit(scroller, 'scroll')
  assert.equal(tag.style.left, '246px')
  scroller.scrollLeft = 100
  emit(scroller, 'scroll')
  assert.equal(tag.style.left, '173px')
})
