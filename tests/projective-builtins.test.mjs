import assert from 'node:assert/strict'
import { test } from 'node:test'
import {moduleUrl} from './helpers/load-source.mjs'
const {runProgram}=await import(moduleUrl('src/language/program.ts'))
const {canonicalFunctionNames}=await import(moduleUrl('src/language/builtins.ts'))
const {triangleCenterFunctions}=await import(moduleUrl('src/language/builtins/triangle-centers.ts'))
const base='A=CP(0,0)\nB=CP(4,0)\nC=CP(1,3)\nD=CP(2,1)\nU=CP(1,0)\nV=CP(2,0)\nW=CP(3,0)\nl=Line(A,B)\nm=Line(A,C)\nn=Line(B,C)\nc=Circle(A,2)\nd=Circle(B,1)\ne=Circle(C,1)\nt=Triangle(A,B,C)\ns=Segment(A,B)\narc=Arc(A,B,C)'
const samples={
 CP:'CP(1,i)',Complex:'Complex(1,2)',sqrt:'sqrt(CP(-1))',abs:'abs(CP(-1))',Point:'Point(c)',Slider:'Slider(CP(0),CP(10))',Graph:'Graph("x^2+i*y^2=1")',Trace:'Trace(A)',Restrict:'Restrict(A,A.x==0)',
 Distance:'Distance(A,B)',DistanceSquared:'DistanceSquared(A,B)',Line:'Line(A,B)',Segment:'Segment(A,B)',Ray:'Ray(A,B)',ParallelLine:'ParallelLine(A,n)',PerpendicularLine:'PerpendicularLine(A,n)',PerpendicularBisector:'PerpendicularBisector(A,B)',Foot:'Foot(A,n)',Midpoint:'Midpoint(A,B)',Center:'Center(t)',Angle:'Angle(B,A,C)',DirectedAngle:'DirectedAngle(B,A,C)',AngleBisector:'AngleBisector(B,A,C)',ExternalAngleBisector:'ExternalAngleBisector(B,A,C)',
 Circle:'Circle(A,B)',Circumcircle:'Circumcircle(A,B,C)',Conic:'Conic(A,B,C,D,CP(3,2))',Ellipse:'Ellipse(A,B,C)',Hyperbola:'Hyperbola(A,B,C)',Parabola:'Parabola(C,l)',Radius:'Radius(c)',Diameter:'Diameter(c)',Arc:'Arc(A,B,C)',MinorArc:'MinorArc(A,B,C)',MajorArc:'MajorArc(A,B,C)',ComplementArc:'ComplementArc(A,B,C)',ArcMidpoint:'ArcMidpoint(arc)',MinorArcMidpoint:'MinorArcMidpoint(arc)',MajorArcMidpoint:'MajorArcMidpoint(arc)',ComplementArcMidpoint:'ComplementArcMidpoint(arc)',ArcLength:'ArcLength(arc)',SectorArea:'SectorArea(arc)',
 Focus:'Focus(c)',FocusList:'FocusList(c)',Inradius:'Inradius(t)',Circumradius:'Circumradius(t)',Incircle:'Incircle(t)',Excircle:'Excircle(t,A)',Excenter:'Excenter(t,A)',BrocardPoint:'BrocardPoint(t)',FermatPoint:'FermatPoint(t)',IdentifyCenter:'IdentifyCenter(Centroid(t),t)',TriangleCenter:'TriangleCenter(t,30)',
 Apollonius:'Apollonius(A,B,C)',ApolloniusList:'ApolloniusList(A,B,C)',Intersect:'Intersect(c,l)',IntersectList:'IntersectList(c,l)',ResidualIntersectList:'ResidualIntersectList(c,d)',Tangent:'Tangent(B,c)',TangentList:'TangentList(B,c)',ExternalTangent:'ExternalTangent(c,d)',ExternalTangentList:'ExternalTangentList(c,d)',InternalTangent:'InternalTangent(c,d)',InternalTangentList:'InternalTangentList(c,d)',Polar:'Polar(A,c)',RadicalAxis:'RadicalAxis(c,d)',RadicalCenter:'RadicalCenter(c,d,e)',Exsimilicenter:'Exsimilicenter(c,d)',Insimilicenter:'Insimilicenter(c,d)',
 UnitVector:'UnitVector(B)',PerpendicularVector:'PerpendicularVector(B)',Dot:'Dot(B,C)',Cross:'Cross(B,C)',Length:'Length(B)',Slope:'Slope(n)',ClosestPoint:'ClosestPoint(D,c)',AffineRatio:'AffineRatio(A,U,V)',CrossRatio:'CrossRatio(A,U,V,W)',RatioPoint:'RatioPoint(A,B,CP(0.3))',HarmonicConjugate:'HarmonicConjugate(A,B,U)',
 Polygon:'Polygon(A,B,C)',Triangle:'Triangle(A,B,C)',Region:'Region(A,B,C)',RegularPolygon:'RegularPolygon(A,B,3)',RegularPolygonByCenter:'RegularPolygonByCenter(A,B,3)',Vertex:'Vertex(t,2)',Side:'Side(t,2)',Area:'Area(t)',SignedArea:'SignedArea(t)',Perimeter:'Perimeter(t)',Semiperimeter:'Semiperimeter(t)',InteriorAngles:'InteriorAngles(t)',IsConvex:'IsConvex(t)',
 Reflect:'Reflect(D,l)',Rotate:'Rotate(D,CP(30),A)',Translate:'Translate(D,C)',Invert:'Invert(D,c)',NegativeInvert:'NegativeInvert(D,A,CP(2))',InversionImage:'InversionImage(D,A,CP(2))',IsogonalConjugate:'IsogonalConjugate(D,t)',
 IsOn:'IsOn(A,l)',IsContained:'IsContained(D,t)',IsCoincident:'IsCoincident(A,B)',IsSeparated:'IsSeparated(C,CP(0,-1),l)',IsIntersecting:'IsIntersecting(s,Segment(C,A))',IsPerpendicular:'IsPerpendicular(l,m)',IsTangent:'IsTangent(c,l)',IsDistinct:'IsDistinct(A,B,C)',IsParallel:'IsParallel(l,m)',IsCollinear:'IsCollinear(A,U,V)',IsCyclic:'IsCyclic(A,B,C,D)',IsConcurrent:'IsConcurrent(l,m,n)',
}
test('every registered builtin and every named center has an exercised CP overload or explicit real domain',()=>{
 for(const name of canonicalFunctionNames){
  if(triangleCenterFunctions[name]?.centerIndex!==undefined)samples[name]=`${name}(t)`
  if(/^(?:Arc)?(?:Sin|Cos|Tan|Sec|Csc|Cot)h?$/i.test(name))samples[name]=`${name}(CP(0.3))`
  assert.ok(samples[name],`Missing CP audit for ${name}`)
  const source=base+'\n'+(name==='Restrict'?samples[name]:'answer='+samples[name]),r=runProgram(source)
  assert.deepEqual(r.errors,[],`${name}: ${samples[name]}`)
  if(name!=='Restrict')assert.ok(r.variables.has('answer'),name)
 }
})

const {affine,homogeneous,projectiveDistance}=await import(moduleUrl('src/geometry/projective.ts'))
const {abs,sub,c}=await import(moduleUrl('src/geometry/complex.ts'))
const {conditionsHold}=await import(moduleUrl('src/geometry/conditions.ts'))
const {projectiveTriangleCenter}=await import(moduleUrl('src/geometry/projective-centers.ts'))

test('every numbered center reaches the projective engine through the language, including X30',()=>{
 for(let index=1;index<=200;index++){
  const r=runProgram(base+`\nanswer=TriangleCenter(t,${index})`)
  assert.deepEqual(r.errors,[],`X(${index})`)
  const expected=projectiveTriangleCenter([homogeneous(0,0),homogeneous(4,0),homogeneous(1,3)],index)
  assert.ok(projectiveDistance(r.variables.get('answer').point.cp,expected)<1e-8,`X(${index})`)
 }
})

test('complex focal conics, foci, tangents, transformations, ratios, and Apollonius retain their defining incidences',()=>{
 const expressions=[
  'F=CP(Complex(0,0.1),0)\nq=Ellipse(F,B,C)\ncheck=IsOn(C,q)',
  'F=CP(Complex(0,0.1),0)\nq=Hyperbola(F,B,C)\ncheck=IsOn(C,q)',
  'F=CP(1,i)\nq=Parabola(F,l)\nq2=Translate(q,F)\nP=Point(q)\nQ=Translate(P,F)\ncheck=IsOn(Q,q2)',
  'F=CP(1,i)\nq=Circle(F,2)\nP=CP(5,0)\ntan=Tangent(P,q)\ncheck=IsOn(P,tan)',
  'F=CP(1,i)\nq=Circle(F,2)\nP=Point(q)\nQ=Reflect(P,l)\nq2=Reflect(q,l)\ncheck=IsOn(Q,q2)',
  'F=CP(1,i)\nq=Circle(F,2)\nP=Point(q)\nQ=Rotate(P,CP(30),A)\nq2=Rotate(q,CP(30),A)\ncheck=IsOn(Q,q2)',
  'P=CP(2,i)\nQ=Invert(P,c)\nR=Invert(Q,c)\ncheck=P==R',
  'P=CP(1,i)\nq=Circle(P,2)\nline=Line(P,B)\nimage=Invert(line,c)\nQ=Invert(B,c)\ncheck=IsOn(Q,image)',
  'q=Apollonius(CP(0,i),B,C)\ncheck=IsOn(CP(0,i),q)',
  'P=CP(1,0,0)\nQ=Invert(P,c)\ncheck=Q==A',
  'P=HarmonicConjugate(CP(0,i),CP(4,i),CP(1,i))\nratio=CrossRatio(CP(0,i),CP(4,i),CP(1,i),P)\ncheck=ratio==-1',
 ]
 for(const expression of expressions){
  const r=runProgram(base+'\n'+expression)
  assert.deepEqual(r.errors,[],expression)
  assert.equal(conditionsHold(r.variables.get('check').residuals),true,expression)
 }
 const tangents=runProgram(base+'\nexternal=ExternalTangentList(c,d)\ninternal=InternalTangentList(c,d)')
 assert.equal(tangents.variables.get('external').items.length,2)
 assert.equal(tangents.variables.get('internal').items.length,2)
})

test('order-dependent operations reject nonreal inputs and isotropic metric choices fail explicitly',()=>{
 const expressions=['Segment(CP(1,i),A)','Ray(CP(1,i),A)','Arc(CP(1,i),B,C)',
  'FermatPoint(CP(1,i),B,C)','Angle(CP(1,i),A,B)','IsConvex(Triangle(CP(1,i),B,C))',
  'IsContained(CP(1,i),t)','IsSeparated(CP(1,i),B,l)','ClosestPoint(CP(1,i),c)',
  'IdentifyCenter(CP(1,i),t)','Foot(CP(1,1),Line(A,CP(1,i)))']
 for(const expression of expressions){
  const r=runProgram(base+'\nanswer='+expression)
  assert.equal(r.errors.length,1,expression)
  assert.doesNotMatch(r.errors[0].message,/no implemented/,expression)
 }
})
