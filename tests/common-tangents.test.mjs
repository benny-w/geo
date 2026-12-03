/* Common tangents, projective boundary cases, symmetric ordering and drag history. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { createHistory } = await import(moduleUrl('src/document/history.ts'))
const { polePoint } = await import(moduleUrl('src/geometry/polarity.ts'))
const { pointAt } = await import(moduleUrl('src/geometry/parameterization.ts'))

const lines = result => result.variables.get('hits').items
function normalized(curve) {
  const {a,b,c}=curve.equation.line
  const scale=Math.hypot(a,b)*Math.sign(a||b)
  return [a/scale,b/scale,c/scale]
}
function sameLine(a,b,tolerance=1e-7) {
  normalized(a).forEach((value,i)=>assert.ok(Math.abs(value-normalized(b)[i])<tolerance,
    JSON.stringify({a:normalized(a),b:normalized(b)})))
}
function check(a,b,count) {
  const result = runProgram(`a=${a}\nb=${b}\nhits=TangentList(a,b)\nreverse=TangentList(b,a)`)
  assert.deepEqual(result.errors, [], `${a}; ${b}`)
  assert.equal(lines(result).length,count,`${a}; ${b}`)
  assert.deepEqual(lines(result),result.variables.get('reverse').items)
  for (const tangent of lines(result)) {
    const {a:na,b:nb,c}=tangent.equation.line
    for (const name of ['a','b']) {
      const q=result.variables.get(name).equation.conic
      const p=polePoint(tangent.equation.line,q)
      assert.ok(p,JSON.stringify({a,b,tangent}))
      const terms=[q.a*p.x*p.x,q.b*p.x*p.y,q.c*p.y*p.y,q.d*p.x,q.e*p.y,q.f]
      assert.ok(Math.abs(terms.reduce((sum,t)=>sum+t,0)) <= 1e-7*terms.reduce((sum,t)=>sum+Math.abs(t),0),JSON.stringify({a,b,p}))
      assert.ok(Math.abs(na*p.x+nb*p.y-c)<1e-7)
    }
    for (const value of [-3,0,2]) {
      const p=pointAt(tangent.parameterization,{value})
      assert.ok(Math.abs(na*p.x+nb*p.y-c)<1e-7)
    }
  }
  return result
}

test('circles have four, three, two, one, or no common tangents', () => {
  for (const [a,b,count] of [
    ['Circle((0,0),1)','Circle((4,0),1)',4],
    ['Circle((0,0),1)','Circle((2,0),1)',3],
    ['Circle((0,0),1)','Circle((1,0),1)',2],
    ['Circle((0,0),2)','Circle((1,0),1)',1],
    ['Circle((0,0),2)','Circle((-1,0),1)',1],
    ['Circle((0,0),2)','Circle((.5,0),1)',0],
    ['Circle((0,0),2)','Circle((0,0),1)',0],
    ['Circle((0,0),1)','Circle((0,4),1)',4],
    ['Circle((0,0),1)','Circle((0,2),1)',3],
    ['Circle((0,0),1)','Circle((0,-2),1)',3],
    ['Circle((0,0),1)','Circle((-2,0),1)',3],
  ]) check(a,b,count)
})

test('ellipses, parabolas and mixed conics include finite tangencies and exclude asymptotes and the line at infinity', () => {
  for (const [a,b,count] of [
    ['Graph("x^2/4+y^2=1")','Graph("(x-6)^2/4+y^2=1")',4],
    ['Graph("(x+y)^2/4+(x-y)^2=1")','Graph("(x+y-6)^2/4+(x-y)^2=1")',4],
    ['Graph("y=x^2")','Graph("y=(x-2)^2")',1],
    ['Graph("y=x^2")','Graph("y=-x^2-2")',2],
    ['Graph("y=x^2")','Graph("y=x^2+1")',0],
    ['Graph("xy=1")','Graph("xy=-1")',0],
    ['Graph("xy=1")','Graph("(x-4)*y=1")',1],
    ['Graph("x^2-y^2=1")','Graph("x^2-(y-4)^2=1")',4],
    ['Graph("x^2-y^2=1")','Circle((0,0),.5)',4],
    ['Graph("x^2-y^2=1")','Circle((0,0),1)',2],
    ['Graph("y=x^2")','Circle((0,-2),1)',4],
    ['Graph("y=x^2")','Circle((0,-1),1)',3],
  ]) check(a,b,count)
})

test('common Tangent selects the tracked list using one-based indices, including aliases and list extraction', () => {
  const result=runProgram('a=Circle((0,0),1)\nb=Circle((4,0),1)\nc=a\ncurves=[b]\nhits=TangentList(c,curves[0])\ng=Tangent(a,b)\nh=Tangent(b,c,1+2)\nk=hits[2]\nagain=Tangent(a,b)')
  assert.deepEqual(result.errors, [])
  sameLine(result.variables.get('g'),lines(result)[0])
  sameLine(result.variables.get('h'),lines(result)[2])
  sameLine(result.variables.get('k'),lines(result)[2])
  sameLine(result.variables.get('again'),lines(result)[0])
  assert.equal(result.intersectionHistory.pairs.size,1)
  assert.deepEqual(result.graphs.map(g=>g.row),[1,2,3,6,7,8,9])
})

test('empty and singleton conics have no tangent direction; line pairs contribute only shared tangent lines', () => {
  for (const [a,b,count] of [
    ['Graph("xy=0")','Graph("x*(x-1)=0")',1],
    ['Graph("xy=0")','Graph("xy=0")',2],
    ['Graph("xy=0")','Graph("(x+1e-8*y)*(y-1)=0")',0],
    ['Graph("(x-1)^2=0")','Circle((0,0),1)',1],
    ['Graph("x^2=0")','Circle((0,0),1)',0],
    ['Graph("y^2=0")','Graph("y=x^2")',1],
    ['Graph("x^2=0")','Graph("y=x^2")',0],
    ['Circle((0,0),0)','Circle((4,0),1)',0],
    ['Graph("x^2+y^2=-1")','Circle((0,0),1)',0],
  ]) {
    const result=runProgram(`a=${a}\nb=${b}\nhits=TangentList(a,b)\nreverse=TangentList(b,a)`)
    assert.deepEqual(result.errors, [], `${a}; ${b}`)
    assert.equal(lines(result).length,count,`${a}; ${b}`)
    assert.deepEqual(lines(result),result.variables.get('reverse').items)
  }
})

test('coincident proper conics report infinitely many tangents; invalid inputs and indices stay row-local', () => {
  for (const expression of ['TangentList(a,b)','Tangent(a,b)','Tangent(a,b,1)']) {
    const result=runProgram(`a=Circle((0,0),1)\nb=Graph("2x^2+2y^2=2")\ng=${expression}\nh=g\n7`)
    assert.deepEqual(result.errors.map(e=>e.row),[3,4])
    assert.equal(result.errors[0].message,'Conics have infinitely many common tangents.')
    assert.equal(result.lineValues.get(5).value,7)
  }
  const source='a=Circle((0,0),1)\nb=Circle((4,0),1)'
  for (const index of ['0','-1','5']) assert.equal(runProgram(`${source}\nTangent(a,b,${index})`).errors[0].message,'List index is out of range.')
  for (const index of ['.5','[]','Point()']) assert.equal(runProgram(`${source}\nTangent(a,b,${index})`).errors[0].message,
    'Tangent() expects a point and a curve, or two conics, and an optional integer index.')
  assert.equal(runProgram('Tangent(Line((0,0),(1,0)),Circle((0,0),1))').errors[0].message,
    'Tangent() expects a point and a curve, or two conics, and an optional integer index.')
})

test('common tangent branches stay continuous through a full rotation and share reversed-argument history', () => {
  const document=createDocument('P=(4,0)\na=Circle((0,0),1)\nb=Circle(P,1)\nhits=TangentList(a,b)\nreverse=TangentList(b,a)\ng=Tangent(b,a,3)')
  const move=document.beginPointMove(1)
  let previous
  for(let step=0;step<=180;step++) {
    const angle=step*Math.PI/90
    move.move({x:4*Math.cos(angle),y:4*Math.sin(angle)})
    assert.deepEqual(document.result.errors, [])
    assert.equal(lines(document.result).length,4)
    assert.deepEqual(lines(document.result),document.result.variables.get('reverse').items)
    sameLine(document.result.variables.get('g'),lines(document.result)[2])
    const contacts=lines(document.result).map(t=>polePoint(t.equation.line,document.result.variables.get('a').equation.conic))
    if(previous) contacts.forEach((p,i)=>assert.ok(Math.hypot(p.x-previous[i].x,p.y-previous[i].y)<.1))
    previous=contacts
  }
  assert.equal(document.result.intersectionHistory.pairs.size,1)
})

test('common tangent history survives disappearance, infinitely many results, cancelled drags, snapshots and undo/redo', () => {
  const document=createDocument('P=(4,0)\na=Circle((0,0),1)\nb=Circle(P,1)\nhits=TangentList(a,b)')
  const original=document.snapshot(), originalLines=lines(document.result)
  const history=createHistory(original)
  const move=document.beginPointMove(1)
  move.move({x:1,y:0})
  assert.equal(lines(document.result).length,2)
  move.move({x:0,y:0})
  assert.equal(document.result.errors[0].message,'Conics have infinitely many common tangents.')
  assert.ok([...document.result.intersectionHistory.pairs.values()][0].branches.every(branch=>!branch.visible))
  move.move({x:0,y:4})
  assert.deepEqual(document.result.errors, [])
  assert.equal(lines(document.result).length,4)
  const saved=document.snapshot(), savedLines=lines(document.result)
  history.record(saved)
  move.cancel()
  assert.deepEqual(document.snapshot(),original)
  assert.deepEqual(lines(document.result),originalLines)
  document.restore(history.step(-1))
  assert.deepEqual(lines(document.result),originalLines)
  document.restore(history.step(1))
  assert.deepEqual(lines(document.result),savedLines)
  document.restore(history.step(-1))
  assert.deepEqual(lines(document.result),originalLines)
  assert.equal(document.beginTranslation([4]),undefined)
})

test('common tangents retain distinct contacts over small and large coordinate scales', () => {
  for(const radius of [1e-10,1,1e6]) for(const origin of [0,3*radius]) {
    const result=runProgram(`a=Circle((${origin},${origin}),${radius})\nb=Circle((${origin+4*radius},${origin}),${radius})\nhits=TangentList(a,b)`)
    assert.deepEqual(result.errors, [])
    assert.equal(lines(result).length,4)
    for(const line of lines(result)) for(const center of [origin,origin+4*radius]) {
      const {a,b,c}=line.equation.line
      assert.ok(Math.abs(Math.abs(a*center+b*origin-c)/radius-1)<1e-7)
    }
  }
})
