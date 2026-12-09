/* Tests region/polygon appearance, selection, deletion, and area annotations. */
import assert from 'node:assert/strict'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { test } from 'node:test'
import { emit, pointApp, attributeApp } from './helpers/app-fixture.mjs'

test('Region appearance exposes opacity, defaults labels off, validates inputs, and supports undo and hiding', t => {
  const source = 'r=Region((-2,-1),(2,-1),(2,1),(-2,1))\ns=r\nP=(4,0)'
  const app = attributeApp(t, source)
  app.open(1)
  assert.equal(app.field('title').textContent, 'Region r')
  assert.equal(app.field('thickness-row').hidden, true)
  assert.equal(app.field('size-row').hidden, true)
  assert.equal(app.field('opacity-row').hidden, false)
  assert.equal(app.field('opacity').value, '20')
  assert.equal(app.field('label-visible').checked, false)
  assert.equal(app.field('label').value, 'r')
  emit(app.field('color-boundary'), 'click')
  app.set('opacity', '65')
  for (const invalid of ['', '-1', '101', 'NaN']) {
    app.set('opacity', invalid)
    assert.equal(app.field('opacity').value, '65')
  }
  app.undo()
  app.open(1)
  assert.equal(app.field('opacity').value, '20')
  app.undo(true)
  app.open(1)
  assert.equal(app.field('opacity').value, '65')
  app.set('opacity', '29')
  assert.equal(app.field('opacity').value, '29')
  app.set('opacity', '65.5')
  assert.equal(app.field('opacity').value, '65.5')
  app.color(3)
  app.set('label-visible', true)
  app.set('label', 'Interior', 'input')
  app.calls.length = 0
  app.browser.flush()
  assert.ok(app.calls.some(([name, text]) => name === 'fillText' && text === 'Interior'))
  app.open(2)
  assert.equal(app.field('opacity').value, '20', 'aliases have independent appearance')
  assert.equal(app.field('label-visible').checked, false)
  app.open(1)
  for (const endpoint of ['0', '100']) {
    app.set('opacity', endpoint)
    assert.equal(app.field('opacity').value, endpoint)
  }
  app.set('visible', false)
  assert.equal(app.field('opacity').disabled, true)
  app.calls.length = 0
  app.browser.flush()
  assert.ok(!app.calls.some(([name, text]) => name === 'fillText' && text === 'Interior'))
  app.open(3)
  assert.equal(app.field('opacity-row').hidden, true)
  assertEditorSource(app.input, source)
})

test('region attributes survive partial edits and family changes but reset after deletion', t => {
  const definition = 'Region((0,0),(2,0),(0,2))'
  const app = attributeApp(t, `r=${definition}`)
  app.open(1)
  emit(app.field('color-boundary'), 'click')
  app.set('opacity', '75')
  app.set('label-visible', true)
  app.edit(`s=${definition}`, { start: 0, end: 1 })
  app.open(1)
  assert.equal(app.field('opacity').value, '75')
  app.edit('s=Region(')
  app.edit('s=Point()')
  app.open(1)
  assert.equal(app.field('opacity-row').hidden, true)
  app.set('size', '24')
  app.edit(`s=${definition}`)
  app.open(1)
  assert.equal(app.field('opacity').value, '75')
  assert.equal(app.field('label-visible').checked, true)
  app.edit('')
  app.edit(`n=2\ns=${definition}`)
  app.open(2)
  assert.equal(app.field('opacity').value, '20')
  assert.equal(app.field('label-visible').checked, false)
  emit(app.field('color-boundary'), 'click')
  app.set('opacity', '30')
  app.undo()
  app.open(2)
  assert.equal(app.field('opacity').value, '20')
  app.undo(true)
  app.open(2)
  assert.equal(app.field('opacity').value, '30')
})

test('region interiors can be selected, hidden, and deleted without capturing point drags', t => {
  const app = attributeApp(t, 'A=Point()\nr=Region(A,(3,0),(0,3))')
  emit(app.button(2), 'keydown', { key: 'ContextMenu' })
  emit(app.field('color-boundary'), 'click')
  // Rendering tests cover the Canvas fill-rule arguments; here test app row mapping.
  const ctx = app.canvas.getContext()
  ctx.isPointInPath = (_x, _y, rule) => rule === 'evenodd'
  const selected = () => app.elements['.editor-highlight-lines'].children.flatMap((row, index) =>
    row.classList.contains('is-selected') ? [index + 1] : [])
  app.pointer('pointerdown', 560, 260)
  app.pointer('pointerup', 560, 260)
  assert.deepEqual(selected(), [2])
  emit(app.button(2), 'click')
  app.pointer('pointerdown', 560, 260)
  app.pointer('pointerup', 560, 260)
  assert.deepEqual(selected(), [])
  emit(app.button(2), 'click')
  app.pointer('pointerdown', 560, 260)
  app.pointer('pointerup', 560, 260)
  emit(app.input.ownerDocument, 'keydown', { key: 'Delete' })
  assertEditorSource(app.input, 'A=Point()')
  app.undo()
  assertEditorSource(app.input, 'A=Point()\nr=Region(A,(3,0),(0,3))')
})

test('Polygon has one appearance panel that colors its fill and every edge and retains separate dimensions in history', t => {
  const source = 'c,a,b,r=Polygon((-1,0),(1,0),(0,1))'
  const app = attributeApp(t, source)
  const ctx = app.canvas.getContext()
  const fills = [], strokes = []
  ctx.fill = rule => { if (rule === 'evenodd') fills.push([ctx.fillStyle, ctx.globalAlpha]) }
  ctx.stroke = () => strokes.push([ctx.strokeStyle, ctx.lineWidth])
  const redraw = () => {
    fills.length = 0
    strokes.length = 0
    app.calls.length = 0
    app.browser.flush()
  }
  assert.equal(app.elements['.editor-visibility-lines'].children[0].children.length, 1)
  app.open(1)
  assert.equal(app.field('title').textContent, 'Polygon r')
  assert.equal(app.field('thickness-row').hidden, false)
  assert.equal(app.field('opacity-row').hidden, false)
  assert.equal(app.field('size-row').hidden, true)
  assert.equal(app.field('label-visible').checked, false)
  app.color(3)
  app.set('thickness', '7')
  emit(app.field('color-boundary'), 'click')
  app.set('opacity', '65')
  redraw()
  assert.deepEqual(fills, [['#c74440', 0.65]])
  assert.equal(strokes.filter(([color, width]) => color === '#c74440' && width === 7).length, 3)
  app.undo()
  redraw()
  assert.deepEqual(fills, [['#c74440', 0.2]])
  assert.equal(strokes.filter(([color, width]) => color === '#c74440' && width === 7).length, 3)
  app.undo(true)
  app.open(1)
  assert.equal(app.field('opacity').value, '65')
  assert.equal(app.field('thickness').value, '7')
  app.set('label-visible', true)
  redraw()
  assert.deepEqual(app.calls.filter(([name]) => name === 'strokeText').map(([, text]) => text), ['c', 'a', 'b', 'r'])
  app.set('label', 'Interior', 'input')
  redraw()
  assert.deepEqual(app.calls.filter(([name]) => name === 'strokeText').map(([, text]) => text), ['c', 'a', 'b', 'Interior'])
  app.set('visible', false)
  redraw()
  assert.deepEqual(fills, [])
  assert.ok(!strokes.some(([color]) => color === '#c74440'))
  assert.ok(!app.calls.some(([name]) => name === 'strokeText'))
  app.undo()
  redraw()
  assert.deepEqual(fills, [['#c74440', 0.65]])
  assertEditorSource(app.input, source)
})

test('Polygon group appearance follows its region name and line history while aliases retain independent controls', t => {
  const call = 'Polygon((-1,0),(1,0),(0,1))'
  const app = attributeApp(t, `c,a,b,r=${call}\ns=c\nfill=r`)
  app.open(1)
  app.color(3)
  app.set('thickness', '8')
  emit(app.field('color-boundary'), 'click')
  app.set('opacity', '70')
  app.open(2)
  assert.equal(app.field('title').textContent, 'Segment s')
  assert.equal(app.field('thickness').value, '2')
  assert.equal(app.field('colors').children[6].attributes['aria-pressed'], 'true')
  app.open(3)
  assert.equal(app.field('opacity').value, '20')
  app.edit(`d,a,b,r=${call}\ns=c\nfill=r`, { start: 0, end: 1 })
  app.edit(`d,a,b,r=${call}\ns=d\nfill=r`)
  app.open(1)
  assert.equal(app.field('thickness').value, '8')
  assert.equal(app.field('opacity').value, '70')
  app.edit(`d,a,b,r=Polygon(\ns=d\nfill=r`)
  assert.equal(app.button(1), undefined)
  app.edit(`d,a,b,r=${call}\ns=d\nfill=r`)
  app.open(1)
  assert.equal(app.field('colors').children[3].attributes['aria-pressed'], 'true')
  app.edit(`d,a,b,new=${call}\ns=d\nfill=r`, { start: 6, end: 7 })
  app.open(1)
  assert.equal(app.field('opacity').value, '70', 'renaming the region retains line appearance')
  app.edit('')
  app.edit(`n=1\nc,a,b,r=${call}`)
  app.open(2)
  assert.equal(app.field('thickness').value, '2', 'reusing a deleted region name starts with defaults')
  assert.equal(app.field('opacity').value, '20')
  assert.equal(app.field('colors').children[6].attributes['aria-pressed'], 'true')
})

test('Polygon edges and interior select their single source row, and deletion removes every output with undo support', t => {
  const source = 'c,a,b,r=Polygon((-1,0),(1,0),(0,1))\ns=c\nfill=r'
  const app = attributeApp(t, source)
  for (const row of [1, 3]) {
    emit(app.button(row), 'keydown', { key: 'ContextMenu' })
    emit(app.field('color-boundary'), 'click')
  }
  const ctx = app.canvas.getContext()
  const selected = () => app.elements['.editor-highlight-lines'].children.flatMap((row, index) =>
    row.classList.contains('is-selected') ? [index + 1] : [])
  ctx.isPointInPath = () => false
  ctx.isPointInStroke = () => true
  app.pointer('pointerdown', 500, 320)
  app.pointer('pointerup', 500, 320)
  assert.deepEqual(selected(), [2])
  ctx.isPointInPath = (_x, _y, rule) => rule === 'evenodd'
  ctx.isPointInStroke = () => false
  app.pointer('pointerdown', 500, 300)
  app.pointer('pointerup', 500, 300)
  assert.deepEqual(selected(), [3])
  ctx.isPointInPath = () => false
  app.pointer('pointerdown', 850, 520)
  app.pointer('pointerup', 850, 520)
  ctx.isPointInPath = (_x, _y, rule) => rule === 'evenodd'
  emit(app.button(1), 'click')
  app.pointer('pointerdown', 500, 300)
  app.pointer('pointerup', 500, 300)
  assert.deepEqual(selected(), [3])
  emit(app.button(1), 'click')
  emit(app.button(3), 'click')
  app.pointer('pointerdown', 500, 300)
  app.pointer('pointerup', 500, 300)
  assert.deepEqual(selected(), [1])
  emit(app.input.ownerDocument, 'keydown', { key: 'Delete' })
  assertEditorSource(app.input, 's=c\nfill=r')
  assert.equal(app.button(1), undefined)
  assert.equal(app.button(2), undefined)
  app.undo()
  assertEditorSource(app.input, source)
  assert.ok(app.button(1))
  assert.equal(app.button(3).attributes['aria-pressed'], 'false')
})

test('transparent polygon interiors pass clicks through while their edges remain selectable', t => {
  const app = attributeApp(t, 'p=Polygon((-2,-2),(2,-2),(0,2))\nq=p')
  const ctx = app.canvas.getContext()
  ctx.isPointInPath = (_x, _y, rule) => rule === 'evenodd'
  ctx.isPointInStroke = () => false
  const click = () => {
    app.pointer('pointerdown', 500, 300)
    app.pointer('pointerup', 500, 300)
    return app.elements['.editor-highlight-lines'].children.flatMap((row, index) =>
      row.classList.contains('is-selected') ? [index + 1] : [])
  }
  assert.deepEqual(click(), [], 'default unfilled interiors ignore clicks')
  app.open(1)
  emit(app.field('color-boundary'), 'click')
  assert.deepEqual(click(), [1], 'an unfilled alias lets clicks reach the filled polygon underneath')
  app.open(2)
  emit(app.field('color-boundary'), 'click')
  assert.deepEqual(click(), [2], 'a partially transparent visible fill is selectable')
  app.open(2)
  app.set('opacity', '0')
  assert.deepEqual(click(), [1], 'zero-opacity interiors ignore clicks')
  app.open(2)
  app.set('opacity', '20')
  emit(app.field('color-none'), 'click')
  assert.deepEqual(click(), [1], 'removing a fill makes the interior ignore clicks again')
  ctx.isPointInStroke = () => true
  assert.deepEqual(click(), [2], 'transparent polygon edges remain selectable')
})

test('Polygon result tags contain only area for standalone, inline, multiple-assigned, and aliased polygons', t => {
  const call = 'Polygon((0,0),(1,0),(0,2/3))'
  const app = pointApp(t, `${call}\np=${call}\nq=p\nitems=[p]\nextracted=items[0]\na,b,c,r=${call}`)
  const rows = app.elements['.editor-result-lines'].children
  for (const row of [1, 2, 3, 5, 6]) {
    const tag = rows[row - 1].children[0]
    assert.equal(tag.textContent, '0.33')
    assert.equal(tag.dataset.tooltip, String(1 / 3))
  }
  assert.equal(rows[3].children[0].textContent, '[0.33]')
})

test('Polygon area annotations follow vertex dragging, cancellation, and undo/redo', t => {
  const app = pointApp(t, 'A=Point()\nB=(4,0)\nC=(0,3)\nc,a,b,r=Polygon(A,B,C)')
  const area = () => app.elements['.editor-result-lines'].children[3].children[0].textContent
  assert.equal(area(), '6')
  app.drag(500, 560)
  assert.equal(area(), '4.5')
  app.drag(560, 620, 320, 'pointercancel')
  assert.equal(area(), '4.5')
  app.undo()
  assert.equal(area(), '6')
  app.undo(true)
  assert.equal(area(), '4.5')
})
