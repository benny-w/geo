/* Projective degree bounds, construction incidence, and conservative unsupported cases. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { analyzeMovingPoints, getMovingPointDrivers } = await import(moduleUrl('src/language/moving-points.ts'))

function analyze(source, degree, move) {
  const document = createDocument(source)
  const driver = getMovingPointDrivers(source, document.result)[0]
  assert.ok(driver, JSON.stringify(document.result.errors))
  if (move) document.beginPointMove(driver.row).move(move)
  const analysis = analyzeMovingPoints(source, document.result, driver.row, degree ?? driver.baseDegree)
  return { document, driver, analysis, entries: new Map(analysis.entries.map(entry => [entry.name, entry])) }
}
function check(entry, degree, status = 'bound') {
  assert.ok(entry)
  assert.equal(entry.degree, degree)
  assert.equal(entry.status, status)
}

test('finds only original editable constrained points on regular paths', () => {
  const source = 'A=(0,0)\nB=(2,0)\nl=Line(A,B)\nP=Point(l)\nQ=P\nc=Circle(A,1)\nR=Point(c)\nF=Point()\nS=Point(Circle(A,0))'
  const document = createDocument(source)
  assert.deepEqual(getMovingPointDrivers(source, document.result).map(({ name, baseDegree }) => [name, baseDegree]), [['P', 1], ['R', 2]])
  assert.throws(() => analyzeMovingPoints(source, document.result, 5, 1), /Choose a point/)
  assert.throws(() => analyzeMovingPoints(source, document.result, 7, 1), /positive even/)
  for (const degree of [0, -2, 2.5, Infinity, 10001]) assert.throws(() => analyzeMovingPoints(source, document.result, 4, degree), /positive integer/)
})

test('tracks aliases, rational joins and meets, affine and metric constructions', () => {
  const { entries } = analyze('A=(0,0)\nB=(4,0)\nC=(0,3)\nl=Line(A,B)\nP=Point(l)\nQ=P\nm=Line(Q,C)\nh=PerpendicularLine(B,m)\nX=Intersect(m,h)\nM=Midpoint(P,C)\nF=Foot(P,l)\nb=PerpendicularBisector(P,C)\nw=Circle(P,C)\nr=Polar(M,w)', 1, { x: 2, y: 0 })
  check(entries.get('A'), 0, 'exact')
  check(entries.get('P'), 1, 'exact')
  check(entries.get('Q'), 1, 'exact')
  check(entries.get('m'), 1)
  check(entries.get('h'), 1)
  check(entries.get('X'), 2)
  check(entries.get('M'), 1)
  check(entries.get('F'), 1)
  check(entries.get('b'), 2)
  check(entries.get('w'), 2)
  check(entries.get('r'), 3)
})

test('proven conic incidence reduces joins and recovers the cubic Simson line bound', () => {
  const source = 'A=(0,0)\nB=(4,0)\nC=(0,3)\nw=Circle(A,B,C)\nP=Point(w)\nQ=P\nab=Line(A,B)\nac=Line(A,C)\nF=Foot(Q,ab)\nG=Foot(P,ac)\ns=Line(F,G)\na=Line(Q,A)'
  const { entries } = analyze(source, 2, { x: 4, y: 3 })
  check(entries.get('F'), 2)
  check(entries.get('G'), 2)
  check(entries.get('s'), 3)
  check(entries.get('a'), 1)
  const doubled = analyze(source, 4, { x: 4, y: 3 }).entries
  check(doubled.get('s'), 6)
  check(doubled.get('a'), 2)
})

test('three-point feet propagate the same degree as feet on explicit lines', () => {
  const { entries } = analyze('A=(0,0)\nB=(4,0)\nC=(0,3)\nl=Line(A,B)\nP=Point(l)\nF=Foot(P,A,C)\nE=Foot(P,Line(A,C))\nG=Foot(C,A,P)\nH=Foot(C,Line(A,P))\nI=Foot(B,P,C)\nJ=Foot(B,Line(P,C))', 1, {x:2,y:0})
  for (const [short, explicit, degree] of [['F','E',1], ['G','H',0], ['I','J',2]]) {
    check(entries.get(short), degree, degree === 0 ? 'exact' : 'bound')
    check(entries.get(explicit), degree, degree === 0 ? 'exact' : 'bound')
  }
})

test('coordinate overlap alone never grants an incidence cancellation', () => {
  const { entries } = analyze('A=(0,0)\nB=(4,0)\nC=(0,3)\nw=Circle(A,B,C)\nP=Point(w)\nD=(0,0)\na=Line(P,D)\nab=Line(D,B)\nac=Line(D,C)\nF=Foot(P,ab)\nG=Foot(P,ac)\ns=Line(F,G)', 2, { x: 4, y: 3 })
  check(entries.get('a'), 2)
  check(entries.get('s'), 4)
})

test('fixed line-path joins have degree zero when incidence is proven', () => {
  const { entries } = analyze('A=(0,0)\nB=(4,0)\nl=Line(A,B)\nP=Point(l)\nm=Line(P,A)', 1, { x: 2, y: 0 })
  check(entries.get('m'), 0, 'exact')
})

test('rejects variable radicals, moving Point paths, graph coefficients, and unsupported conic branches', () => {
  const { entries } = analyze('l=Graph("y=0")\nP=Point(l)\nu=P.x\nr=sqrt(u*u+1)\nQ=(r,1)\nw=Circle(P,2)\nR=Point(w)\ng=Graph("x=P.x")\nS=Intersect(w,l)\nf=sin(u)', 1, { x: 1, y: 0 })
  for (const name of ['r', 'Q', 'R', 'g', 'S', 'f']) assert.equal(entries.get(name)?.status, 'unsupported', name)
  check(entries.get('u'), 1)
})

test('list indexing is zero based and carries selected object bounds', () => {
  const { entries } = analyze('l=Graph("y=0")\nP=Point(l)\nA=(1,1)\nxs=[A,P]\nQ=xs[1]\nR=xs[0]\nu=Q.x\nY=(u^(-2),u+1)', 1, { x: 2, y: 0 })
  check(entries.get('Q'), 1, 'exact')
  check(entries.get('R'), 0, 'exact')
  assert.equal(entries.get('xs').status, 'unsupported')
  check(entries.get('Y'), 3)
})

test('restrictions taint explicit targets and downstream objects, including paths', () => {
  const source = 'l=Graph("y=0")\nP=Point(l)\nR=(0,1)\nQ=R\nRestrict(Q,R.x==P.x)\nS=Midpoint(Q,(0,0))\nc=Circle(Q,1)\nT=Point(c)'
  const { document, entries } = analyze(source, 1, { x: 2, y: 0 })
  assert.deepEqual(getMovingPointDrivers(source, document.result).map(driver => driver.name), ['P'])
  for (const name of ['R', 'Q', 'S', 'c', 'T']) assert.equal(entries.get(name)?.status, 'unsupported', name)
})

test('analysis leaves source, stored inputs, and branch history unchanged', () => {
  const { document, driver } = analyze('A=(0,0)\nw=Circle(A,2)\nP=Point(w)\nQ=Midpoint(P,A)', 2)
  const before = document.snapshot(), result = document.result
  const first = analyzeMovingPoints(document.source, result, driver.row, 2)
  const second = analyzeMovingPoints(document.source, result, driver.row, 2)
  assert.deepEqual(first, second)
  assert.deepEqual(document.snapshot(), before)
  assert.equal(document.result, result)
})


test('transforms and unary minus never reuse incident source point identities', () => {
  const { entries } = analyze('A=(1,0)\nB=(4,0)\nC=(1,3)\nO=(0,0)\nw=Circle(A,B,C)\nP=Point(w)\na=Line(P,-A)\nb=Line(P,Reflect(A,O))\nc=Line(Translate(P,(1,0)),A)\nd=Line(-P,A)\ne=Line(P,Rotate(A,90,O))', 2, { x: 4, y: 3 })
  for (const name of ['a', 'b', 'c', 'd', 'e']) check(entries.get(name), 2)
})

test('a variable exponent stays unsupported even at an integer current value', () => {
  const { entries } = analyze('l=Graph("y=0")\nP=Point(l)\ne=P.x\nu=(P.x+1)^e\nQ=(u,1)', 1, { x: 2, y: 0 })
  assert.equal(entries.get('u').status, 'unsupported')
  assert.equal(entries.get('Q').status, 'unsupported')
})

test('unsupported list siblings and unrelated source errors preserve independent results', () => {
  const { entries } = analyze('l=Graph("y=0")\nP=Point(l)\nbad=(\nu=sqrt(P.x*P.x+1)\nxs=[(u,1),P]\nQ=xs[1]\nM=Midpoint(Q,(1,1))', 1, { x: 2, y: 0 })
  assert.equal(entries.get('xs').status, 'unsupported')
  check(entries.get('Q'), 1, 'exact')
  check(entries.get('M'), 1)
})


test('fixed Cartesian support does not make a moving stored-point frame fixed', () => {
  const { entries } = analyze('A=(0,0)\nB=(4,0)\nl=Line(A,B)\nP=Point(l)\nm=Line(A,P)\nQ=Point(m)\nR=Point(Line(A,P))\ns=Segment(A,P)\nM=Center(s)', 1, { x: 2, y: 0 })
  check(entries.get('m'), 0, 'exact')
  for (const name of ['Q', 'R', 'M']) assert.equal(entries.get(name)?.status, 'unsupported', name)
})
