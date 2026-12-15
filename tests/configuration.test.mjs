/* Numerical wizard solutions, constrained parameters, precision and isolated trials. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { configurationConditions, configurationResiduals } = await import(moduleUrl('src/language/configuration.ts'))
const { conditionsHold } = await import(moduleUrl('src/geometry/conditions.ts'))
const { configurationSearch } = await import(moduleUrl('src/geometry/configuration-search.ts'))
const { configurationCenter } = await import(moduleUrl('src/geometry/configuration-equivalence.ts'))
const { encodeWorkspace, decodeWorkspace } = await import(moduleUrl('src/workspace-storage.ts'))

function verify(document, source) {
  assert.ok(conditionsHold(configurationResiduals(configurationConditions(source), document.result)), source)
}

test('wizard conditions accept single equals, including in chains and nested expressions', () => {
  for (const [single, double] of [
    ['AB=6', 'AB==6'],
    ['B.y = C.y < A.y', 'B.y == C.y < A.y'],
    ['(A.x=0) && B.y>=0 && C.y!=0', '(A.x==0) && B.y>=0 && C.y!=0'],
    ['Distance(A,Graph("y=0"))=1', 'Distance(A,Graph("y=0"))==1'],
  ]) {
    assert.deepEqual(configurationConditions(single), configurationConditions(double))
  }
  assert.throws(() => configurationConditions('1=1\nA.x='), /Line 2: Expected an expression at column 5/)
})

test('wizard conditions accept !=, >=, and <= with the usual comparison semantics', () => {
  const document = createDocument('A=(0,0)\nB=(3,4)')
  verify(document, 'AB!=0\nA.x<=B.x\nB.y>=A.y\nA.x<=0 && A.x>=0')
  for (const condition of ['AB!=5', 'A.x>=B.x', 'B.y<=A.y']) {
    assert.equal(conditionsHold(configurationResiduals(configurationConditions(condition), document.result)), false, condition)
  }
})

test('joint lengths, angles and inequalities solve from collapsed points without mutating the live document', async () => {
  const doc = createDocument('A=Point()\nB=Point()\nC=Point()\nunused=(123+0,456)\nt=Polygon(A,B,C)')
  const before = doc.snapshot(), result = doc.result
  const conditions = 'AB==3\nB C==4\nAC==5\nAngle(A,B,C)==90\nA.x<=B.x'
  const candidates = await doc.configurations(conditions, { limit: 3, countTranslations: true })
  assert.equal(candidates.length, 3)
  assert.deepEqual(doc.snapshot(), before)
  assert.equal(doc.result, result)
  for (const candidate of candidates) {
    doc.restore(candidate)
    verify(doc, conditions)
    assert.deepEqual(doc.getPoint('unused'), { x: 123, y: 456 })
    assert.deepEqual(doc.result.errors, [])
  }
})

test('a coordinate inequality finds upright configurations from a rotated starting diagram', async () => {
  const construction = `d, a, b, t = Polygon(A, B, D)
C=Intersect(PerpendicularLine(B,AB),PerpendicularLine(D,AD))

w=Circle(A,B,D)
H=Foot(A,BD)

S=Point(Segment(A,B))
T=Point(Segment(A,D))

Restrict(S,Angle(C,H,S)-Angle(C,S,B)==90)
Restrict(T,Angle(T,H,C)-Angle(D,T,C)==90)

c = Segment(S, H)
e = Segment(H, T)
f = Segment(H, C)
g = Angle(C, H, S)
h = Angle(T, H, C)
i = Segment(S, C)
j = Segment(C, T)

k = Angle(C, S, B)
l = Angle(C, T, D)
m = Line(A, D)
n = Line(A, B)

T'=Intersect(PerpendicularLine(H,HT),AD)
S'=Intersect(PerpendicularLine(H,HS),AB)

o = Segment(S', H)
p = Segment(H, T')

IsogonalConjugate(H,S',S,T,T')
q = Circle(T, H, C)
r = Circle(S, H, C)

Angle(T',S',H)
Angle(D,H,T)

s = Segment(T, S)
F_2=Foot(H,ST)
F_1=FOot(H,AB)

u = Segment(F_1, H)
v = Segment(F_2, H)
z1, z2, z3, z4, z = Polygon(S', S, T, T')
a1 = Segment(B, C)
b1 = Segment(C, D)`
  const equalities = "ST == 2\nS'T' == 7\nS.y == T.y"
  const conditions = equalities + "\nS.y > S'.y"
  const restrictions = 'Angle(C,H,S)-Angle(C,S,B)==90\nAngle(T,H,C)-Angle(D,T,C)==90'
  const triangle = [['A', 5.182, -1.502], ['B', -3.642, -1.502], ['D', -0.4425, 4.165]]
  for (const degrees of [0, 240]) {
    const angle = degrees * Math.PI / 180
    const points = triangle.map(([name, x, y]) =>
      `${name}=(${x * Math.cos(angle) - y * Math.sin(angle)},${x * Math.sin(angle) + y * Math.cos(angle)})`)
    const doc = createDocument([...points, construction].join('\n'))
    const starts = [doc.snapshot()]
    if (degrees) {
      assert.ok(doc.getPoint('S').y < doc.getPoint("S'").y)
      assert.equal((await doc.configurations(equalities, { limit: 3 })).length, 3)
    } else {
      const candidates = await doc.configurations(equalities)
      const upsideDown = candidates.find(candidate => {
        doc.restore(candidate)
        return doc.getPoint('S').y < doc.getPoint("S'").y - 1
      })
      assert.ok(upsideDown, 'an equality-only result starts upside down')
      starts.push(upsideDown)
    }
    for (const start of starts) {
      doc.restore(start)
      const before = doc.snapshot()
      const candidates = await doc.configurations(conditions, { limit: 3 })
      assert.equal(candidates.length, 3, `starting rotation ${degrees}°`)
      assert.deepEqual(doc.snapshot(), before)
      for (const candidate of candidates) {
        doc.restore(candidate)
        verify(doc, conditions + '\n' + restrictions)
        assert.ok(doc.getPoint('S').y > doc.getPoint("S'").y)
        assert.deepEqual(doc.result.errors, [])
      }
    }
  }
})

test('a line-restricted circle configuration is recovered from distorted or undefined starting diagrams', async () => {
  const source = `A = (-3.126,2.041)
B = (-3.394,-1.507)
C = (-2.932,-2.244)
c, a, b, t = Polygon(A, B, C)
G=Centroid(A,B,C)
D=Point(Line(A,B))
w=Circle(B,D,C)
E=Intersect(AC,w)
Restrict(D,GD==GE)
P=Foot(A,BC)
X=Intersect(Segment(A,P),w)
Y=Intersect(AX,Circle(B,X,C),2)
Circumradius(C,E,B)`
  const lengths = 'AX==3\nAY==10\nAG==4'
  const upright = lengths + '\nB.y == C.y < A.y'
  const starts = [
    { label: 'original', conditions: lengths, moves: [] },
    { label: 'original with upright condition', conditions: upright, moves: [] },
    { label: 'distorted', conditions: lengths, moves: [[3, 1, 4], [2, -6, 2]] },
    { label: 'upside down', conditions: upright, moves: [[1, 3, -6], [2, -3, 0], [3, 2, 0]] },
    { label: 'coincident', conditions: upright, moves: [[2, -2.932, -2.244]] },
  ]
  for (const { label, conditions, moves } of starts) {
    const doc = createDocument(source)
    for (const [row, x, y] of moves) assert.ok(doc.beginPointMove(row).move({ x, y }))
    const before = doc.snapshot()
    const candidates = await doc.configurations(conditions)
    assert.deepEqual(doc.snapshot(), before)
    assert.equal(candidates.length, 1, `unique configuration from the ${label} diagram`)
    doc.restore(candidates[0])
    assert.deepEqual(doc.result.errors, [])
    verify(doc, conditions + '\nGD==GE\nAB==4*sqrt(3)\nAC==AB\nBC==AB\nCircumradius(C,E,B)==3.5')
  }
})

test('a slope condition preserves the freedom to rotate a starting diagram', async () => {
  const doc = createDocument('A=(2,1)\nB=(4,5)')
  const conditions = 'AB==3\nSlope(AB)==0'
  const [candidate] = await doc.configurations(conditions, { limit: 1 })
  assert.ok(candidate)
  doc.restore(candidate)
  verify(doc, conditions)
})

test('numeric length targets set a search scale even when the initial points coincide', async () => {
  const doc = createDocument('A=Point()\nB=Point()')
  const conditions = 'AB==1000000'
  const [candidate] = await doc.configurations(conditions, { limit: 1 })
  assert.ok(candidate)
  doc.restore(candidate)
  verify(doc, conditions)
})

test('explicit alignment quotients out rotations and keeps the two reflected triangle shapes', async () => {
  const source = 'A=(2,1)\nB=(4,5)\nC=(3,2)'
  const lengths = 'AB==3\nBC==4\nAC==5'
  for (const [direction, axis] of [['horizontal', 'y'], ['vertical', 'x']]) {
    const doc = createDocument(source)
    const alignment = { direction, first: 'A', second: 'B' }
    const candidates = await doc.configurations(lengths, { alignment, countRotations: true, countReflections: true })
    assert.equal(candidates.length, 2, direction)
    const handedness = new Set()
    for (const candidate of candidates) {
      doc.restore(candidate)
      verify(doc, lengths + `\nA.${axis}==B.${axis}`)
      const a = doc.getPoint('A'), b = doc.getPoint('B'), c = doc.getPoint('C')
      handedness.add(Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)))
    }
    assert.deepEqual(handedness, new Set([-1, 1]), direction)
  }
})

test('one-dimensional circle, segment and moving-curve inputs stay constrained; aliases and computed points stay fixed', async () => {
  const doc = createDocument('A=(0,0)\nB=(4,0)\nc=Circle(A,4)\nP=Point(c)\nQ=Point(Segment(A,B))\nR=P\nF=A+B')
  const conditions = 'A.x==0\nA.y==0\nB.x==4\nB.y==0\nPB==4\nAQ==2\nR.y>0\nF.x==4'
  const candidates = await doc.configurations(conditions, { limit: 2 })
  assert.ok(candidates.length >= 1)
  for (const candidate of candidates) {
    doc.restore(candidate)
    verify(doc, conditions)
    assert.deepEqual(doc.getPoint('P'), doc.getPoint('R'))
    assert.ok(Math.abs(Math.hypot(doc.getPoint('P').x, doc.getPoint('P').y) - 4) < 1e-8)
    assert.ok(Math.abs(doc.getPoint('Q').y) < 1e-8)
    assert.ok(candidate.byLine.get(4).parameters.some(p => p.kind === 'conic'))
    assert.ok(candidate.byLine.get(5).parameters.some(p => p.kind === 'line'))
    assert.equal(doc.result.editablePoints.has(7), false)
  }
})

test('solved literal precision survives edits, snapshots, refreshes and drag rollback', async () => {
  const doc = createDocument('A=(0,0)\nB=(1,0)\nC=(0,1)')
  const conditions = 'AB==1\nBC==1\nCA==1\nA.x==0\nA.y==0\nB.x==1\nB.y==0\nC.y>0'
  const [candidate] = await doc.configurations(conditions, { limit: 1 })
  assert.ok(candidate)
  doc.restore(candidate)
  verify(doc, conditions)
  assert.match(doc.source, /0\.866/)
  const exact = doc.getPoint('C')
  doc.updateSource(doc.source + '\nn=1')
  assert.deepEqual(doc.getPoint('C'), exact)
  const move = doc.beginPointMove(3)
  move.move({ x: 2.222222, y: 3.333333 })
  assert.deepEqual(doc.getPoint('C'), { x: 2.222, y: 3.333 })
  move.cancel()
  assert.deepEqual(doc.getPoint('C'), exact)
  const state = { document: doc.snapshot(), attributes: { named: new Map(), byLine: new Map() },
    view: { center: { x: 0, y: 0 }, scale: 60 }, axesVisible: true, sliderPositions: new Map() }
  const restored = createDocument()
  restored.restore(decodeWorkspace(encodeWorkspace(state)).document)
  assert.deepEqual(restored.getPoint('C'), exact)
  verify(restored, conditions)
  assert.throws(() => decodeWorkspace(encodeWorkspace(state).replace('"retainPrecision":true', '"retainPrecision":"yes"')))
})

test('contradictions, immovable calculated points and impossible segment conditions return an empty list', async () => {
  for (const [source, conditions] of [
    ['A=Point()\nB=Point()', 'AB==1\nAB==2'],
    ['A=(0+0,0)\nB=(1+0,0)', 'AB==6'],
    ['P=Point(Segment((0,0),(1,0)))', 'P.x==2'],
  ]) {
    const doc = createDocument(source), before = doc.snapshot()
    assert.deepEqual(await doc.configurations(conditions), [])
    assert.deepEqual(doc.snapshot(), before)
  }
})

test('predicate conditions and existing Restrict commands are verified jointly', async () => {
  const doc = createDocument('A=(0,0)\nB=(2,0)\nP=Point()\nRestrict(P,PA==3)\nQ=Point()')
  const conditions = 'AB==2\nPQ==4\nIsCollinear(A,P,Q)\nQ.y>=0'
  const candidates = await doc.configurations(conditions, { limit: 1 })
  assert.equal(candidates.length, 1)
  doc.restore(candidates[0])
  verify(doc, conditions)
  assert.deepEqual(doc.result.errors, [])
  assert.ok(Math.abs(Math.hypot(doc.getPoint('P').x - doc.getPoint('A').x, doc.getPoint('P').y - doc.getPoint('A').y) - 3) < 1e-7)
})

test('condition diagnostics are row-scoped and cancelled searches stop within the evaluation budget', async () => {
  const doc = createDocument('A=Point()')
  await assert.rejects(doc.configurations('A.x==0\nA.y=='), /Line 2:/)
  await assert.rejects(doc.configurations('A.x==0\nmissing==2'), /Line 2: Undefined variable/)
  await assert.rejects(doc.configurations('A.x==0\n\nmissing==2'), /Line 3: Undefined variable/)
  await assert.rejects(doc.configurations('6'), /Expected a comparison/)
  assert.deepEqual(await doc.configurations('A.x==1', { cancelled: () => true }), [])
  let calls = 0, yields = 0, cancelled = false
  await configurationSearch(2, () => { calls++; return [{ value: 1, relation: 'equal' }] }, () => false,
    { maxEvaluations: 20, yieldControl: async () => { yields++; if (yields > 3) cancelled = true }, cancelled: () => cancelled })
  assert.ok(calls > 0 && calls <= 20)
  assert.ok(cancelled)
})

test('independent degenerate line-pair component choices are explored together', async () => {
  const doc = createDocument('P=Point(Graph("x^2=1"))\nQ=Point(Graph("x^2=1"))')
  const conditions = 'P.x==-1\nQ.x==-1\nP.y==2\nQ.y==-2'
  const [candidate] = await doc.configurations(conditions, { limit: 1 })
  assert.ok(candidate)
  doc.restore(candidate)
  verify(doc, conditions)
})

test('proper conic branches and moving curve frames retain the selected Cartesian configuration', async () => {
  for (const [source, conditions] of [
    ['P=Point(Graph("x^2/9-y^2/4=1"))', 'P.x==-5\nP.y==8/3'],
    ['P=Point(Graph("y=x^2"))', 'P.x==2\nP.y==4'],
    ['O=(2,1)\nP=Point(Circle(O,3))', 'O.x==5\nO.y==-2\nP.x==5\nP.y==1'],
  ]) {
    const doc = createDocument(source)
    const [candidate] = await doc.configurations(conditions, { limit: 1 })
    assert.ok(candidate, source)
    doc.restore(candidate)
    verify(doc, conditions)
    assert.deepEqual(doc.result.errors, [])
    const row = source.split('\n').length
    assert.equal(candidate.byLine.get(row).parameters.length, 1)
  }
})

test('solutions at segment and arc endpoints retain bounded parameters', async () => {
  const doc = createDocument('P=Point(Segment((0,0),(1,0)))\nQ=Point(MinorArc((1,0),(0,1),(-1,0)))')
  const conditions = 'P.x==1\nQ.x==-1\nQ.y==0'
  const [candidate] = await doc.configurations(conditions, { limit: 1 })
  assert.ok(candidate)
  doc.restore(candidate)
  verify(doc, conditions)
  const parameter = candidate.byLine.get(1).parameters[0].value
  assert.ok(parameter <= 1 && parameter >= 1 - 1e-8, 'the solved endpoint stays within the segment bounds')
})

test('ordinary literal drags preserve dormant Point() constructor history', () => {
  const doc = createDocument('P=Point()')
  doc.beginPointMove(1).move({ x: 5, y: 6 })
  doc.updateSource('P=(1,2)')
  doc.beginPointMove(1).move({ x: 3, y: 4 })
  doc.updateSource('P=Point()')
  assert.deepEqual(doc.getPoint('P'), { x: 5, y: 6 })
})

test('translations, rotations and reflected triangle solutions count once', async () => {
  const doc = createDocument('A=Point()\nB=Point()\nC=Point()')
  const conditions = 'AB==3\nBC==4\nAC==5'
  const candidates = await doc.configurations(conditions)
  assert.equal(candidates.length, 1)
  doc.restore(candidates[0])
  verify(doc, conditions)
})

test('noncongruent solutions remain available, including positions relative to fixed points', async () => {
  const doc = createDocument('A=(0+0,0)\nB=(1+0,1)\nP=Point()')
  const conditions = 'P.x==0\nP.y^2==1\nPB>0'
  const candidates = await doc.configurations(conditions)
  assert.equal(candidates.length, 2)
  const distances = candidates.map(candidate => {
    doc.restore(candidate)
    verify(doc, conditions)
    return Math.hypot(doc.getPoint('P').x - 1, doc.getPoint('P').y - 1)
  })
  assert.ok(distances.some(d => Math.abs(d - 1) < 1e-6))
  assert.ok(distances.some(d => Math.abs(d - Math.sqrt(5)) < 1e-6))
})

test('counting rotations, reflections and translations changes the distinct solution list', async () => {
  const doc = createDocument('A=Point()\nB=Point()\nC=Point()')
  const conditions = 'AB==3\nBC==4\nAC==5'
  assert.equal((await doc.configurations(conditions)).length, 1)
  assert.equal((await doc.configurations(conditions, { countReflections: true })).length, 2)
  for (const options of [{ countRotations: true }, { countTranslations: true }]) {
    assert.equal((await doc.configurations(conditions, { ...options, limit: 3 })).length, 3)
  }
})

test('translation-equivalent results move their actual coordinates to the origin; coordinate pins remain valid', async () => {
  const source = 'A=(-55,-94)\nB=(-60,-110)\nC=(-31,-115)\nD=Point(Circle(A,B,C))'
  const conditions = 'AB==3\nBC==4\nAC==5'
  const doc = createDocument(source)
  const [candidate] = await doc.configurations(conditions, { limit: 1 })
  assert.ok(candidate)
  assert.equal(doc.source, source, 'search does not move the live drawing')
  doc.restore(candidate)
  verify(doc, conditions)
  const center = configurationCenter([...doc.result.lineValues.values()].filter(v => v.kind === 'point').map(v => v.point))
  assert.ok(Math.hypot(center.x, center.y) < 1e-6)
  const kept = createDocument('A=(-55,-94)\nB=(-60,-110)')
  const [positioned] = await kept.configurations('AB==6', { limit: 1, countTranslations: true })
  kept.restore(positioned)
  assert.ok(Math.hypot(kept.getPoint('A').x, kept.getPoint('A').y) > 20)
  const pinned = createDocument('A=(8,12)\nB=(9,12)')
  const pins = 'A.x==8\nA.y==12\nAB==6'
  const [fixed] = await pinned.configurations(pins, { limit: 1 })
  assert.ok(fixed)
  pinned.restore(fixed)
  verify(pinned, pins)
  const anchored = createDocument('P=(10,0)\nc=Circle((0,0),5)')
  const [outside] = await anchored.configurations('Distance(P,c)==5', { limit: 1 })
  anchored.restore(outside)
  assert.deepEqual(anchored.getPoint('P'), { x: 10, y: 0 }, 'centering cannot change a fixed circle or move the point inside it')
})

const inradiusConstruction = `A = (-55.24,-94.24)
B = (-59.95,-110)
C = (-31.32,-115.8)
D=Point(Circle(A,B,C))
Restrict(D,AD+BC==AB+CD)
w=Circle(A,B,C)
a1, a2, a3, a4, a = Polygon(A, B, C, D)
X=Intersect(Line(B,A),Line(C,D))
Y=Intersect(Line(A,D),Line(B,C))
ay=Segment(A,Y)
by=Segment(B,Y)
ax=Segment(A,X)
dx=Segment(D,X)`

test('the inradius construction solves its existing Restrict jointly and centers verified snapshots', async () => {
  const conditions = 'Inradius(X,A,D)==5\nInradius(Y,A,B)==6\nInradius(X,B,C)==10.'
  const doc = createDocument(inradiusConstruction), before = doc.snapshot()
  const candidates = await doc.configurations(conditions)
  assert.ok(candidates.length >= 1)
  assert.deepEqual(doc.snapshot(), before)
  for (const candidate of candidates) {
    doc.restore(candidate)
    assert.deepEqual(doc.result.errors, [])
    verify(doc, conditions + '\nAD+BC==AB+CD')
    const center = configurationCenter(['A','B','C','D','X','Y'].map(name => doc.getPoint(name)))
    assert.ok(Math.hypot(center.x, center.y) < 1e-6)
  }
})

test('two inradius constraints leave a family of twenty verified quadrilateral configurations', async () => {
  const doc = createDocument(inradiusConstruction + '\nr=Inradius(X,B,C)')
  const conditions = 'Inradius(X,A,D)==5\nInradius(Y,A,B)==6'
  const candidates = await doc.configurations(conditions)
  assert.equal(candidates.length, 20)
  const remainingRadii = []
  for (const candidate of candidates) {
    doc.restore(candidate)
    assert.deepEqual(doc.result.errors, [])
    verify(doc, conditions + '\nAD+BC==AB+CD')
    remainingRadii.push(doc.result.variables.get('r').value)
  }
  assert.ok(Math.max(...remainingRadii) - Math.min(...remainingRadii) > 0.1)
})

test('unsatisfied or invalid existing restrictions cannot pass through the joint solve', async () => {
  const doc = createDocument('P=Point()\nRestrict(P,P.x==0)\nRestrict(P,P.x==1)')
  assert.deepEqual(await doc.configurations('P.y==0'), [])
})

test('coupled angle and containment restrictions find narrow configurations with prescribed triangle sides', async () => {
  const source = `A = (-3.033,4.061)
B = (-4.447, -0.3938)
C = (3.14, -0.396)
c, a, b, t = Polygon(A, B, C)
M = Center(c)
N = Center(b)
K = Point()
L = Point()
Restrict(K,IsContained(K,Region(B,M,C)))
Restrict(L,IsContained(L,Region(B,N,C)))
Restrict(K,IsContained(K,Region(B,L,A)))
Restrict(L,IsContained(L,Region(A,C,K)))
Restrict(K,Angle(K,B,A)==Angle(A,C,L))
Restrict(K,Angle(L,B,K)==Angle(L,N,C))
Restrict(K,Angle(L,C,K)==Angle(B,M,K))

O=Circumcenter(A,K,L)
P=Intersect(CL,AB)
Q=Intersect(BK,AC)

d = Circle(Q, N, L)
e = Line(C, P)
f = Line(B, Q)
g = Circle(B, P, Q)
h = Circle(C, K, M)
K' = IntersectList(f, h)[1]
L' = IntersectList(d, e)[1]

O_1=Circumcenter(B,P,C)`
  const conditions = 'AB==3\nBC==5\nAC==4'
  const restrictions = source.split('\n').filter(line => line.startsWith('Restrict('))
    .map(line => line.slice(line.indexOf(',') + 1, -1)).join('\n')
  const doc = createDocument(source), before = doc.snapshot()
  const candidates = await doc.configurations(conditions)
  assert.ok(candidates.length > 0)
  assert.deepEqual(doc.snapshot(), before)
  for (const candidate of candidates) {
    doc.restore(candidate)
    verify(doc, conditions + '\n' + restrictions)
    assert.deepEqual(doc.result.errors, [])
    assert.ok(Math.hypot(doc.getPoint('K').x - doc.getPoint('B').x,
      doc.getPoint('K').y - doc.getPoint('B').y) > 1e-6)
  }
})

test('unmentioned free points produce twenty genuinely different diagrams with the same prescribed side', async () => {
  const doc = createDocument('A=Point()\nB=Point()\nC=Point()')
  const before = doc.snapshot()
  const candidates = await doc.configurations('AB==6')
  assert.equal(candidates.length, 20)
  assert.deepEqual(doc.snapshot(), before)
  const shapes = candidates.map(candidate => {
    doc.restore(candidate)
    verify(doc, 'AB==6')
    const a = doc.getPoint('A'), b = doc.getPoint('B'), c = doc.getPoint('C')
    return [Math.hypot(c.x - a.x, c.y - a.y), Math.hypot(c.x - b.x, c.y - b.y)]
  })
  for (let i = 0; i < shapes.length; i++) {
    assert.ok(shapes.slice(0, i).every(p => Math.hypot(p[0] - shapes[i][0], p[1] - shapes[i][1]) > 1e-5))
  }
})

test('continuation fills narrow real-valued domains without accepting out-of-domain conditions', async () => {
  const doc = createDocument('P=Point()\nQ=(0+0,0)\nR=(1+0,0)')
  const conditions = 'sqrt(P.x)>=0\nsqrt(0.0001-P.x)>=0\nsqrt(P.y)>=0\nsqrt(0.0001-P.y)>=0\nPQ>=0\nPR>=0'
  const candidates = await doc.configurations(conditions)
  assert.equal(candidates.length, 20)
  for (const candidate of candidates) {
    doc.restore(candidate)
    verify(doc, conditions)
    const p = doc.getPoint('P')
    assert.ok(p.x >= 0 && p.x <= 1e-4 && p.y >= 0 && p.y <= 1e-4)
  }
})

test('constrained-point continuation samples twenty configurations within narrow arcs', async () => {
  const doc = createDocument('P=Point(Circle((0,0),5))\nA=(1+0,0)\nB=(0+0,1)')
  const conditions = 'sqrt(P.y)>=0\nsqrt(0.1-P.y)>=0\nPA>=0\nPB>=0'
  const candidates = await doc.configurations(conditions)
  assert.equal(candidates.length, 20)
  for (const candidate of candidates) {
    doc.restore(candidate)
    verify(doc, conditions)
    const p = doc.getPoint('P')
    assert.ok(Math.abs(Math.hypot(p.x, p.y) - 5) < 1e-8)
  }
})

test('an independent invalid constrained point does not prevent exploration of valid free points', async () => {
  const doc = createDocument('A=Point()\nB=Point()\nC=Point()\nP=Point(Graph("x^2+y^2=-1"))')
  const candidates = await doc.configurations('AB==6')
  assert.equal(candidates.length, 20)
  for (const candidate of candidates) {
    doc.restore(candidate)
    verify(doc, 'AB==6')
    assert.deepEqual(doc.result.errors.map(error => error.row), [4])
  }
})
