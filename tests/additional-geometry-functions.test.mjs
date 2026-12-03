/* Directed ratios, vector operations, boundary queries, and bounded curve measurements. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { formatValue } = await import(moduleUrl('src/utils/format-value.ts'))
const close = (a, b, epsilon = 1e-10) => assert.ok(Math.abs(a - b) <= epsilon, `${a} ≠ ${b}`)
function evaluate(source) {
  const result = runProgram(source)
  assert.deepEqual(result.errors, [], source)
  return result.variables
}

test('ratios match directed definitions and the GeoGebra cross-ratio convention', () => {
  for (const scale of [1e-150, 1, 1e150]) {
    const points = [-1, 1, 3, 4].map(t => `(${t * scale},${(2 * t + 1) * scale})`)
    const [a, b, c, d] = points
    const values = evaluate(`r=CrossRatio(${a},${b},${c},${d})\ns=CrossRatio(${b},${a},${c},${d})\nt=AffineRatio(${a},${b},${d})`)
    close(values.get('r').value, 1.2)
    close(values.get('s').value, 1 / 1.2)
    close(values.get('t').value, 2.5)
  }
  const v = evaluate(`A=(0,0)
B=(4,0)
C=RatioPoint(A,B,0.25)
D=HarmonicConjugate(A,B,C)
r=CrossRatio(A,B,C,D)
q=RatioPoint(A,B,-2)
same=CrossRatio(A,B,C,C)`)
  assert.deepEqual(v.get('D').point, { x: -2, y: 0 })
  assert.equal(v.get('r').value, -1)
  assert.deepEqual(v.get('q').point, { x: -8, y: 0 })
  assert.equal(v.get('same').value, 1)
  // A projective coordinate change preserves the cross ratio.
  const t = x => x / (x + 5)
  const mapped = [-1, 1, 3, 4].map(x => `(${t(x)},0)`).join(',')
  close(evaluate(`r=CrossRatio(${mapped})`).get('r').value, 1.2)
})

test('vector lengths, scalar products, and supporting-line directions return fixed values', () => {
  const v = evaluate(`u=(3,4)
v=(-4,3)
d=Dot(u,v)
c=Cross(u,v)
l=Length(u)
n=UnitVector(u)
p=PerpendicularVector(u)
g=Line((10,10),(13,14))
ng=UnitVector(g)
pg=PerpendicularVector(g)
s=Slope(g)
perp=IsPerpendicular(g,Line((0,0),v))
parallel=IsPerpendicular(g,g)
tiny=UnitVector((1e-200,1e-200))
large=UnitVector((1e308,1e308))`)
  assert.equal(v.get('d').value, 0)
  assert.equal(v.get('c').value, 25)
  assert.equal(v.get('l').value, 5)
  assert.deepEqual(v.get('n').point, { x: 0.6, y: 0.8 })
  assert.deepEqual(v.get('n'), v.get('ng'))
  assert.deepEqual(v.get('p').point, { x: -4, y: 3 })
  assert.deepEqual(v.get('p'), v.get('pg'))
  close(v.get('s').value, 4 / 3)
  assert.equal(formatValue(v.get('perp')), 'true')
  assert.equal(formatValue(v.get('parallel')), 'false')
  assert.deepEqual(v.get('tiny'), v.get('large'))
})

test('polygon queries preserve boundary order, orientation, concavity, and one-based indices', () => {
  for (const type of ['Polygon', 'Region']) for (const reverse of [false, true]) {
    const points = ['(0,0)', '(4,0)', '(4,4)', '(2,2)', '(0,4)']
    if (reverse) points.reverse()
    const v = evaluate(`p=${type}(${points.join(',')})\nq=p\na=SignedArea(q)\nl=Perimeter(p)\ns=Semiperimeter(q)\nv=Vertex(q,4)\ne=Side(p,5)\nangles=InteriorAngles(p)`)
    close(v.get('a').value, reverse ? -12 : 12)
    close(v.get('l').value, 12 + 4 * Math.SQRT2)
    close(v.get('s').value, 6 + 2 * Math.SQRT2)
    assert.deepEqual(v.get('v').point, reverse ? { x: 4, y: 0 } : { x: 2, y: 2 })
    assert.equal(v.get('e').parameterization.segment, true)
    const angles = v.get('angles').items.map(value => value.value)
    const expected = reverse ? [45, 270, 45, 90, 90] : [90, 90, 45, 270, 45]
    angles.forEach((a, i) => close(a, expected[i]))
    close(angles.reduce((sum, a) => sum + a, 0), 540)
  }
  const tiny = evaluate('angles=InteriorAngles(Region((0,0),(1e-200,0),(0,1e-200)))')
  tiny.get('angles').items.forEach((value, i) => close(value.value, [90,45,45][i]))
})

test('curve measurements and closest points respect segments, rays, major arcs, and empty curves', () => {
  const v = evaluate(`c=Circle((0,0),2)
d=Diameter(c)
circumference=Length(c)
s=Segment((0,0),(3,4))
segmentLength=Length(s)
p=ClosestPoint((8,8),s)
ray=ClosestPoint((-4,1),Ray((0,0),(1,0)))
arc=MajorArc((2,0),(0,2),(0,-2))
arcLength=ArcLength(arc)
length=Length(arc)
sector=SectorArea(arc)
nearest=ClosestPoint((-2,0),MinorArc((2,0),(0,2),(0,-2)))
zero=Diameter(Circle((0,0),0))`)
  assert.equal(v.get('d').value, 4)
  close(v.get('circumference').value, 4 * Math.PI)
  assert.equal(v.get('segmentLength').value, 5)
  assert.deepEqual(v.get('p').point, { x: 3, y: 4 })
  close(v.get('ray').point.x, 0); close(v.get('ray').point.y, 0)
  close(v.get('arcLength').value, 3 * Math.PI)
  close(v.get('length').value, 3 * Math.PI)
  close(v.get('sector').value, 3 * Math.PI)
  close(v.get('nearest').point.x, 0)
  close(Math.abs(v.get('nearest').point.y), 2)
  assert.equal(v.get('zero').value, 0)
})

test('undefined and invalid inputs fail only their row and dependents', () => {
  const invalid = [
    'CrossRatio((0,0),(1,0),(1,0),(2,0))', 'CrossRatio((0,0),(1,0),(2,0),(0,0))',
    'CrossRatio((0,0),(1,0),(2,1),(3,0))', 'CrossRatio((0,0),(1,0),2,(3,0))',
    'AffineRatio((0,0),(0,0),(1,0))', 'HarmonicConjugate((0,0),(4,0),(2,0))',
    'HarmonicConjugate((0,0),(4,0),(1,1))', 'RatioPoint((0,0),2,0.5)',
    'UnitVector((0,0))', 'Dot((1,0),2)', 'Cross(1,(1,0))', 'PerpendicularVector(2)',
    'Length(Line((0,0),(1,0)))', 'Length(Ray((0,0),(1,0)))',
    'Diameter(Graph("x^2+2y^2=1"))', 'ArcLength(Circle((0,0),2))', 'SectorArea(2)',
    'Slope(Line((0,0),(0,1)))', 'ClosestPoint((0,0),Graph("x^2+y^2=-1"))',
    'IsPerpendicular((1,0),(0,1))', 'Vertex(Region((0,0),(1,0),(0,1)),0)',
    'Side(Polygon((0,0),(1,0),(0,1)),4)', 'Vertex(Region((0,0),(1,0),(0,1)),1.5)',
    'InteriorAngles(Region((0,0),(1,0),(2,0)))',
    'InteriorAngles(Region((0,0),(4,4),(0,4),(3,0)))',
    'SignedArea(Circle((0,0),2))', 'Perimeter((1,2))', 'Semiperimeter(2)',
    'SignedArea(InversionImage(Region((1,1),(2,1),(1,2)),(0,0),1))',
  ]
  for (const call of invalid) {
    const result = runProgram(`bad=${call}\ndependent=bad\nindependent=42`)
    assert.deepEqual(result.errors.map(error => error.row), [1, 2], call)
    assert.equal(result.variables.get('independent').value, 42)
  }
  for (const name of ['CrossRatio','AffineRatio','HarmonicConjugate','RatioPoint','Dot','Cross',
    'UnitVector','PerpendicularVector','Length','Perimeter','Semiperimeter','SignedArea','Vertex','Side',
    'InteriorAngles','IsPerpendicular','Diameter','ArcLength','SectorArea','Slope','ClosestPoint']) {
    assert.equal(runProgram(`${name}=1`).errors[0].kind, 'syntax', name)
    assert.equal(runProgram(`${name}()`).errors[0].kind, 'value', name)
  }
})

test('ratios and nearest points reevaluate with prepared point drags, snapshots, and rollback', () => {
  const document = createDocument(`A=Point()
B=(4,0)
C=(1,0)
D=HarmonicConjugate(A,B,C)
r=CrossRatio(A,B,C,D)
s=AffineRatio(A,B,C)
g=Segment(A,B)
P=ClosestPoint((0,2),g)`)
  const before = document.snapshot(), dependencies = document.result.dependencyGraph
  const move = document.beginPointMove(1)
  move.move({ x: -2, y: 0 })
  assert.deepEqual(document.result.errors.map(error => error.row), [4, 5])
  move.move({ x: -1, y: 0 })
  assert.deepEqual(document.result.errors, [])
  close(document.result.variables.get('r').value, -1)
  close(document.result.variables.get('s').value, 0.4)
  assert.equal(document.result.dependencyGraph, dependencies)
  assert.equal(document.beginPointMove(4), undefined)
  assert.equal(document.beginPointMove(8), undefined)
  const moved = document.snapshot()
  move.cancel()
  assert.deepEqual(document.snapshot(), before)
  document.restore(moved)
  close(document.result.variables.get('s').value, 0.4)
})

test('perpendicular predicates remain continuous conditions usable by the restriction solver', () => {
  const v = evaluate('A=(0,0)\nB=(4,0)\nP=(2,3)\ng=Line(A,B)\nh=Line(A,P)\nRestrict(P,IsPerpendicular(g,h))\nflag=IsPerpendicular(g,h)')
  assert.equal(formatValue(v.get('flag')), 'true')
  close(v.get('P').point.x, 0, 1e-7)
})
