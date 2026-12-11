import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const C=await import(moduleUrl('src/geometry/complex.ts'))
const P=await import(moduleUrl('src/geometry/projective.ts'))
const {projectiveIntersections}=await import(moduleUrl('src/geometry/projective-intersections.ts'))
const {cpCurveValue}=await import(moduleUrl('src/language/projective-values.ts'))
const {runProgram,evaluateProgram,parseProgram}=await import(moduleUrl('src/language/program.ts'))
const {conditionsHold}=await import(moduleUrl('src/geometry/conditions.ts'))
const {formatValue}=await import(moduleUrl('src/utils/format-value.ts'))

const near=(a,b,epsilon=1e-8)=>assert.ok(C.abs(C.sub(a,b))<epsilon,`${JSON.stringify(a)} != ${JSON.stringify(b)}`)
function program(source){const result=runProgram(source);assert.deepEqual(result.errors,[],source);return result}
const scalar=(r,name)=>r.variables.get(name).complex??C.c(r.variables.get(name).value)
const cp=(r,name)=>P.lift(r.variables.get(name).point)
const holds=(r,name)=>conditionsHold(r.variables.get(name).residuals)

test('complex arithmetic, stable roots, casts, coordinates, and sticky real results',()=>{
  const r=program('a=Complex(2,3)\nb=a^2\nc=i*i\nd=sqrt(CP(-4))\ne=CP(2)+1\nA=CP(1,i)\nx0=A.x\nre0=x0.re\nitems=[CP(1),2]\nk=items[1]+1')
  near(scalar(r,'b'),C.c(-5,12));near(scalar(r,'c'),-1);near(scalar(r,'d'),C.c(0,2));near(scalar(r,'k'),3)
  for(const name of ['c','e','x0','re0','k'])assert.ok(r.variables.get(name).complex,name)
  assert.equal(r.variables.get('items').items[1].complex.re,2)
  assert.match(formatValue(r.variables.get('A')),/nonreal/)
  assert.equal(runProgram('a=sqrt(-1)').errors.length,1)
  near(C.div(C.c(1e300,1e300),C.c(1e300,-1e300)),C.c(0,1))
  assert.equal(C.sqrt(1e308).re,1e154)
})

test('user-defined i, failed definitions, and dependency changes retain their meanings',()=>{
  const r=program('i=3\na=i^2\nA=CP(1,i)')
  assert.equal(r.variables.get('a').value,9);assert.equal(r.variables.get('a').complex,undefined)
  near(P.affine(cp(r,'A'))[1],3);assert.equal(r.editablePoints.has(3),false)
  const lines=parseProgram('i=Slider(0,10)\nA=CP(1,i)')
  const first=evaluateProgram(lines)
  const next=evaluateProgram(lines,first.pointInputs,undefined,undefined,new Map([[1,7]]))
  near(P.affine(cp(next,'A'))[1],7)
  assert.deepEqual(runProgram('i=missing\na=i+1').errors.map(e=>e.row),[1,2])
})

test('homogeneous points reject zero and respect independent scale and phase',()=>{
  const r=program('A=CP(1,2,0)\nB=CP(i,2i,0)\neq=A==B\nx0=A.X\nz0=A.Z')
  assert.equal(holds(r,'eq'),true);assert.equal(P.pointClass(cp(r,'A')),'infinite')
  assert.equal(runProgram('A=CP(0,0,0)').errors.length,1)
  assert.equal(runProgram('A=CP(1,0,0)\nx0=A.x').errors[0].row,2)
  assert.equal(P.pointClass(P.homogeneous(1,0,1e-100)),'finite')
  const huge=program('A=CP(1,0,1e-320)')
  assert.equal(P.pointClass(cp(huge,'A')),'finite');assert.equal(huge.graphs.length,0)
  const line=cpCurveValue({kind:'line',coefficients:[C.c(0,1),C.c(0,2),C.c(0,3)]})
  assert.ok(line.projective.coefficients.every(z=>z.im===0))
})

test('CP line and conic intersections include infinity, nonreal roots, and tangency multiplicities',()=>{
  const r=program('a=CP(Graph("y=0"))\nb=CP(Graph("y=1"))\np=Intersect(a,b)\nc=CP(Graph("x^2+y^2=1"))\nd=CP(Graph("y=2"))\nroots=IntersectList(c,d)\nt=CP(Graph("y=1"))\ndouble=IntersectList(c,t)')
  assert.equal(P.pointClass(cp(r,'p')),'infinite')
  const roots=r.variables.get('roots').items.map(v=>v.point.cp)
  assert.equal(roots.length,2);roots.forEach(p=>assert.equal(P.pointClass(p),'nonreal'))
  const double=r.variables.get('double').items
  assert.equal(double.length,2);assert.ok(P.projectiveDistance(double[0].point.cp,double[1].point.cp)<1e-12)
  assert.equal(runProgram('a=Graph("y=0")\nb=Graph("y=1")\nroots=IntersectList(a,b)').variables.get('roots').items.length,0)
})

test('circle intersections include circular points and residual subtraction preserves multiplicities',()=>{
  const r=program('a=CP(Graph("x^2+y^2=1"))\nb=CP(Graph("(x-1)^2+y^2=1"))\nall=IntersectList(a,b)\nresidual=ResidualIntersectList(a,b)\nc=CP(Graph("x^2+y^2=4"))\nconcentric=ResidualIntersectList(a,c)')
  assert.equal(r.variables.get('all').items.length,4);assert.equal(r.variables.get('residual').items.length,2)
  assert.ok(r.variables.get('residual').items.every(v=>P.pointClass(v.point.cp)==='finite'))
  assert.equal(r.variables.get('concentric').items.length,2)
  assert.ok(r.variables.get('concentric').items.every(v=>P.circularPoints.some(p=>P.projectiveDistance(p,v.point.cp)<1e-12)))
})

test('general complex and degenerate conics satisfy both equations for all four branches',()=>{
  const r=program('a=Graph("x^2+i*y^2=1")\nb=CP(Graph("x*y=2"))\nroots=IntersectList(a,b)')
  const a=r.variables.get('a').projective,b=r.variables.get('b').projective
  const points=r.variables.get('roots').items.map(v=>v.point.cp)
  assert.equal(points.length,4)
  points.forEach(p=>{near(P.evaluateConic(a.coefficients,p),0,1e-6);near(P.evaluateConic(b.coefficients,p),0,1e-6)})
  const degenerate=program('a=CP(Graph("x*y=0"))\nb=CP(Graph("x^2+y^2=1"))\nroots=IntersectList(a,b)')
  assert.equal(degenerate.variables.get('roots').items.length,4)
})

test('bilinear squared distance supports isotropic vectors and branched lengths',()=>{
  const r=program('A=CP(0,0)\nB=CP(1,i)\nsq=DistanceSquared(A,B)\nlength=Distance(A,B)\nC=CP(i,0)\nd=Distance(A,C)\ncheck=d^2==DistanceSquared(A,C)')
  near(scalar(r,'sq'),0);near(scalar(r,'length'),0);near(scalar(r,'d'),C.c(0,1));assert.equal(holds(r,'check'),true)
  assert.match(runProgram('u=UnitVector(CP(1,i))').errors[0].message,/zero/)
})

test('directed angle classes add algebraically modulo 180 and exclude isotropic arms',()=>{
  const r=program('O=CP(0,0)\nA=CP(1,0)\nB=CP(1,Complex(0,0.3))\nC=CP(2,1)\na=DirectedAngle(A,O,B)\nb=DirectedAngle(B,O,C)\nc=DirectedAngle(A,O,C)\neq=a+b==c\nreverse=-a==DirectedAngle(B,O,A)\nperiod=a+180==a\nhalf=c/2\ncheckHalf=half+half==c\ndouble=2*c==c+c')
  for(const name of ['eq','reverse','period','checkHalf','double'])assert.equal(holds(r,name),true,name)
  assert.equal(runProgram('a=DirectedAngle(CP(1,i),CP(0,0),CP(1,0))').errors.length,1)
  assert.equal(runProgram('a=Tan(DirectedAngle(CP(1,0),CP(0,0),CP(0,1)))').errors.length,1)
})

test('real inequalities remain real and complex equality packs both components',()=>{
  const r=program('eq=Complex(1,2)==Complex(1,3)\na=CP(1)<2\nb=CP(1)>2')
  assert.equal(holds(r,'eq'),false);assert.equal(r.variables.get('eq').residuals.length,2)
  assert.equal(holds(r,'a'),true);assert.equal(holds(r,'b'),false)
  assert.equal(runProgram('eq=i<1').errors.length,1)
  assert.equal(runProgram('eq=Complex(1,0.0000000000001)<2').errors.length,1)
  assert.equal(P.pointClass(P.homogeneous(1,C.c(0,1e-12))),'nonreal')
})

test('complex graph coefficients and finite real conic classification share drawing geometry',()=>{
  const r=program('a=Graph("i*(x^2+y^2)=i")\nb=Graph("x^2+y^2=CP(-1)")\nc=Graph("x+i*y=1")')
  assert.equal(r.variables.get('a').parameterization.kind,'conic')
  assert.equal(r.variables.get('b').parameterization.kind,'empty')
  assert.deepEqual(r.graphs.map(g=>g.name),['a','b'])
  assert.equal(runProgram('a=Graph("x^2+y^2=sqrt(-1)")').errors.length,1)
})

test('intersection histories retain algebraic branches through real/nonreal transitions without trial publication',()=>{
  const lines=parseProgram('k=Slider(-2,2)\na=CP(Graph("x^2+y^2=1"))\nb=CP(Graph("y=k"))\nroots=IntersectList(a,b)')
  const first=evaluateProgram(lines,undefined,undefined,undefined,new Map([[1,0]]))
  const saved=JSON.stringify([...first.intersectionHistory.pairs])
  const complex=evaluateProgram(lines,undefined,undefined,undefined,new Map([[1,2]]),first.intersectionHistory)
  assert.equal(complex.variables.get('roots').items.length,2)
  assert.equal(complex.graphs.filter(g=>g.equation.kind==='point').length,0)
  assert.equal(JSON.stringify([...first.intersectionHistory.pairs]),saved)
  const back=evaluateProgram(lines,undefined,undefined,undefined,new Map([[1,0]]),complex.intersectionHistory)
  assert.equal(back.variables.get('roots').items.length,2)
})
