/* Homothety ratios, circle validation, extreme scales, and fixed dynamic outputs. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { similitudeCenter } = await import(moduleUrl('src/geometry/similitude-centers.ts'))
const { circleWithRadius } = await import(moduleUrl('src/geometry/circles.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
function run(source) {
  const result=runProgram(source)
  assert.deepEqual(result.errors,[],source)
  return result
}
function near(actual,expected) {
  assert.ok(Math.hypot(actual.x-expected.x,actual.y-expected.y)<1e-10,JSON.stringify({actual,expected}))
}

test('similitude centers give the signed homothety ratios and are symmetric in the circle inputs', () => {
  for (const [command, expected, ratio] of [['Exsimilicenter',{x:-6,y:-3},2],['Insimilicenter',{x:2,y:1},-2]]) {
    for (const args of ['a,b','b,a']) {
      const result=run(`a=Circle((0,0),1)\nb=Circle((6,3),2)\nH=${command}(${args})`)
      const h=result.variables.get('H').point
      near(h,expected)
      near({x:6-h.x,y:3-h.y},{x:ratio*-h.x,y:ratio*-h.y})
      assert.equal(result.editablePoints.has(3),false)
    }
  }
})

test('equal radii have an internal midpoint and no finite external center; concentric and zero-radius limits are handled', () => {
  near(run('Insimilicenter(Circle((1,2),3),Circle((5,6),3))').lineValues.get(1).point,{x:3,y:4})
  for (const command of ['Exsimilicenter','Insimilicenter']) {
    near(run(`${command}(Circle((2,3),1),Circle((2,3),2))`).lineValues.get(1).point,{x:2,y:3})
    near(run(`${command}(Circle((2,3),0),Circle((5,7),2))`).lineValues.get(1).point,{x:2,y:3})
  }
  near(run('Insimilicenter(Circle((2,3),1),Circle((2,3),1))').lineValues.get(1).point,{x:2,y:3})
})

test('circle aliases and lists from graph, three-point, and reflected circles are accepted', () => {
  const result=run('a=Graph("x^2+y^2=1")\nb=Circle((8,0),(6,2),(4,0))\nitems=[a,Reflect(b,(3,1))]\nH=Exsimilicenter(items[0],items[1])\nI=Insimilicenter(items[0],items[1])\ncopy=I')
  near(result.variables.get('H').point,{x:0,y:-2})
  near(result.variables.get('I').point,{x:0,y:2/3})
  assert.equal(result.variables.get('I'),result.variables.get('copy'))
})

test('normalizing radii avoids overflow and underflow while internal centers handle opposite large coordinates', () => {
  for (const scale of [1e-200,1e-100,1e100,1e150]) {
    const result=run(`a=Circle((0,0),${scale})\nb=Circle((${6*scale},${3*scale}),${2*scale})\nExsimilicenter(a,b)\nInsimilicenter(a,b)`)
    for (const [row,x,y] of [[3,-6,-3],[4,2,1]]) {
      const p=result.lineValues.get(row).point
      assert.ok(Math.abs(p.x/scale-x)<1e-10)
      assert.ok(Math.abs(p.y/scale-y)<1e-10)
    }
  }
  near(similitudeCenter(circleWithRadius({x:1e308,y:0},1).parameterization,
    circleWithRadius({x:-1e308,y:0},1).parameterization,true),{x:0,y:0})
})

test('invalid circles, arities, and nonfinite centers fail locally without stopping independent rows', () => {
  for (const command of ['Exsimilicenter','Insimilicenter']) {
    for (const args of ['', 'Circle((0,0),1)', '(0,0),Circle((0,0),1)',
      'Graph("x=0"),Circle((0,0),1)', 'Graph("x^2+y^2=-1"),Circle((0,0),1)',
      'Circle((0,0),1),Circle((2,0),1),1','Circle((0,0),0),Circle((2,0),0)',
      ...(command==='Exsimilicenter' ? ['Circle((0,0),1),Circle((2,0),1)'] : [])]) {
      const result=runProgram(`H=${command}(${args})\ncopy=H\n42`)
      assert.deepEqual(result.errors.map(error=>error.row),[1,2],`${command}(${args})`)
      assert.equal(result.lineValues.get(3).value,42)
    }
    assert.equal(runProgram(`${command}=1`).errors[0].kind,'syntax')
  }
})

test('similitude centers follow circle input changes and aliases remain fixed through rollback', () => {
  const doc=createDocument('A=(0,0)\nB=(6,0)\nr=Slider(1,3)\na=Circle(A,r)\nb=Circle(B,2)\nH=Exsimilicenter(a,b)\nI=Insimilicenter(a,b)\ncopy=H')
  assert.deepEqual(doc.result.errors,[])
  for (const row of [6,7,8]) assert.equal(doc.beginPointMove(row),undefined)
  const before=doc.snapshot(), drag=doc.beginSliderMove(3)
  drag.move(2)
  assert.deepEqual(doc.result.errors.map(error=>error.row),[6,8])
  near(doc.result.variables.get('I').point,{x:3,y:0})
  drag.move(3)
  assert.deepEqual(doc.result.errors,[])
  near(doc.result.variables.get('H').point,{x:18,y:0})
  drag.cancel()
  assert.deepEqual(doc.snapshot(),before)
})
