/* Polarity, projective limits, fixed outputs, and prepared evaluation. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { pointAt } = await import(moduleUrl('src/geometry/parameterization.ts'))

function near(a,b,tolerance=1e-7) {
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y) < tolerance, JSON.stringify({a,b}))
}
function onLine(point,curve,tolerance=1e-7) {
  const {a,b,c} = curve.equation.line
  assert.ok(Math.abs(a*point.x+b*point.y-c) < tolerance, JSON.stringify({point,curve}))
}

test('point polars and line poles for circles, ellipses, hyperbolas, and parabolas are reciprocal', () => {
  for (const curve of ['Circle((0,0),1)', 'Graph("x^2/4+y^2=1")', 'Graph("xy=1")',
    'Graph("y=x^2")', 'Graph("(x+y-2)^2+3(x-y+1)^2=4")', 'Graph("x^2+y^2=-1")']) {
    const result = runProgram(`P=(2,3)\nc=${curve}\ng=Polar(P,c)\nQ=Polar(g,c)\nh=Polar(Q,c)`)
    assert.deepEqual(result.errors, [], curve)
    near(result.variables.get('Q').point,{x:2,y:3})
    const g = result.variables.get('g'), h = result.variables.get('h')
    for (const value of [-2,0,3]) {
      const p = pointAt(g.parameterization,{value})
      onLine(p,g)
      onLine(p,h)
    }
    assert.deepEqual(result.graphs.map(graph => graph.row), [1,2,3,4,5])
    assert.deepEqual([...result.editablePoints], [[1,1]])
  }
})

test('circle polars, tangent poles, segment supporting lines, and reciprocal incidence', () => {
  const result = runProgram('c=Circle((0,0),1)\nP=(2,0)\ng=Polar(P,c)\nQ=(.5,3)\nh=Polar(Q,c)\nR=Polar(Segment((.5,-2),(.5,2)),c)\nT=Polar(Tangent((1,0),c),c)')
  assert.deepEqual(result.errors, [])
  onLine({x:.5,y:0},result.variables.get('g'))
  onLine({x:.5,y:3},result.variables.get('g'))
  onLine(result.variables.get('P').point,result.variables.get('h'))
  near(result.variables.get('R').point,{x:2,y:0})
  near(result.variables.get('T').point,{x:1,y:0})
})

test('conic point polars preserve proven incidence without inferring it from coordinates', () => {
  const proven = runProgram('P=(1,0)\nc=Circle((0,0),P)\ng=Polar(P,c)\nhits=IntersectList(g,c)')
  assert.deepEqual(proven.errors, [])
  assert.strictEqual(proven.variables.get('hits').items[0], proven.variables.get('P'))
  const accidental = runProgram('P=(1,0)\nc=Circle((0,0),1)\ng=Polar(P,c)\nhits=IntersectList(g,c)')
  assert.deepEqual(accidental.errors, [])
  assert.notStrictEqual(accidental.variables.get('hits').items[0], accidental.variables.get('P'))
})

test('polarity validates arguments and reports infinite or nonunique results on their own rows', () => {
  const argumentError = 'Polar() expects a point or line and a conic.'
  for (const args of ['', '(1,0)', '(1,0),Circle((0,0),1),2', '1,Circle((0,0),1)',
    '[],Circle((0,0),1)', '(1,0),Line((0,0),(1,0))', 'Circle((0,0),1),Circle((0,0),2)']) {
    const result = runProgram(`a=Polar(${args})\nb=a\n7`)
    assert.deepEqual(result.errors.map(error => error.row), [1,2])
    assert.equal(result.errors[0].message,argumentError)
    assert.equal(result.lineValues.get(3).value,7)
  }
  for (const [object,curve,message] of [
    ['(0,0)','Circle((0,0),1)','Polar() has no unique finite polar line.'],
    ['(0,0)','Graph("xy=0")','Polar() has no unique finite polar line.'],
    ['Graph("y=0")','Circle((0,0),1)','Polar() has no unique finite pole.'],
    ['Graph("x=0")','Graph("y=x^2")','Polar() has no unique finite pole.'],
    ['Graph("x=1")','Graph("xy=0")','Polar() has no unique finite pole.'],
    ['Graph("x=1")','Circle((0,0),0)','Polar() has no unique finite pole.'],
  ]) {
    const result = runProgram(`Polar(${object},${curve})\n7`)
    assert.equal(result.errors[0].message,message)
    assert.equal(result.lineValues.get(2).value,7)
  }
  assert.equal(runProgram('Polar=2').errors[0].kind,'syntax')
  const singular = runProgram('Polar((2,3),Graph("xy=0"))')
  assert.deepEqual(singular.errors, [])
  onLine({x:2,y:-3},singular.lineValues.get(1))
})

test('polarity follows dragging, aliases and lists, recovering from poles at infinity with fixed outputs', () => {
  const document = createDocument('P=(2,0)\nc=Circle((0,0),1)\nitems=[P,c]\ng=Polar(items[0],items[1])\nQ=Polar(g,c)\nR=Q\nS=Point(g)')
  assert.deepEqual(document.result.errors, [])
  assert.equal(document.beginPointMove(5),undefined)
  assert.equal(document.beginTranslation([4]),undefined)
  const move = document.beginPointMove(1)
  move.move({x:0,y:0})
  assert.deepEqual(document.result.errors.map(error => error.row), [4,5,6,7])
  move.move({x:3,y:2})
  assert.deepEqual(document.result.errors, [])
  near(document.result.variables.get('Q').point,{x:3,y:2})
  near(document.result.variables.get('R').point,{x:3,y:2})
  onLine(document.result.variables.get('S').point,document.result.variables.get('g'))
  move.cancel()
  near(document.result.variables.get('Q').point,{x:2,y:0})
})

test('circle polarity remains reciprocal at small, large, and translated coordinate scales', () => {
  for (const radius of [1e-10,1,1e6]) for (const origin of [0,3*radius]) {
    const p = {x:origin+2*radius,y:origin+radius}
    const result = runProgram(`P=(${p.x},${p.y})\nc=Circle((${origin},${origin}),${radius})\ng=Polar(P,c)\nQ=Polar(g,c)`)
    assert.deepEqual(result.errors, [])
    near(result.variables.get('Q').point,p,1e-7*radius)
  }
})
