/* Tangency across all ten input families, selectors, and retained branch history. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { apolloniusCircles } = await import(moduleUrl('src/geometry/apollonius.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { toolbarButtons } = await import(moduleUrl('src/settings/toolbar.ts'))
const circle = (x,y,radius) => ({kind:'circle',center:{x,y},radius})
const line = (a,b,c) => ({kind:'line',line:{a,b,c}})
const near = (a,b,eps=1e-7) => assert.ok(Math.abs(a-b)<=eps*Math.max(1,Math.abs(a),Math.abs(b)),`${a} != ${b}`)
function verify(objects, found) {
  assert.ok(found && found.length)
  for (const {center:p,radius:r,curve} of found) {
    assert.ok(r>0 && Number.isFinite(r))
    assert.equal(curve.parameterization.kind,'conic')
    for (const o of objects) {
      if(o.kind==='line') near(Math.abs(o.line.a*p.x+o.line.b*p.y-o.line.c)/Math.hypot(o.line.a,o.line.b),r)
      else {
        const d=Math.hypot(p.x-o.center.x,p.y-o.center.y)
        near(Math.min(Math.abs(d-r-o.radius),Math.abs(d-Math.abs(r-o.radius))),0)
      }
    }
  }
}
test('all ten point/line/circle combinations find the prescribed unit solution', () => {
  for(let points=0;points<=3;points++) for(let lines=0;lines<=3-points;lines++) {
    const objects=Array.from({length:3},(_,i)=>{
      const angle=(i*2+0.2)*Math.PI/3,x=Math.cos(angle),y=Math.sin(angle)
      return i<points ? circle(x,y,0) : i<points+lines ? line(x,y,1) : circle(2*x,2*y,1)
    })
    const found=apolloniusCircles(objects)
    verify(objects,found)
    assert.ok(found.some(o=>Math.hypot(o.center.x,o.center.y)<1e-8 && Math.abs(o.radius-1)<1e-8),`${points} points, ${lines} lines`)
  }
})
test('three points have a circumcircle; three lines have an incircle and three excircles', () => {
  const ppp=[circle(0,0,0),circle(4,0,0),circle(0,3,0)]
  const found=apolloniusCircles(ppp);verify(ppp,found);assert.equal(found.length,1)
  near(found[0].center.x,2);near(found[0].center.y,1.5);near(found[0].radius,2.5)
  const lll=[line(1,0,0),line(0,1,0),line(3,4,12)]
  const four=apolloniusCircles(lll);verify(lll,four);assert.equal(four.length,4);near(four[0].radius,1)
})
test('three separated circles have eight distinct tangent circles, including internal tangencies', () => {
  const inputs=[circle(0,0,1),circle(6,0,1),circle(3,5,1)]
  const found=apolloniusCircles(inputs);verify(inputs,found);assert.equal(found.length,8)
})
test('parallel lines, collinear centers, empty results, infinite families, and scale changes', () => {
  for(const objects of [[line(0,1,0),line(0,1,2),circle(0,1,0)],
    [circle(-4,0,1),circle(0,0,1),circle(4,0,1)]]) verify(objects,apolloniusCircles(objects))
  assert.deepEqual(apolloniusCircles([circle(0,0,0),circle(1,0,0),circle(2,0,0)]),[])
  assert.deepEqual(apolloniusCircles([line(0,1,0),line(0,1,1),line(0,1,3)]),[])
  assert.equal(apolloniusCircles([circle(0,0,1),circle(0,0,1),circle(0,0,1)]),null)
  assert.equal(apolloniusCircles([line(0,1,0),line(0,1,2),line(0,1,2)]),null)
  for(const scale of [1e-6,1e6]) {
    const inputs=[circle(0,0,scale),circle(6*scale,0,scale),circle(3*scale,5*scale,scale)]
    const found=apolloniusCircles(inputs);verify(inputs,found);assert.equal(found.length,8)
  }
})
test('typed list and selector share ordering; aliases/reversed arguments share history; inputs reject unsupported curves', () => {
  const source='A=(0,0)\na=Circle(A,1)\nb=Circle((6,0),1)\nc=Circle((3,5),1)\nall=ApolloniusList(a,b,c)\nalias=a\nrev=ApolloniusList(c,b,alias)\ns=Apollonius(a,b,c,3)\nfirst=Apollonius(a,b,c)'
  const document=createDocument(source)
  assert.deepEqual(document.result.errors,[])
  const vars=document.result.variables, all=vars.get('all').items
  assert.equal(all.length,8)
  assert.deepEqual(vars.get('rev').items,all)
  assert.equal(vars.get('s'),all[2]);assert.equal(vars.get('first'),all[0])
  assert.equal(toolbarButtons.some(b=>b.command==='ApolloniusList'),false)
  assert.equal(toolbarButtons.some(b=>b.command==='Apollonius'),true)
  for(const expression of ['Apollonius(a,b,c,0)','Apollonius(a,b,c,9)','Apollonius(a,b,c,1.5)',
    'ApolloniusList(Segment((0,0),(1,0)),b,c)','ApolloniusList(Graph("x^2+2y^2=1"),b,c)']) {
    const result=runProgram(source+'\nbad='+expression+'\nindependent=42')
    assert.equal(result.errors.length,1,expression)
    assert.equal(result.variables.get('independent').value,42)
  }
})
test('eight branches keep minimum-motion order and survive rollback and snapshots', () => {
  const document=createDocument('P=(0,0)\na=Circle(P,1)\nb=Circle((6,0),1)\nc=Circle((3,5),1)\ns=ApolloniusList(a,b,c)')
  const before=document.snapshot(), initial=document.result.variables.get('s').items
  const drag=document.beginPointMove(1)
  assert.ok(drag.move({x:0.01,y:0.02}))
  const moved=document.result.variables.get('s').items
  assert.equal(moved.length,8)
  for(let i=0;i<8;i++) assert.ok(Math.hypot(moved[i].parameterization.focus.x-initial[i].parameterization.focus.x,
    moved[i].parameterization.focus.y-initial[i].parameterization.focus.y)<0.1)
  const after=document.snapshot(),restored=createDocument();restored.restore(after)
  assert.deepEqual(restored.snapshot(),after)
  drag.cancel();assert.deepEqual(document.snapshot(),before)
})

test('circle matching accounts for radius and retains missing branches for recovery', async () => {
  const { trackIntersections } = await import(moduleUrl('src/geometry/intersection-tracking.ts'))
  const { circleWithRadius } = await import(moduleUrl('src/geometry/circles.ts'))
  const a=circleWithRadius({x:0,y:0},1),b=circleWithRadius({x:3,y:0},1)
  const points=Array.from({length:8},(_,i)=>({x:0,y:0,radius:i+1}))
  const first=trackIntersections(a,b,points,undefined,8)
  const swapped=trackIntersections(a,b,[...points].reverse(),first.track,8)
  assert.deepEqual(swapped.points.map(p=>p.radius),points.map(p=>p.radius))
  const hidden=trackIntersections(a,b,[],swapped.track,8)
  assert.ok(hidden.track.branches.every(b=>!b.visible))
  const recovered=trackIntersections(a,b,[...points].reverse(),hidden.track,8)
  assert.deepEqual(recovered.points.map(p=>p.radius),points.map(p=>p.radius))
})

test('workspace encoding preserves circle radii in branch history and rejects invalid saved radii', async () => {
  const { encodeWorkspace,decodeWorkspace }=await import(moduleUrl('src/workspace-storage.ts'))
  const { createAttributeStore }=await import(moduleUrl('src/presentation/attribute-store.ts'))
  const doc=createDocument('a=Circle((0,0),1)\nb=Circle((6,0),1)\nc=Circle((3,5),1)\ns=ApolloniusList(a,b,c)')
  const state={document:doc.snapshot(),attributes:createAttributeStore().snapshot(),
    view:{center:{x:0,y:0},scale:60},axesVisible:true,sliderPositions:new Map()}
  const raw=encodeWorkspace(state),restored=decodeWorkspace(raw)
  assert.deepEqual(restored.document.intersections,state.document.intersections)
  const bad=JSON.parse(raw)
  // Locate the history independent of the workspace envelope's version fields.
  const corrupt=value=>{if(!value||typeof value!=='object')return false;if('radius' in value){value.radius=-1;return true}return Object.values(value).some(corrupt)}
  assert.ok(corrupt(bad))
  assert.throws(()=>decodeWorkspace(JSON.stringify(bad)))
})
