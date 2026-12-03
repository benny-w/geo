/* View gestures, persistent bounded history, axes controls, and construction interaction. */
import assert from 'node:assert/strict'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { test } from 'node:test'
import { pointApp, attributeApp, emit } from './helpers/app-fixture.mjs'
const zoom=(app,delta=-Math.log(2)/.001,x=500,y=320)=>emit(app.canvas,'wheel',{clientX:x,clientY:y,deltaY:delta,deltaMode:0})
const memoryStorage=()=>{
  const entries=new Map()
  return {getItem:key=>entries.get(key)??null,setItem:(key,value)=>entries.set(key,value)}
}
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} != ${expected}`)
const dot=app=>app.dots()[0]
const choose=(app,x,y=320)=>{app.pointer('pointerdown',x,y);app.pointer('pointerup',x,y)}

// Every history assertion observes visible geometry rather than internal snapshot fields.
test('each completed pan is one undo step and its view is preserved through source edits', t => {
  const app=pointApp(t,'A=(1,0)')
  assert.deepEqual(dot(app),[460,300])
  app.pointer('pointerdown',700,500)
  app.pointer('pointermove',730,500)
  app.pointer('pointermove',760,500)
  app.pointer('pointerup',760,500)
  assert.deepEqual(dot(app),[520,300])
  app.edit('A=(1,0)\nn=7')
  app.undo()
  assertEditorSource(app.input,'A=(1,0)')
  assert.deepEqual(dot(app),[520,300])
  app.undo()
  assert.deepEqual(dot(app),[460,300])
  app.undo(true)
  assert.deepEqual(dot(app),[520,300])
  app.undo(true)
  assertEditorSource(app.input,'A=(1,0)\nn=7')
})

test('one wheel burst is one undo step, including immediate undo and pointer-centered zoom', t => {
  const app=pointApp(t,'A=(1,0)')
  zoom(app,-Math.log(2)/.002,560)
  zoom(app,-Math.log(2)/.002,560)
  assert.deepEqual(dot(app),[460,300]) // The point under the pointer stays fixed.
  app.edit('A=(1,0)\nB=(0,0)')
  const before=app.dots()
  assert.deepEqual(before,[[460,300],[340,300]])
  app.undo()
  app.undo()
  assert.deepEqual(dot(app),[460,300])
  zoom(app)
  assert.deepEqual(dot(app),[520,300])
  app.undo() // Flushes the active wheel burst synchronously.
  assert.deepEqual(dot(app),[460,300])
  app.undo(true)
  assert.deepEqual(dot(app),[520,300])
})

test('separate wheel gestures finish after inactivity and remain separate undo steps', async t => {
  const app=pointApp(t,'A=(1,0)')
  zoom(app)
  await new Promise(resolve=>setTimeout(resolve,300))
  zoom(app)
  assert.deepEqual(dot(app),[640,300])
  app.undo()
  assert.deepEqual(dot(app),[520,300])
  app.undo()
  assert.deepEqual(dot(app),[460,300])
})

for (const finish of ['pointercancel','lostpointercapture']) test(`cancelled pans roll back without adding a history step (${finish})`, t => {
  const app=pointApp(t,'A=(1,0)')
  app.edit('A=(1,0)\nn=7')
  app.pointer('pointerdown',700,500)
  app.pointer('pointermove',760,500)
  assert.deepEqual(dot(app),[520,300])
  app.pointer(finish,760,500)
  assert.deepEqual(dot(app),[460,300])
  app.undo()
  assertEditorSource(app.input,'A=(1,0)')
})

test('object dragging and panning have independent undo entries with their own view state', t => {
  const app=pointApp(t,'A=(1,0)')
  app.drag(560,620)
  assertEditorSource(app.input,'A=(2,0)')
  app.pointer('pointerdown',700,500)
  app.pointer('pointermove',760,500)
  app.pointer('pointerup',760,500)
  assert.deepEqual(dot(app),[580,300])
  app.undo()
  assertEditorSource(app.input,'A=(2,0)')
  assert.deepEqual(dot(app),[520,300])
  app.undo()
  assertEditorSource(app.input,'A=(1,0)')
  assert.deepEqual(dot(app),[460,300])
})

for (const mode of ['line','polygon']) test(`wheel zoom during a ${mode} construction keeps its points in one construction undo step`, t => {
  const app=pointApp(t,'n=7')
  emit(app.tools[mode],'click')
  choose(app,500)
  zoom(app)
  choose(app,740)
  if(mode==='polygon'){choose(app,500,80);choose(app,500)}
  const completed=app.input.value
  assert.ok(completed.includes(mode==='line'?'Line(A, B)':'Polygon(A, B, C)'),completed)
  app.undo()
  assertEditorSource(app.input,'n=7')
  app.undo()
  assertEditorSource(app.input,'n=7')
  app.undo(true)
  app.undo(true)
  assertEditorSource(app.input,completed)
  assert.equal(app.errors.textContent,'')
})

test('axes start hidden and toggling is undoable while preserving geometry and disposal', t => {
  const app=pointApp(t,'A=(1,0)')
  app.dots()
  const ticks=()=>app.calls.filter(([name,text])=>name==='fillText'&&/^-?\d/.test(text))
  assert.equal(ticks().length,0)
  assert.equal(app.axesToggle.attributes['aria-pressed'],'false')
  emit(app.axesToggle,'click')
  assert.deepEqual(dot(app),[460,300])
  assert.ok(ticks().length>0)
  assert.equal(app.axesToggle.attributes['aria-pressed'],'true')
  app.undo()
  app.dots()
  assert.equal(ticks().length,0)
  assert.equal(app.axesToggle.attributes['aria-pressed'],'false')
  app.undo(true)
  app.dots()
  assert.ok(ticks().length>0)
  app.dispose()
  emit(app.axesToggle,'click')
  assert.equal(app.axesToggle.attributes['aria-pressed'],'true')
  assert.equal(app.browser.frames.size,0)
})

test('refresh restores undo/redo for edits, point drags, panning, zoom, axes, and full-precision Point inputs', t => {
  const storage=memoryStorage()
  let app=pointApp(t,'A=Point()',storage)
  app.drag(500,507,309)
  const dragged=app.dots()
  app.pointer('pointerdown',700,500)
  app.pointer('pointermove',760,500)
  app.pointer('pointerup',760,500)
  zoom(app)
  emit(app.axesToggle,'click')
  app.edit('A=Point()\nn=7')
  app.undo() // Preserve a redo entry across refresh too.
  const position=app.dots()
  emit(app.browser.window,'pagehide')
  app.dispose()
  app=pointApp(t,'',storage)
  assert.deepEqual(app.dots(),position)
  assert.equal(app.axesToggle.attributes['aria-pressed'],'true')
  app.undo(true)
  assertEditorSource(app.input,'A=Point()\nn=7')
  app.undo()
  app.undo() // axes
  assert.equal(app.axesToggle.attributes['aria-pressed'],'false')
  app.undo() // zoom
  near(dot(app)[0],dragged[0][0]+60)
  app.undo() // pan
  assert.deepEqual(app.dots(),dragged)
  app.undo() // Point drag
  assert.deepEqual(app.dots(),[[400,300]])
  app.dispose()
})

test('refresh retains a bounded recent history and new work discards the restored redo branch', t => {
  const storage=memoryStorage()
  let app=pointApp(t,'A=(0,0)',storage)
  for(let i=1;i<=30;i++)app.edit(`A=(${i},0)`)
  app.dispose()
  const raw=JSON.parse(storage.getItem('geometryapp.workspace'))
  assert.ok(raw.history.entries.length<=21)
  app=pointApp(t,'',storage)
  for(let i=0;i<30;i++)app.undo()
  assertEditorSource(app.input,'A=(10,0)')
  app.edit('A=(12,1)')
  app.undo(true)
  assertEditorSource(app.input,'A=(12,1)')
  app.dispose()
})

test('a refresh during an unfinished construction saves its committed document and view without orphaned points', t => {
  const storage=memoryStorage()
  let app=pointApp(t,'P=(1,0)',storage)
  emit(app.tools.line,'click')
  choose(app,500,200)
  zoom(app)
  emit(app.browser.window,'pagehide')
  app.dispose()
  app=pointApp(t,'',storage)
  assertEditorSource(app.input,'P=(1,0)')
  near(dot(app)[0],520)
  app.undo()
  assert.deepEqual(dot(app),[460,300])
  app.undo(true)
  assertEditorSource(app.input,'P=(1,0)')
  app.dispose()
})

test('history snapshots preserve appearance and branch choices alongside the view', t => {
  const storage=memoryStorage()
  let app=attributeApp(t,'A=(0,0)\ng=Graph("y=0")\nc=Circle(A,2)\nP=Intersect(g,c)',storage)
  app.open(4)
  app.color(3)
  app.pointer('pointerdown',700,500)
  app.pointer('pointermove',760,500)
  app.pointer('pointerup',760,500)
  const positions=app.dots()
  app.dispose()
  app=attributeApp(t,'',storage)
  assert.deepEqual(app.dots(),positions)
  app.undo() // pan
  app.open(4)
  assert.equal(app.field('colors').children[3].attributes['aria-pressed'],'true')
  app.undo() // color
  app.open(4)
  assert.equal(app.field('colors').children[6].attributes['aria-pressed'],'true')
  app.dispose()
})
