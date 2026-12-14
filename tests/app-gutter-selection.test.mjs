/* Shift ranges select source rows; Command/Ctrl clicks toggle individual rows. */
import assert from 'node:assert/strict'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { test } from 'node:test'
import { emit, attributeApp } from './helpers/app-fixture.mjs'
const selected=app=>app.elements['.editor-highlight-lines'].children.flatMap((row,index)=>
  row.classList.contains('is-selected') ? [index+1] : [])
const gutter=(app,row,modifiers={})=>emit(app.elements['.editor-line-numbers'].children[row-1],'click',modifiers)
const background=(app,row,modifiers={})=>emit(app.elements['.editor-visibility-lines'].children[row-1],'click',modifiers)
const source='A=(0,0)\nn=7\n\nbad=missing\nB=(2,0)\ns=Slider(0,10)\nC=(4,0)'

test('gutter selection indicates where an offscreen point is without panning to it', t => {
  const app = attributeApp(t, 'A=(0,0)\nB=(20,0)')
  gutter(app, 2)
  assert.deepEqual(app.dots(), [[400, 300], [1600, 300]])
  assert.ok(app.calls.some(([kind, text, x, y]) => kind === 'fillText' && text === 'B' && x < 787 && y === 300))
  emit(app.button(2), 'click')
  assert.deepEqual(app.dots(), [[400, 300]])
  assert.ok(!app.calls.some(([kind, text]) => kind === 'fillText' && text === 'B'))
})

test('Shift-click selects the inclusive range, including numbers, blank lines, errors, hidden geometry, and sliders', t => {
  const app=attributeApp(t,source)
  emit(app.button(5),'click')
  gutter(app,1)
  gutter(app,6,{shiftKey:true})
  assert.deepEqual(selected(app),[1,2,3,4,5,6])
  assertEditorSource(app.input,source)
  assert.equal(app.elements['.editor-line-numbers'].children[3].attributes['aria-pressed'],'true')
  emit(app.input.ownerDocument,'keydown',{key:'Delete'})
  assertEditorSource(app.input,'C=(4,0)')
  app.undo()
  assertEditorSource(app.input,source)
  assert.equal(app.button(5).attributes['aria-pressed'],'false')
})

test('two Shift-clicks establish a range in either direction and repeated Shift-clicks retain the anchor', t => {
  const app=attributeApp(t,source)
  gutter(app,2,{shiftKey:true})
  assert.deepEqual(selected(app),[2])
  gutter(app,7,{shiftKey:true})
  assert.deepEqual(selected(app),[2,3,4,5,6,7])
  gutter(app,5,{shiftKey:true})
  assert.deepEqual(selected(app),[2,3,4,5])
  gutter(app,1,{shiftKey:true})
  assert.deepEqual(selected(app),[1,2])
  gutter(app,7)
  gutter(app,2,{shiftKey:true})
  assert.deepEqual(selected(app),[2,3,4,5,6,7])
})

for (const modifier of ['metaKey','ctrlKey']) test(`${modifier} toggles individual gutter rows without filling gaps`, t => {
  const app=attributeApp(t,source)
  gutter(app,1)
  gutter(app,7,{[modifier]:true})
  assert.deepEqual(selected(app),[1,7])
  background(app,2,{[modifier]:true})
  assert.deepEqual(selected(app),[1,2,7])
  gutter(app,7,{[modifier]:true})
  assert.deepEqual(selected(app),[1,2])
  gutter(app,1,{[modifier]:true})
  assert.deepEqual(selected(app),[2])
})

test('gutter backgrounds and line numbers share one range anchor; ordinary clicks replace the range', t => {
  const app=attributeApp(t,source)
  background(app,3)
  gutter(app,7,{shiftKey:true})
  assert.deepEqual(selected(app),[3,4,5,6,7])
  background(app,5,{shiftKey:true})
  assert.deepEqual(selected(app),[3,4,5])
  gutter(app,1)
  assert.deepEqual(selected(app),[1])
})

test('source edits and cleared/canvas selections reset the gutter range anchor', t => {
  const app=attributeApp(t,source)
  gutter(app,2)
  app.edit(`n=8\n${source}`)
  gutter(app,4,{shiftKey:true})
  assert.deepEqual(selected(app),[4])
  gutter(app,6,{shiftKey:true})
  assert.deepEqual(selected(app),[4,5,6])
  emit(app.panel,'pointerdown')
  gutter(app,3,{shiftKey:true})
  assert.deepEqual(selected(app),[3])
  for (const type of ['pointerdown','pointerup']) app.pointer(type,740,320)
  assert.deepEqual(selected(app),[8])
  gutter(app,5,{shiftKey:true})
  assert.deepEqual(selected(app),[5])
})

test('appearance controls safely skip non-geometric rows in a gutter range', t => {
  const app=attributeApp(t,source)
  gutter(app,1)
  gutter(app,5,{shiftKey:true})
  app.open(1)
  app.color(2)
  assert.deepEqual(selected(app),[1,2,3,4,5])
  assert.equal(app.button(1).style['--object-color'],app.button(5).style['--object-color'])
  assertEditorSource(app.input,source)
})
