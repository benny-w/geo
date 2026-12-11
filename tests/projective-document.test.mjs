import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const {createDocument}=await import(moduleUrl('src/document/model.ts'))
const {emptyWorkspace}=await import(moduleUrl('src/project-storage.ts'))
const {encodeWorkspace,decodeWorkspace}=await import(moduleUrl('src/workspace-storage.ts'))
const {copyDocument,preparePaste}=await import(moduleUrl('src/document/clipboard.ts'))
const {runProgram,evaluateProgramTrial,parseProgram}=await import(moduleUrl('src/language/program.ts'))
const {evaluateProgram}=await import(moduleUrl('src/language/program.ts'))
const {projectiveDistance,homogeneous,affine,pointClass}=await import(moduleUrl('src/geometry/projective.ts'))
const {abs,sub,c}=await import(moduleUrl('src/geometry/complex.ts'))
const {conditionsHold}=await import(moduleUrl('src/geometry/conditions.ts'))
const {buildDependencyGraph}=await import(moduleUrl('src/language/dependencies.ts'))
const {pointScreens}=await import(moduleUrl('src/canvas/rendering/projective-points.ts'))
const {drawPoint,tracePoint}=await import(moduleUrl('src/canvas/rendering/points.ts'))
const {hitTestRectangle}=await import(moduleUrl('src/canvas/rendering/hit-test.ts'))
const {framingPoints}=await import(moduleUrl('src/canvas/view-fitting.ts'))
const {configurationSignature}=await import(moduleUrl('src/geometry/configuration-equivalence.ts'))
const {asymptoteSource}=await import(moduleUrl('src/canvas/asymptote/source.ts'))
const {defaultAttributes}=await import(moduleUrl('src/presentation/attributes.ts'))
const {analyzeMovingPoints,getMovingPointDrivers}=await import(moduleUrl('src/language/moving-points.ts'))

const cp=(d,name='A')=>d.result.variables.get(name).point.cp
const close=(a,b)=>assert.ok(projectiveDistance(a,b)<1e-8)

test('casts and aliases share the original editable input without changing its domain or caches',()=>{
  const d=createDocument('A=Point()\nB=CP(A)\nC=B\nL=[B]\nD=L[0]')
  assert.deepEqual([...d.result.editablePoints],[[1,1],[2,1],[3,1]])
  assert.equal(d.result.pointInputs.size,1)
  assert.equal(d.result.variables.get('A').point.cp,undefined)
  const before=d.snapshot(),move=d.beginPointMove(3)
  assert.ok(move.move({x:1/3,y:2/3}));close(cp(d,'B'),homogeneous(1/3,2/3))
  assert.deepEqual(d.result.pointInputs.get(1),{x:1/3,y:2/3})
  move.cancel();assert.deepEqual(d.snapshot(),before)
  const nested=createDocument('A=Point()\nB=CP(CP(A))')
  assert.equal(nested.result.editablePoints.get(2),1)
  assert.equal(nested.beginPointMove(2).move({x:0,y:0,cp:homogeneous(c(0,1),0)}),false)
  assert.equal(nested.result.variables.get('A').point.cp,undefined)
})

test('CP constructors retain input precision through moves, rollback, restore, and explicit initializer edits',()=>{
  const d=createDocument('A=CP(1,2)\nB=CP(A)')
  close(cp(d),homogeneous(1,2))
  const before=d.snapshot(),move=d.beginPointMove(2)
  assert.ok(move.move({x:1/3,y:Math.PI}));const moved=d.snapshot()
  close(cp(d),homogeneous(1/3,Math.PI));assert.equal(d.source,before.source)
  move.cancel();assert.deepEqual(d.snapshot(),before)
  d.restore(moved);close(cp(d),homogeneous(1/3,Math.PI))
  d.updateSource('A=CP(5,6)\nB=CP(A)');close(cp(d),homogeneous(5,6))
  assert.equal(d.setPointLocked(1,true),true);assert.equal(d.beginPointMove(2),undefined)
  const ordinary=createDocument('A=Point()');ordinary.beginPointMove(1).move({x:7,y:8})
  ordinary.updateSource('A=CP(1,2)');close(cp(ordinary),homogeneous(1,2))
})

test('group translations retain CP initializers and fix infinity directions',()=>{
  const d=createDocument('A=CP(1,2)\nB=CP(1,0,0)\nl=Line(A,B)')
  const before=d.snapshot(),move=d.beginTranslation([3])
  assert.ok(move);assert.ok(move.move({x:2,y:-1}))
  close(cp(d),homogeneous(3,1));close(cp(d,'B'),homogeneous(1,0,0))
  assert.deepEqual(d.result.errors,[]);move.cancel();assert.deepEqual(d.snapshot(),before)
  const point=d.beginTranslation([1]);assert.ok(point.move({x:1/3,y:Math.PI}))
  close(cp(d),homogeneous(1+1/3,2+Math.PI))
})

test('CP restrictions pack four real coordinates and cross affine infinity',()=>{
  for(const target of ['CP(i,2)','CP(1,2,0)','CP(1,i,0)','CP(Complex(1,2),Complex(3,-1),0)']) {
    const r=runProgram(`A=CP()\nRestrict(A,A==${target})\ncheck=A==${target}`)
    assert.deepEqual(r.errors,[],target);assert.equal(conditionsHold(r.variables.get('check').residuals),true)
    assert.equal(r.pointInputs.size,1)
  }
  const ordinary=runProgram('A=Point()\nB=CP(A)\nRestrict(B,B.x==i)')
  assert.ok(ordinary.errors.some(e=>e.row===3));assert.equal(ordinary.pointInputs.get(1)?.cp,undefined)
})

test('complex points on real-empty and genuinely complex conics solve incidence with the existing core',()=>{
  for(const equation of ['x^2+y^2=-1','x^2+i*y^2=1']) {
    const r=runProgram(`q=CP(Graph("${equation}"))\nA=Point(q)\nRestrict(A,A.x==i)\ncheck=IsOn(A,q)`)
    assert.deepEqual(r.errors,[],equation);assert.equal(conditionsHold(r.variables.get('check').residuals),true)
    assert.ok(r.pointInputs.get(2).cp)
  }
})

test('square-root continuation follows a full complex loop and trial histories stay isolated',()=>{
  const lines=parseProgram('t=Slider(0,360)\nz=Complex(Cos(t),Sin(t))\nr=sqrt(z)')
  let history
  for(let degrees=0;degrees<=360;degrees+=10) {
    const r=evaluateProgramTrial(lines,new Map(),buildDependencyGraph(lines),new Map([[1,degrees]]),history)
    assert.deepEqual(r.errors,[]);const value=r.variables.get('r').complex
    assert.ok(abs(sub(value,c(Math.cos(degrees*Math.PI/360),Math.sin(degrees*Math.PI/360))))<1e-8)
    if(history)assert.notEqual(history,r.intersectionHistory)
    history=r.intersectionHistory
  }
})

test('roots used only inside accepted restrictions continue without publishing rejected trials',()=>{
  const lines=parseProgram('t=Slider(0,360)\nA=CP(1,0)\nr=sqrt(Complex(Cos(t),Sin(t)))\nRestrict(A,Distance(A,CP(0,0))==r && A.y==0)')
  let inputs=new Map(),history
  for(let degrees=0;degrees<=360;degrees+=15){
    const previous=history&&JSON.stringify([...history.pairs])
    const result=evaluateProgram(lines,inputs,undefined,undefined,new Map([[1,degrees]]),history)
    assert.deepEqual(result.errors,[],String(degrees))
    if(history)assert.equal(JSON.stringify([...history.pairs]),previous)
    const [x]=affine(result.variables.get('A').point.cp)
    assert.ok(abs(sub(x,c(Math.cos(degrees*Math.PI/360),Math.sin(degrees*Math.PI/360))))<1e-7,String(degrees))
    inputs=result.pointInputs;history=result.intersectionHistory
  }
})

test('complex inputs and branch histories round-trip projects and clipboard with remapped identities',()=>{
  const d=createDocument('A=CP(1,Complex(0,1))\nB=CP(1,0,0)\nr=sqrt(CP(-1))\na=CP(Graph("x^2+y^2=1"))\nb=CP(Graph("y=2"))\nP=Intersect(a,b,2)')
  const state=emptyWorkspace();state.document=d.snapshot()
  const restored=decodeWorkspace(encodeWorkspace(state)),copy=createDocument();copy.restore(restored.document)
  assert.deepEqual(copy.snapshot(),d.snapshot());close(cp(copy),cp(d))
  const {fragment}=copyDocument(d.snapshot(),d.result,new Set([1,2,3,6]))
  const paste=preparePaste(d.snapshot(),fragment);const pasted=createDocument();pasted.restore(paste.document)
  assert.deepEqual(pasted.result.errors,[])
  const name=paste.names.get('A');close(cp(pasted,name),cp(d))
  assert.ok([...pasted.snapshot().intersections.pairs.keys()].some(k=>k.includes('root')&&k.includes(paste.names.get('r'))))
  const corrupt=JSON.parse(encodeWorkspace(state));corrupt.document.named[0][1].cp=[{re:0,im:0},{re:0,im:0},{re:0,im:0}]
  assert.throws(()=>decodeWorkspace(JSON.stringify(corrupt)))
  const restricted=createDocument('A=CP(1,0)\nRestrict(A,Distance(A,CP(0,0))==CP(1))')
  const copied=copyDocument(restricted.snapshot(),restricted.result,new Set([1])).fragment
  const remapped=preparePaste(restricted.snapshot(),copied)
  assert.ok([...remapped.document.intersections.pairs.keys()].some(key=>key.includes('restriction:4/')))
})

test('infinity markers share paired paths, rotated viewport picking, direction dragging, and rollback',()=>{
  const d=createDocument('A=CP(1,0,0)'),p=d.result.variables.get('A').point
  const view={center:{x:12,y:-7},scale:90,width:800,height:600,rotation:Math.PI/3}
  const screens=pointScreens(p,view)
  assert.equal(screens.length,2)
  assert.ok(Math.abs(screens[0].x+screens[1].x-800)<1e-9)
  assert.ok(Math.abs(screens[0].y+screens[1].y-600)<1e-9)
  for(const s of screens)assert.deepEqual(hitTestRectangle(view,[{kind:'point',point:p}],{left:s.x-3,right:s.x+3,top:s.y-3,bottom:s.y+3}),[0])
  assert.equal(framingPoints([{equation:{kind:'point',point:p}}]).length,0)
  const calls=[],ctx=new Proxy({}, {get:(_t,key)=>(...args)=>calls.push([key,...args]),set:()=>true})
  drawPoint(ctx,view,p,true);assert.equal(calls.filter(([name])=>name==='stroke').length,2)
  tracePoint(ctx,view,p,12);assert.equal(calls.filter(([name])=>name==='arc').length,2)
  const before=d.snapshot(),move=d.beginPointMove(1);assert.equal(move.constrained,true)
  assert.ok(move.move({x:1,y:2}));assert.equal(pointClass(cp(d)),'infinite');close(cp(d),homogeneous(1,2,0))
  move.cancel();assert.deepEqual(d.snapshot(),before)
})

test('nonreal points have inspection values and no drawing, fitting, or pointer proxies',()=>{
  const d=createDocument('A=CP(1,Complex(0,1))\nB=CP(1,0,0)')
  assert.deepEqual(d.result.graphs.map(g=>g.name),['B'])
  assert.equal(d.beginPointMove(1),undefined)
  assert.deepEqual(pointScreens(d.result.variables.get('A').point,{center:{x:0,y:0},scale:60,width:800,height:600}),[])
  assert.notDeepEqual(configurationSignature([d.result.variables.get('A').point],{countTranslations:true}),configurationSignature([{x:1,y:0,cp:homogeneous(1,0)}],{countTranslations:true}))
})

test('configuration discovery searches complex components without mutating the live document',async()=>{
  const d=createDocument('A=CP()'),before=d.snapshot()
  const candidates=await d.configurations('A.x==i\nA.y==2',{limit:1,countTranslations:true,countRotations:true})
  assert.equal(candidates.length,1);assert.deepEqual(d.snapshot(),before)
  d.restore(candidates[0]);const [x,y]=affine(cp(d));assert.ok(abs(sub(x,c(0,1)))<1e-7);assert.ok(abs(sub(y,2))<1e-7)
})

test('CP drawing exports paired infinity chevrons and no false point coordinate',()=>{
  const d=createDocument('P=CP(1,0,0)\nQ=CP(1,2)\nN=CP(1,i)'),view={center:{x:0,y:0},scale:50,width:800,height:600}
  const ctx={font:'14px serif',textAlign:'left',textBaseline:'alphabetic',save(){},restore(){},measureText(text){return {width:text.length*7,actualBoundingBoxLeft:0,actualBoundingBoxRight:text.length*7,actualBoundingBoxAscent:10,actualBoundingBoxDescent:3}}}
  const objects=d.result.graphs.map(g=>({...g,attributes:{...defaultAttributes,labelVisible:true}}))
  const source=asymptoteSource(ctx,{view,objects},{unitSizeCm:1,fontSizePt:12,labelSizes:{},automatic:false})
  assert.equal((source.match(/Opposite-edge infinity marker/g)??[]).length,2)
  assert.doesNotMatch(source,/pair P\s*=|pair N\s*=|NaN|Infinity/)
  assert.match(source,/P at infinity/)
})

test('degree analysis preserves CP casts, constructors, squared metrics, and complex conic drivers',()=>{
  const source='q=CP(Graph("x^2+y^2=-1"))\nP=Point(q)\nA=CP(P)\nB=CP(A.x,i)\nd=DistanceSquared(A,B)'
  const result=runProgram(source)
  assert.deepEqual(result.errors,[])
  const drivers=getMovingPointDrivers(source,result)
  assert.equal(drivers.length,1);assert.equal(drivers[0].baseDegree,2)
  const analysis=analyzeMovingPoints(source,result,2,2)
  for(const name of ['A','B','d'])assert.notEqual(analysis.entries.find(e=>e.name===name).status,'unsupported')
})
