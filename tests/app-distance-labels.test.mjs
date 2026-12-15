/* Distance captions track midpoint geometry, viewport changes, visibility, and history. */
import assert from 'node:assert/strict'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { test } from 'node:test'
import { attributeApp, emit, enableMeasurementLabels } from './helpers/app-fixture.mjs'

const source='A=(0,0)\nB=(4,0)\nd=Distance(A,B)'
function labels(app) {
  const context=app.canvas.getContext('2d'), text=[]
  context.fillText=(label,x,y)=>text.push({label,x,y,color:context.fillStyle,font:context.font})
  app.browser.flush()
  return text.filter(item=>item.label.includes(' = ') || /^\d+\.\d{2}$/.test(item.label))
}
function center(label) { return label.x+label.label.length*7/2 }

for (const [expression,caption,anchor] of [
  ['Distance((0,0),(4,0))','4.00',[520,300]],
  ['d=Distance((0,0),(4,0))','4.00',[520,300]],
  ['d=Distance((4,3),Segment((0,0),(1,0)))','4.24',[550,210]],
  ['d=Distance((6,0),Circle((0,0),2))','4.00',[640,300]],
  ['d=Distance(Graph("y=2"),Graph("y=6"))','4.00',[400,60]],
  ['d=Distance(Graph("x=2"),Graph("y=3"))','0.00',[520,120]],
]) test(`Distance caption appears just above the measured gap midpoint (${expression})`, t => {
  enableMeasurementLabels(t)
  const app=attributeApp(t,expression)
  const [label]=labels(app)
  assert.equal(label.label,caption)
  assert.equal(center(label),anchor[0])
  assert.equal(label.y,anchor[1]-8)
  assert.equal(label.font,'14px "Geometry Labels", serif')
  assert.equal(label.color,'#333333')
  assert.ok(app.calls.some(([name,text])=>name==='strokeText' && text===caption))
})

test('distance labels update through point movement, cancellation, undo, invalid input, and recovery', t => {
  enableMeasurementLabels(t)
  const app=attributeApp(t,source)
  labels(app)
  app.drag(740,740,200)
  let [label]=labels(app)
  assert.equal(label.label,'4.47')
  assert.equal(center(label),520)
  assert.equal(label.y,232)
  app.undo()
  ;[label]=labels(app)
  assert.equal(label.label,'4.00')
  assert.equal(label.y,292)
  app.drag(740,740,200,'pointercancel')
  ;[label]=labels(app)
  assert.equal(label.label,'4.00')
  app.edit(source.replace('B=(4,0)','B=missing'))
  assert.deepEqual(labels(app),[])
  app.edit(source)
  assert.equal(labels(app)[0].label,'4.00')
})

test('world-space midpoints retain CSS-pixel label styling through pan, zoom, resize, and DPR changes', t => {
  enableMeasurementLabels(t)
  const app=attributeApp(t,source)
  labels(app)
  app.pointer('pointerdown',700,500)
  app.pointer('pointermove',760,500)
  app.pointer('pointerup',760,500)
  let [label]=labels(app)
  assert.equal(center(label),580)
  assert.equal(label.y,292)
  emit(app.canvas,'wheel',{clientX:500,clientY:320,deltaY:-Math.log(2)/.001,deltaMode:0})
  ;[label]=labels(app)
  assert.equal(center(label),760)
  assert.equal(label.y,292)
  app.canvas.rect={left:100,top:20,width:1000,height:500}
  emit(app.browser.window,'resize')
  ;[label]=labels(app)
  assert.equal(center(label),860)
  assert.equal(label.y,242)
  app.browser.window.devicePixelRatio=3
  emit(app.browser.queries.at(-1),'change')
  const after=labels(app)[0]
  assert.deepEqual(after,label)
  assert.equal(app.canvas.width,3000)
})

test('distance rows expose visibility, caption, and color controls and preserve numeric editor results', t => {
  enableMeasurementLabels(t)
  const app=attributeApp(t,source)
  labels(app)
  assert.ok(app.button(3))
  app.open(3)
  assert.equal(app.field('title').textContent,'Distance d')
  assert.equal(app.field('thickness-row').hidden,true)
  assert.equal(app.field('size-row').hidden,true)
  app.color(1)
  app.set('label','Gap','input')
  let [label]=labels(app)
  assert.equal(label.label,'Gap = 4.00')
  assert.equal(label.color,'#3565b0')
  assert.equal(app.elements['.editor-result-lines'].children[2].textContent,'≈ 4')
  app.set('label-visible',false)
  assert.deepEqual(labels(app),[])
  app.undo()
  assert.equal(labels(app)[0].label,'Gap = 4.00')
  emit(app.button(3),'click')
  assert.deepEqual(labels(app),[])
  app.undo()
  assert.equal(labels(app)[0].label,'Gap = 4.00')
})

test('labels stay within the canvas near edges and hide when their midpoint is offscreen', t => {
  enableMeasurementLabels(t)
  const app=attributeApp(t,'d=Distance((-6.5,4.8),(-6.5,4.9))')
  const [label]=labels(app)
  assert.equal(label.x,6)
  assert.equal(label.y,20)
  app.edit('d=Distance((100,0),(102,0))')
  assert.deepEqual(labels(app),[])
  app.edit('Circle((0,0),Distance((0,0),(2,0)))\nx=Distance((0,0),(2,0))+1')
  assert.deepEqual(labels(app),[])
})

test('distance labels and their appearance restore from the saved workspace', t => {
  enableMeasurementLabels(t)
  const entries=new Map(), storage={getItem:key=>entries.get(key)??null,setItem:(key,value)=>entries.set(key,value)}
  const app=attributeApp(t,source,storage)
  app.open(3)
  app.color(3)
  app.set('label','Saved gap','input')
  const before=labels(app)
  emit(app.browser.window,'pagehide')
  app.dispose()
  const restored=attributeApp(t,'',storage)
  assert.deepEqual(labels(restored),before)
  assertEditorSource(restored.input,source)
  restored.dispose()
})

test('angle and distance label defaults are independent and preserve explicit per-object choices', async t => {
  const {defaultSettings,updateSettings}=await import((await import('./helpers/load-source.mjs')).moduleUrl('src/settings/model.ts'))
  t.after(()=>updateSettings(defaultSettings()))
  const app=attributeApp(t,'A=(0,0)\nB=(4,0)\nC=(0,3)\nd=Distance(A,B)\na=Angle(B,A,C)')
  app.open(4);assert.equal(app.field('label-visible').checked,false)
  app.open(5);assert.equal(app.field('label-visible').checked,false)
  assert.deepEqual(labels(app),[])
  assert.ok(app.elements['.editor-result-lines'].children[3].textContent.includes('4'))
  app.set('label-visible',true)
  app.edit(`${app.input.value}e=Distance(A,C)\nb=Angle(A,B,C)`)
  app.open(5);assert.equal(app.field('label-visible').checked,true,'explicitly enabled angle stays visible')
  app.open(6);assert.equal(app.field('label-visible').checked,false)
  app.open(7);assert.equal(app.field('label-visible').checked,false)
  const next=defaultSettings();next.labels.measurement='show';updateSettings(next)
  app.open(4);assert.equal(app.field('label-visible').checked,true)
  app.open(7);assert.equal(app.field('label-visible').checked,false)
  assert.ok(labels(app).some(({label})=>label==='4.00'))
  next.labels.measurement='hide';next.labels.angle='show';updateSettings(next)
  app.open(4);assert.equal(app.field('label-visible').checked,false)
  app.open(7);assert.equal(app.field('label-visible').checked,true)
  next.labels.angle='hide';updateSettings(next)
  app.open(5);assert.equal(app.field('label-visible').checked,true,'explicitly enabled angle stays visible')
})
