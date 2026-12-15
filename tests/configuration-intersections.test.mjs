/* Configuration discovery across arbitrary intersection branches and known points. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { copyDocument, preparePaste } = await import(moduleUrl('src/document/clipboard.ts'))
const { encodeWorkspace, decodeWorkspace } = await import(moduleUrl('src/workspace-storage.ts'))
const { pointPlacement } = await import(moduleUrl('src/canvas/point-placement.ts'))
const { toScreen } = await import(moduleUrl('src/canvas/view.ts'))

const fourHits = 'a=Graph("x^2+y^2=5")\nb=Graph("xy=2")'
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} ≈ ${expected}`)
const abscissa = (document, name) => Math.round(document.getPoint(name).x)

function restoreWorkspace(snapshot) {
  const state = {
    document: snapshot,
    attributes: { named: new Map(), byLine: new Map() },
    view: { center: { x: 0, y: 0 }, scale: 60 },
    axesVisible: true,
    sliderPositions: new Map(),
  }
  const restored = createDocument()
  restored.restore(decodeWorkspace(encodeWorkspace(state)).document)
  return restored
}

test('filtered ranks stay distinct while unfiltered selectors can visit every intersection', async () => {
  const source = `${fourHits}
A=(0+0,0)
B=(5+0,0)
C=(0+0,5)
t=Triangle(A,B,C)
ca=a
cb=b
X=Intersect(a,b,1,IsContained(self,t))
Y=Intersect(cb,ca,2,IsContained(Y,t))
Q=Intersect(ca,cb,1,IsContained(Q,t))
Z=Intersect(a,b,1)
W=Intersect(cb,ca,1)
hits=IntersectList(a,b)
First=hits[0]`
  const doc = createDocument(source)
  const before = doc.snapshot(), initial = doc.result
  const initialX = abscissa(doc, 'X')
  const firstHit = doc.getPoint('First')
  const candidates = await doc.configurations('1==1')
  assert.deepEqual(doc.snapshot(), before)
  assert.equal(doc.result, initial)
  const actual = new Set()
  let alternate
  for (const candidate of candidates) {
    doc.restore(candidate)
    assert.equal(doc.source, source)
    assert.deepEqual(doc.result.errors, [])
    const x = abscissa(doc, 'X'), y = abscissa(doc, 'Y'), z = abscissa(doc, 'Z')
    assert.deepEqual(doc.getPoint('Q'), doc.getPoint('X'))
    assert.deepEqual(doc.getPoint('W'), doc.getPoint('Z'))
    assert.deepEqual(doc.getPoint('First'), firstHit)
    actual.add(`${x},${y},${z}`)
    if (x !== initialX && y === z) alternate = candidate
  }
  const expected = new Set([1, 2].flatMap(x => [-2, -1, 1, 2].map(z => `${x},${3 - x},${z}`)))
  assert.equal(candidates.length, expected.size)
  assert.deepEqual(actual, expected)
  assert.ok(alternate)
  const restored = restoreWorkspace(alternate)
  assert.deepEqual(restored.result.errors, [])
  assert.equal(restored.source, source)
  assert.equal(abscissa(restored, 'X'), 3 - initialX)
  assert.deepEqual(restored.getPoint('Y'), restored.getPoint('Z'))

  const names = ['X', 'Y', 'Z']
  const rows = new Set(names.flatMap(name => [...restored.result.dependencyGraph.definitions.get(name)]))
  const copied = copyDocument(restored.snapshot(), restored.result, rows)
  const pasted = preparePaste(restored.snapshot(), copied.fragment)
  restored.restore(pasted.document)
  assert.deepEqual(restored.result.errors, [])
  for (const name of names) assert.deepEqual(restored.getPoint(pasted.names.get(name)), restored.getPoint(name))
})

test('each ordered pair of three filtered intersections can satisfy the wizard', async () => {
  const doc = createDocument(`${fourHits}
A=(-1.5+0,-5)
B=(8+0,0)
C=(-1.5+0,5)
t=Triangle(A,B,C)
X=Intersect(a,b,1,IsContained(self,t))
Y=Intersect(b,a,2,IsContained(self,t))`)
  assert.deepEqual(doc.result.errors, [])
  const candidates = await doc.configurations('1==1')
  const inside = [-1, 1, 2]
  const expected = new Set(inside.flatMap(x => inside.filter(y => y !== x).map(y => `${x},${y}`)))
  const actual = new Set(candidates.map(candidate => {
    doc.restore(candidate)
    return `${abscissa(doc, 'X')},${abscissa(doc, 'Y')}`
  }))
  assert.equal(candidates.length, expected.size)
  assert.deepEqual(actual, expected)
})

test('alternative orders for separate curve pairs combine without editing the construction', async () => {
  const source = `a=Circle((0,0),1)
b=Graph("y=0")
c=Circle((4,0),2)
d=Graph("y=0")
X=Intersect(a,b)
Y=Intersect(c,d)
Alias=X
e=Line(Alias,(2,3))
Known=Intersect(a,e,1)`
  const doc = createDocument(source)
  const before = doc.snapshot()
  const candidates = await doc.configurations('1==1')
  assert.deepEqual(doc.snapshot(), before)
  const actual = new Set()
  for (const candidate of candidates) {
    doc.restore(candidate)
    assert.equal(doc.source, source)
    assert.deepEqual(doc.result.errors, [])
    assert.deepEqual(doc.getPoint('X'), doc.getPoint('Alias'))
    assert.deepEqual(doc.getPoint('Known'), doc.getPoint('X'))
    actual.add(`${abscissa(doc, 'X')},${abscissa(doc, 'Y')}`)
  }
  assert.equal(candidates.length, 4)
  assert.deepEqual(actual, new Set(['-1,2', '-1,6', '1,2', '1,6']))
})

test('known intersections keep their selected rank in filtered and unfiltered calls', async () => {
  const doc = createDocument(`A=(2+0,1)
O=(0+0,0)
B=(.5+0,4)
C=(4+0,.5)
D=(-.5+0,-4)
E=(-4+0,-.5)
a=Circle(O,A)
b=Conic(A,B,C,D,E)
X=Intersect(a,b,1)
Y=Intersect(a,b,1,self.x>=0)
Z=Intersect(b,a,2)`)
  assert.deepEqual(doc.result.errors, [])
  const known = doc.getPoint('A')
  assert.equal(doc.result.intersections(doc.result.variables.get('a'), doc.result.variables.get('b')).trivialCount, 1)
  const before = doc.snapshot()
  assert.deepEqual(await doc.configurations('X.x==1'), [])
  assert.deepEqual(await doc.configurations('Y.x==1'), [])
  assert.deepEqual(doc.snapshot(), before)
  const candidates = await doc.configurations('1==1')
  const actual = new Set()
  for (const candidate of candidates) {
    doc.restore(candidate)
    assert.deepEqual(doc.getPoint('X'), known)
    assert.deepEqual(doc.getPoint('Y'), known)
    actual.add(abscissa(doc, 'Z'))
  }
  assert.equal(candidates.length, 3)
  assert.deepEqual(actual, new Set([-2, -1, 1]))
})

test('a point already extracted from IntersectList keeps its identity while later ranks vary', async () => {
  const doc = createDocument(`M=(1,0)
a=Graph("x^2+y^2=5")
b=Graph("(M.x*x+M.y*y)*(-M.y*x+M.x*y)=2")
hits=IntersectList(a,b)
K=hits[0]
P=Intersect(b,a,1)
X=Intersect(a,b,2)
Y=Intersect(b,a,3)`)
  assert.deepEqual(doc.result.errors, [])
  const initialK = doc.getPoint('K')
  const move = doc.beginPointMove(1)
  for (let degrees = 6; degrees <= 180; degrees += 6) {
    const angle = degrees * Math.PI / 180
    assert.ok(move.move({ x: Math.cos(angle), y: Math.sin(angle) }))
  }
  assert.ok(doc.setPointLocked(1, true))
  const known = doc.getPoint('K')
  near(known.x, -initialK.x)
  near(known.y, -initialK.y)
  const remaining = [-2, -1, 1, 2].filter(x => x !== abscissa(doc, 'K'))
  const before = doc.snapshot()
  const candidates = await doc.configurations('1==1', {
    countRotations: true, countReflections: true, countTranslations: true,
  })
  assert.deepEqual(doc.snapshot(), before)
  const actual = new Set()
  for (const candidate of candidates) {
    doc.restore(candidate)
    assert.deepEqual(doc.result.errors, [])
    assert.deepEqual(doc.getPoint('K'), known)
    assert.deepEqual(doc.getPoint('P'), known)
    actual.add(`${abscissa(doc, 'X')},${abscissa(doc, 'Y')}`)
  }
  assert.equal(candidates.length, 6)
  assert.deepEqual(actual, new Set(remaining.flatMap(x => remaining.filter(y => x !== y).map(y => `${x},${y}`))))
})

test('the wizard solves moving geometry on the opposite branch and saves that branch order', async () => {
  const doc = createDocument(`D=(0,0)
a=Circle((0,0),2)
b=Graph("y=D.y")
X=Intersect(a,b,1)
Y=Intersect(b,a,2)`)
  const before = doc.snapshot()
  const side = -Math.sign(doc.getPoint('X').x)
  const conditions = `D.x==0\nX.y==1\nX.x==${side}*sqrt(3)`
  const [candidate] = await doc.configurations(conditions, { limit: 1 })
  assert.ok(candidate)
  assert.deepEqual(doc.snapshot(), before)
  const restored = restoreWorkspace(candidate)
  assert.deepEqual(restored.result.errors, [])
  near(restored.getPoint('X').x, side * Math.sqrt(3))
  near(restored.getPoint('Y').x, -side * Math.sqrt(3))
  near(restored.getPoint('X').y, 1)
  near(restored.getPoint('D').x, 0)
  assert.match(restored.source, /X=Intersect\(a,b,1\)\nY=Intersect\(b,a,2\)$/)

  const move = restored.beginPointMove(1)
  assert.ok(move.move({ x: 0, y: 1.5 }))
  near(restored.getPoint('X').x, side * Math.sqrt(1.75))
  move.cancel()
  near(restored.getPoint('X').x, side * Math.sqrt(3))
})

test('a search can take the alternate branch after moving away from an initial tangency', async () => {
  const doc = createDocument(`D=Point()
a=Circle((0,0),2)
b=Graph("y=2-1000*D.y")
X=Intersect(a,b,1)`)
  near(doc.getPoint('X').x, 0)
  near(doc.getPoint('X').y, 2)
  const before = doc.snapshot()
  // Just beyond the tangency, a finite difference can see both roots in a
  // narrow interval before a numerical restart finds the interval on its own.
  const [candidate] = await doc.configurations('D.x==0\nX.y==1\nX.x==-sqrt(3)', { limit: 1 })
  assert.ok(candidate)
  assert.deepEqual(doc.snapshot(), before)
  doc.restore(candidate)
  assert.deepEqual(doc.result.errors, [])
  near(doc.getPoint('X').x, -Math.sqrt(3))
  near(doc.getPoint('X').y, 1)
})

test('placing a new intersection uses the original curve order beside a wizard-selected branch', async () => {
  const doc = createDocument(`a=Circle((0,0),1)
b=Graph("y=0")
X=Intersect(a,b,1)`)
  const initial = doc.getPoint('X')
  const [candidate] = await doc.configurations(`X.x==${-initial.x}`, { limit: 1 })
  assert.ok(candidate)
  doc.restore(candidate)
  const selected = doc.getPoint('X')
  near(selected.x, -initial.x)
  const view = { center: { x: 0, y: 0 }, scale: 100, width: 800, height: 600 }
  const snap = pointPlacement(toScreen(initial, view), view, doc.placementCurves)
  assert.equal(snap.constraint.kind, 'intersection')
  assert.equal(snap.constraint.index, 0)
  doc.appendPoint(snap.point, snap.constraint)
  assert.deepEqual(doc.result.errors, [])
  const row = doc.source.split('\n').length
  assert.deepEqual(doc.result.lineValues.get(row).point, initial)
  assert.deepEqual(doc.getPoint('X'), selected)
})
