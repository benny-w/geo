/* Focal definitions, explicit frames, incidence, and prepared input recovery. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { pointAt } = await import(moduleUrl('src/geometry/parameterization.ts'))
const { closestPoint } = await import(moduleUrl('src/geometry/projection.ts'))
const { focalConic, focusDirectrixParabola } = await import(moduleUrl('src/geometry/focal-conics.ts'))
const { lineThroughPoints } = await import(moduleUrl('src/geometry/lines.ts'))

function run(source) {
  const result = runProgram(source)
  assert.deepEqual(result.errors, [], source)
  return result
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
function near(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`)
}
function onEquation(curve, point) {
  const { a,b,c,d,e,f } = curve.equation.conic, { x,y } = point
  const terms = [a*x*x,b*x*y,c*y*y,d*x,e*y,f]
  near(terms.reduce((sum,term) => sum + term, 0) / Math.max(...terms.map(Math.abs), 1), 0, 1e-7)
}

for (const hyperbola of [false, true]) {
  test(`${hyperbola ? 'Hyperbola' : 'Ellipse'} agrees with its focal definition and equation after similarities and focus reversal`, () => {
    for (const [ox,oy,scale] of [[0,0,1],[3,-7,2],[1e6,-1e6,100],[0,0,1e-100],[0,0,1e100]]) {
      const map = (x,y) => ({ x: ox + scale*(.6*x-.8*y), y: oy + scale*(.8*x+.6*y) })
      const foci = hyperbola ? [map(-5,0),map(5,0)] : [map(-4,0),map(4,0)]
      const through = hyperbola ? map(3,0) : map(0,3)
      for (const [first,second] of [foci,[...foci].reverse()]) {
        const curve = focalConic(first,second,through,hyperbola)
        assert.equal(curve.equation.kind,'conic')
        assert.equal(curve.parameterization.kind,'conic')
        assert.equal(curve.parameterization.eccentricity > 1,hyperbola)
        onEquation(curve,through)
        const expected = hyperbola ? 6 : 10
        for (const angle of [-2,-1,0,.7,2.5,Math.PI]) {
          const point = pointAt(curve.parameterization,{value:angle})
          assert.ok(point)
          const firstDistance = distance(point,first)/scale, secondDistance = distance(point,second)/scale
          near(hyperbola ? Math.abs(firstDistance-secondDistance) : firstDistance+secondDistance,expected,1e-7)
          onEquation(curve,point)
        }
      }
    }
  })
}

test('Parabola agrees with focus/directrix distances and its equation after similarities', () => {
  for (const [ox,oy,scale] of [[0,0,1],[4,-3,2],[1e6,-1e6,100],[0,0,1e-100],[0,0,1e100]]) {
    const map = (x,y) => ({ x: ox + scale*(.6*x-.8*y), y: oy + scale*(.8*x+.6*y) })
    const focus = map(0,1), line = lineThroughPoints(map(-3,-1),map(3,-1))
    const curve = focusDirectrixParabola(focus,{kind:'line',line})
    assert.equal(curve.parameterization.eccentricity,1)
    near(distance(curve.parameterization.focus,focus)/scale,0,1e-8)
    for (const angle of [-2,-1,0,.7,2.5]) {
      const point = pointAt(curve.parameterization,{value:angle})
      const foot = closestPoint({kind:'line',line},point)
      near(distance(point,focus)/scale,distance(point,foot)/scale,1e-7)
      onEquation(curve,point)
    }
  }
})

test('commands accept aliases, lists, inline geometry, and supporting directrix lines without displaying intermediates', () => {
  const result = run('F=(-4,0)\nG=(4,0)\nP=(0,3)\npoints=[F,G,P]\ne=Ellipse(points[0],points[1],points[2])\ncopy=e\nHyperbola((-5,0),(5,0),(3,0))\nParabola((0,1),Segment((20,-1),(21,-1)))\nParabola((0,1),Ray((20,-1),(21,-1)))')
  assert.equal(result.variables.get('copy'),result.variables.get('e'))
  assert.deepEqual(result.graphs.map(graph => graph.row),[1,2,3,5,6,7,8,9])
  assert.deepEqual(result.dependencyGraph.references.get(5),new Set(['points']))
  for (const row of [8,9]) near(result.lineValues.get(row).parameterization.focus.y,1)
  const circle = run('Ellipse((2,3),(2,3),(5,3))').lineValues.get(1)
  assert.equal(circle.parameterization.eccentricity,0)
  near(circle.parameterization.l,3)
  assert.equal(runProgram('Ellipse((2,3),(2,3),(2,3))').errors.length,1)
})

test('invalid and degenerate focal inputs produce row-local errors and reserve all command names', () => {
  for (const expression of ['Ellipse()', 'Ellipse((0,0),(1,0))', 'Ellipse((0,0),(1,0),1)',
    'Ellipse((-1,0),(1,0),(0,0))', 'Hyperbola((0,0),(0,0),(1,1))',
    'Hyperbola((-1,0),(1,0),(0,2))', 'Hyperbola((-1,0),(1,0),(2,0))',
    'Hyperbola((0,0),(1,1),(2,3),4)', 'Parabola((0,0),Graph("y=0"))',
    'Parabola((0,1),Circle((0,0),1))', 'Parabola(1,Graph("y=0"))', 'Parabola()']) {
    const result = runProgram(`g=${expression}\nh=g\n42`)
    assert.deepEqual(result.errors.map(error => error.row),[1,2],expression)
    assert.equal(result.lineValues.get(3).value,42)
  }
  for (const name of ['Ellipse','Hyperbola','Parabola']) assert.equal(runProgram(`${name}=1`).errors[0].kind,'syntax')
})

test('only the supplied point on an ellipse or hyperbola gains proven incidence', () => {
  for (const [name,focus,through] of [['Ellipse',4,'(0,3)'],['Hyperbola',5,'(3,0)']]) {
    const result = run(`F=(-${focus},0)\nG=(${focus},0)\nP=${through}\ncopy=P\nc=${name}(F,G,copy)\ng=Line(P,(8,5))\nxs=IntersectList(g,c)`)
    assert.equal(result.isPointOnCurve(result.variables.get('P'),result.variables.get('c').equation),true)
    assert.equal(result.isPointOnCurve(result.variables.get('F'),result.variables.get('c').equation),false)
    assert.equal(result.variables.get('xs').items[0],result.variables.get('P'))
  }
})

test('points on new conics retain angles through input movement, invalidity, recovery, and rollback', () => {
  for (const [source, row, invalid, moved] of [
    ['F=(-4,0)\nG=(4,0)\nT=(0,3)\nc=Ellipse(F,G,T)\nP=Point(c)',3,{x:0,y:0},{x:1,y:4}],
    ['F=(-5,0)\nG=(5,0)\nT=(3,0)\nc=Hyperbola(F,G,T)\nP=Point(c)',3,{x:0,y:4},{x:2,y:1}],
    ['F=(0,1)\nA=(-2,-1)\nB=(2,-1)\nc=Parabola(F,Line(A,B))\nP=Point(c)',1,{x:0,y:-1},{x:1,y:2}],
  ]) {
    const doc=createDocument(source)
    assert.deepEqual(doc.result.errors,[])
    doc.beginPointMove(5).move({x:2,y:3})
    const before=doc.snapshot(), saved=before.named.get('P').parameters
    const drag=doc.beginPointMove(row)
    drag.move(moved)
    assert.deepEqual(doc.result.errors,[])
    assert.equal(doc.snapshot().named.get('P').parameters,saved)
    onEquation(doc.result.variables.get('c'),doc.result.variables.get('P').point)
    drag.move(invalid)
    assert.deepEqual(doc.result.errors.map(error=>error.row),[4,5])
    drag.move(moved)
    assert.deepEqual(doc.result.errors,[])
    assert.equal(doc.snapshot().named.get('P').parameters,saved)
    drag.cancel()
    assert.deepEqual(doc.snapshot(),before)
  }
})

for (const name of ['Ellipse','Hyperbola']) test(`${name} rejects exact and numerically collapsed focus endpoints across rotations and scales`, () => {
  for (const scale of [1e-100,1,1e100]) for(const [ox,oy] of [[0,0],[3*scale,-2*scale]]) {
    const first={x:ox-2.4*scale,y:oy-3.2*scale}, second={x:ox+2.4*scale,y:oy+3.2*scale}
    for(const through of [first,second]) {
      assert.equal(focalConic(first,second,through,name==='Hyperbola'),undefined)
      const pair=p=>`(${p.x},${p.y})`
      const result=runProgram(`A=${pair(first)}\nB=${pair(second)}\nc=${name}(A,B,${pair(through)})\nP=Point(c)\n42`)
      assert.deepEqual(result.errors.map(error=>error.row),[3,4])
      assert.equal(result.lineValues.get(5).value,42)
    }
  }
  for(const source of [`${name}((-4,0),(4,0),(4,1e-15))`,
    ...(name==='Hyperbola' ? ['Hyperbola((-4,0),(4,0),(1e-12,1))'] : ['Ellipse((0,0),(0,0),(0,0))'])]) {
    assert.equal(runProgram(source).errors.length,1,source)
  }
})

test('rejected focal endpoints recover through drags and undo snapshots without losing constrained angles', () => {
  const doc=createDocument('A=(-5,0)\nB=(5,0)\nT=(3,0)\nc=Hyperbola(A,B,T)\nP=Point(c)')
  doc.beginPointMove(5).move({x:4,y:2})
  const before=doc.snapshot(), parameters=before.named.get('P').parameters
  const drag=doc.beginPointMove(3)
  for(const point of [{x:5,y:0},{x:-5,y:0},{x:0,y:2}]) {
    drag.move(point)
    assert.deepEqual(doc.result.errors.map(error=>error.row),[4,5])
  }
  drag.move({x:2,y:1})
  assert.deepEqual(doc.result.errors,[])
  assert.equal(doc.snapshot().named.get('P').parameters,parameters)
  drag.cancel()
  assert.deepEqual(doc.snapshot(),before)
})
