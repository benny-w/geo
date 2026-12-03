/* Shortest distances, path bounds, line supports, dependencies, and error recovery. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))

function value(expression) {
  const result=runProgram(expression)
  assert.deepEqual(result.errors,[],expression)
  const value=result.lineValues.get(1)
  assert.equal(value.kind,'number')
  assert.deepEqual(result.graphs,[])
  return value.value
}
function near(actual,expected) {
  assert.ok(Math.abs(actual-expected)<=1e-10*Math.max(1,Math.abs(expected)),`${actual} != ${expected}`)
}

test('Dist shares Distance overloads, measurement labels, numeric use, and validation', () => {
  for (const args of ['(0,0),(3,4)', '(4,3),Segment((0,0),(1,0))',
    '(6,0),Circle((0,0),2)', '(3,3),Region((0,0),(2,0),(0,2))',
    'Graph("y=2"),Graph("y=6")', '', '(0,0)', '(0,0),(1,1),2',
    '1,(0,0)', '(0,0),Graph("x^2+y^2=-1")']) {
    const original=runProgram(`d=Distance(${args})\ncopy=d\nd+1`)
    const alias=runProgram(`d=Dist(${args})\ncopy=d\nd+1`)
    assert.deepEqual(alias.errors,original.errors,args)
    assert.deepEqual(alias.lineValues,original.lineValues,args)
    assert.deepEqual(alias.measurements,original.measurements,args)
  }
  assert.equal(runProgram('Dist=1').errors[0].kind,'syntax')
})

test('Distance measures points and bounded/unbounded linear paths using their nearest positions', () => {
  for (const [expression,expected] of [
    ['Distance((0,0),(3,4))',5], ['Distance((1,2),(1,2))',0],
    ['Distance((4,3),Graph("y=0"))',3],
    ['Distance((4,3),Segment((0,0),(1,0)))',Math.sqrt(18)],
    ['Distance((-2,4),Ray((1,0),(2,0)))',5],
    ['Distance((3,4),Ray((1,0),(2,0)))',4],
    ['Distance((1,0),Segment((0,0),(1,0)))',0],
    ['Distance((2,2),Graph("x+y=0"))',Math.sqrt(8)],
  ]) near(value(expression),expected)
})

test('Distance finds the nearest point on entire conics, including their interiors and degenerate real sets', () => {
  for (const [expression,expected] of [
    ['Distance((3,4),Circle((0,0),2))',3],
    ['Distance((0,0),Circle((0,0),2))',2],
    ['Distance((1,0),Circle((0,0),2))',1],
    ['Distance((4,6),Circle((1,2),0))',5],
    ['Distance((0,0),Graph("x^2/25+y^2/9=1"))',3],
    ['Distance((7,0),Ellipse((-4,0),(4,0),(0,3)))',2],
    ['Distance((0,0),Hyperbola((-5,0),(5,0),(3,0)))',3],
    ['Distance((0,-2),Parabola((0,1),Graph("y=-1")))',2],
    ['Distance((0,1),Graph("x^2=4"))',2],
    ['Distance((0,0),Graph("(x-1)*(y-2)=0"))',1],
  ]) near(value(expression),expected)
})

test('point-to-polygon and region distance measures their closed boundary paths', () => {
  for (const command of ['Polygon','Region']) {
    near(value(`Distance((.5,.5),${command}((0,0),(2,0),(0,2)))`),.5)
    near(value(`Distance((3,0),${command}((0,0),(2,0),(0,2)))`),1)
    near(value(`Distance((1,1),${command}((0,0),(2,0),(0,2)))`),0)
  }
  near(value('Distance((1,1),Region((0,0),(0,0),(2,0)))'),1)
})

test('line distances are symmetric, vanish for intersecting/coincident supports, and respect normal orientation', () => {
  for (const [first,second,expected] of [
    ['Graph("y=x+3")','Graph("y=x+1")',Math.sqrt(2)],
    ['Graph("x=2")','Graph("-3x=9")',5],
    ['Graph("y=x+1")','Graph("y=-x+1")',0],
    ['Graph("2x+3y=5")','Graph("-4x-6y=-10")',0],
    ['Line((1e6,1e6),(1e6+1,1e6+1))','Line((1e6,1e6+2),(1e6+1,1e6+3))',Math.sqrt(2)],
  ]) {
    near(value(`Distance(${first},${second})`),expected)
    near(value(`Distance(${second},${first})`),expected)
  }
})

test('Distance accepts aliases/lists, feeds numeric constructions, and never draws nested intermediates', () => {
  const result=runProgram('A=(0,0)\nB=(3,4)\nitems=[A,B,Segment(A,B)]\nd=Distance(items[0],items[1])\ncopy=d\nc=Circle(A,d)\nDistance(B,items[2])')
  assert.deepEqual(result.errors,[])
  near(result.variables.get('d').value,5)
  near(result.lineValues.get(7).value,0)
  assert.deepEqual(result.graphs.map(graph=>graph.row),[1,2,6])
  assert.deepEqual(result.dependencyGraph.references.get(4),new Set(['items']))
})

test('invalid overloads, empty curves, and nonfinite distances produce row-local errors', () => {
  for (const expression of ['Distance()', 'Distance((0,0))', 'Distance((0,0),(1,1),2)',
    'Distance(1,(0,0))', 'Distance((0,0),[])', 'Distance((0,0),Angle((1,0),(0,0),(0,1)))',
    'Distance(Circle((0,0),1),(2,0))',
    'Distance(Segment((0,0),(1,0)),Segment((3,0),(4,0)))',
    'Distance(Graph("y=0"),Ray((0,0),(1,0)))',
    'Distance((0,0),Graph("x^2+y^2=-1"))',
    'Distance((1e308,0),(-1e308,0))']) {
    const result=runProgram(`d=${expression}\ncopy=d\n42`)
    assert.deepEqual(result.errors.map(error=>error.row),[1,2],expression)
    assert.equal(result.lineValues.get(3).value,42)
  }
  assert.equal(runProgram('Distance=1').errors[0].kind,'syntax')
})

test('prepared distances update through input movement, empty-curve recovery, and rollback', () => {
  const doc=createDocument('A=(0,0)\nB=(3,4)\nk=Slider(-1,1)\nc=Graph("x^2+y^2=k")\nd=Dist(A,B)\ne=Distance(B,c)')
  assert.deepEqual(doc.result.errors.map(error=>error.row),[6])
  const before=doc.snapshot(), dependencies=doc.result.dependencyGraph
  const drag=doc.beginPointMove(2)
  drag.move({x:0,y:4})
  near(doc.result.variables.get('d').value,4)
  const slider=doc.beginSliderMove(3)
  slider.move(1)
  assert.deepEqual(doc.result.errors,[])
  near(doc.result.variables.get('e').value,3)
  assert.equal(doc.result.dependencyGraph,dependencies)
  slider.cancel(); drag.cancel()
  assert.deepEqual(doc.snapshot(),before)
})

test('distance labels retain source rows and nearest-gap midpoints while values remain numeric', () => {
  for (const [expression,anchor] of [
    ['Distance((0,0),(4,2))',{x:2,y:1}],
    ['Distance((4,3),Segment((0,0),(1,0)))',{x:2.5,y:1.5}],
    ['Distance((6,0),Circle((0,0),2))',{x:4,y:0}],
    ['Distance((3,3),Region((0,0),(2,0),(2,2),(0,2)))',{x:2.5,y:2.5}],
    ['Distance(Line((100,2),(101,2)),Line((200,6),(201,6)))',{x:0,y:4}],
    ['Distance(Graph("x=2"),Graph("y=3"))',{x:2,y:3}],
    ['Distance(Graph("y=2"),Graph("-2y=-4"))',{x:0,y:2}],
  ]) {
    const result=runProgram(`d=${expression}`)
    assert.deepEqual(result.errors,[],expression)
    const [measurement]=result.measurements
    assert.equal(measurement.row,1)
    assert.equal(measurement.name,'d')
    near(measurement.anchor.x,anchor.x)
    near(measurement.anchor.y,anchor.y)
    near(measurement.value,result.variables.get('d').value)
    assert.equal(result.variables.get('d').kind,'number')
  }
})

test('only returned distance values and aliases display labels; nested and arithmetic intermediates do not', () => {
  const result=runProgram('A=(0,0)\nB=(4,0)\nd=Distance(A,B)\ncopy=d\nitems=[Distance(A,B)]\ne=items[0]\nd+1\n-d\nsqrt(d)\nCircle(A,Distance(A,B))\nDistance(A,B)')
  assert.deepEqual(result.errors,[])
  assert.deepEqual(result.measurements.map(({row,name})=>[row,name]),[[3,'d'],[4,'copy'],[6,'e'],[11,undefined]])
  assert.deepEqual(result.graphs.map(graph=>graph.row),[1,2,10])
  assert.equal(result.variables.get('d'),result.variables.get('copy'))
  assert.equal(result.lineValues.get(7).value,5)
})
