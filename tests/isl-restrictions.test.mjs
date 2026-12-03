/* Regression for the ISL arc/ray configuration near coincident vertices. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { moduleUrl } from './helpers/load-source.mjs'
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { closestPoint } = await import(moduleUrl('src/geometry/projection.ts'))
const { decodeWorkspace } = await import(moduleUrl('src/workspace-storage.ts'))

const reportedSource = `A = (-2.423,-0.4548)
C = (2.807,-0.3792)
a = AC
B = Point(a)
V_{11} = (-0.9806,0.5781)
V_{22} = (-0.67,1.486)
V_{33} = (0.6052,3.006)
gam_1=Arc(A,V_{11},C)
gam_2=Arc(A,V_{22},C)
gam_3=Arc(A,V_{33},C)
h_1=Ray(B,V_{11})
h_2=Ray(B,V_{22})
h_3=Ray(B,V_{33})
P_1=(-0.8827,0.9976)
Restrict(P_1, Distance(P_1,gam_1)==Distance(P_1,h_1)&&Distance(P_1,h_1)==Distance(P_1,h_2))
Restrict(V_{22}, Distance(P_1,gam_1)==Distance(P_1,gam_2))
w_1=Circle(P_1,Distance(P_1,gam_1))
P_2=(-1.386,1.79)
Restrict(P_2, Distance(P_2,gam_2)==Distance(P_2,h_1)&&Distance(P_2,h_2)==Distance(P_2,h_1)&&IsContained(P_1,Segment(B,P_2)))
Restrict(V_{33}, Distance(P_2,gam_3)==Distance(P_2,gam_2))
w_2=Circle(P_2,Distance(P_2,gam_2))
P_3=(-0.223,2.302)
Restrict(P_3, Distance(P_3,gam_2)==Distance(P_3,gam_3)&&Distance(P_3,h_2)==Distance(P_3,h_3))
Restrict(V_{33}, Distance(P_3,h_3)==Distance(P_3,gam_2))
w_3=Circle(P_3,Distance(P_3,gam_3))
notCyclic1 = !IsCyclic(A,V_{11},V_{22},C)
noCross1 = !IsConvex(A,V_{11},C,V_{22})
angleComparison1 = Angle(A,V_{22},C) < Angle(A,V_{11},C)
Restrict(V_{22}, notCyclic1 && noCross1 && angleComparison1)
notCyclic2 = !IsCyclic(A,V_{11},V_{33},C) && !IsCyclic(A,V_{22},V_{33},C)
noCross2 = !IsConvex(A,V_{11},C,V_{33}) && !IsConvex(A,V_{22},C,V_{33})
angleComparison2 = Angle(A,V_{33},C) < Angle(A,V_{22},C)
Restrict(V_{33}, notCyclic2 && noCross2 && angleComparison2)
P_4=Intersect(AngleBisector(V_{22},B,V_{33}),Circle(A,P_1,C))
w_4=Circle(P_4,Distance(P_4,gam_1))
V_{12}=IntersectList(gam_2, h_1)[0]
V_{13}=IntersectList(gam_3, h_1)[0]
V_{21}=IntersectList(gam_1, h_2)[0]
V_{23}=IntersectList(gam_3, h_2)[0]
V_{31}=IntersectList(gam_1, h_3)[0]
V_{32}=IntersectList(gam_2, h_3)[0]`

function point(document, name) { return document.result.variables.get(name).point }
function checkConfiguration(document) {
  assert.deepEqual(document.result.errors, [])
  const names = ['V_{11}', 'V_{22}', 'V_{33}', 'P_1', 'P_2', 'P_3']
  for (const [i, name] of names.entries()) {
    const p = point(document, name)
    for (const other of names.slice(i + 1)) {
      const q = point(document, other)
      assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 1e-5, `${name} collapsed onto ${other}`)
    }
  }
  for (const i of [1, 2, 3]) {
    const circle = document.result.variables.get(`w_${i}`).parameterization
    assert.ok(circle.l > 1e-5, `w_${i} collapsed`)
  }
}

test('reported ISL construction recovers after sustained dragging toward and across V11', () => {
  const document = createDocument(reportedSource)
  checkConfiguration(document)
  const before = document.snapshot(), start = point(document, 'V_{22}'), vertex = point(document, 'V_{11}')
  const drag = document.beginPointMove(6)
  for (let i = 0; i < 160; i++) {
    const t = Math.min(i / 100, 1)
    drag.move({ x: start.x + t * (vertex.x - start.x), y: start.y + t * (vertex.y - start.y) })
    checkConfiguration(document)
  }
  for (let i = 0; i < 160; i++) {
    const target = i < 80 ? { x: vertex.x + (start.x - vertex.x) * i / 79, y: vertex.y + (start.y - vertex.y) * i / 79 } :
      { x: start.x + 2 * Math.sin((i - 80) / 19), y: start.y + 2 * Math.sin((i - 80) / 31) }
    drag.move(target)
    checkConfiguration(document)
  }
  drag.move(start)
  checkConfiguration(document)
  assert.ok(Math.hypot(point(document, 'V_{22}').x - vertex.x, point(document, 'V_{22}').y - vertex.y) > 0.5,
    'moving away recovers a substantial diagram')
  const after = document.snapshot(), restored = createDocument()
  restored.restore(after)
  checkConfiguration(restored)
  assert.deepEqual(restored.snapshot(), after)
  drag.cancel()
  assert.deepEqual(document.snapshot(), before)
})

test('the live bundled ISL demo remains solvable near V11 and after moving back out', () => {
  const saved = decodeWorkspace(readFileSync(new URL('../public/demos/2010 ISL G7.geometry', import.meta.url), 'utf8'))
  const document = createDocument()
  document.restore(saved.document)
  checkConfiguration(document)
  const start = point(document, 'V_{22}'), vertex = point(document, 'V_{11}')
  const row = document.source.split('\n').findIndex(line => line.startsWith('V_{22} =')) + 1
  const drag = document.beginPointMove(row)
  for (let i = 0; i <= 160; i++) {
    const t = i < 80 ? i / 79 : 1 - (i - 80) / 80
    drag.move({ x: start.x + t * (vertex.x - start.x), y: start.y + t * (vertex.y - start.y) })
    checkConfiguration(document)
  }
})

test('required coincidences remain valid with the continuation guard', () => {
  const document = createDocument('P=(1,0)\nQ=(-1,0)\nRestrict(P,P.x==Q.x && P.y==Q.y)\nRestrict(Q,Q.x+P.x==0 && Q.y==0)')
  assert.deepEqual(document.result.errors, [])
  assert.ok(Math.hypot(point(document, 'P').x, point(document, 'P').y) < 1e-8)
  assert.ok(Math.hypot(point(document, 'Q').x, point(document, 'Q').y) < 1e-8)
})

test('a failed restricted drag restores all groups atomically and can continue immediately', () => {
  const document = createDocument('P=(2,0)\nQ=(1,0)\nRestrict(P,P.y==0)\nRestrict(Q,Q.x^2==P.x && (P.x-2)*(P.x-4)==0 && Q.y==0)\nM=Midpoint(P,Q)')
  const original = document.snapshot(), drag = document.beginPointMove(1)
  assert.ok(drag.move({ x: 4, y: 0 }))
  const beforeFailure = document.snapshot()
  assert.equal(drag.move({ x: -100, y: 0 }), false)
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.snapshot(), beforeFailure)
  assert.ok(drag.move({ x: 4, y: 0 }))
  assert.ok(Math.abs(point(document, 'Q').x - 2) < 1e-8)
  drag.cancel()
  assert.deepEqual(document.snapshot(), original)
})

function demoDocument(savedInputs) {
  const saved = decodeWorkspace(readFileSync(new URL('../public/demos/2010 ISL G7.geometry', import.meta.url), 'utf8'))
  // This is also the user's second report, including V23 V33 > 0.1 and its tracked intersection.
  assert.match(saved.document.source, /V_\{23\}V_\{33\} > 0.1/)
  const document = createDocument(savedInputs ? '' : saved.document.source)
  if (savedInputs) document.restore(saved.document)
  return document
}

function checkContacts(document) {
  checkConfiguration(document)
  const centers = ['P_1', 'P_2', 'P_3', 'B'].map(name => point(document, name))
  for (const [i, a] of centers.entries()) for (const b of centers.slice(i + 1)) {
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 1e-5, 'a center collapsed into another input')
  }
  for (const [i, curves] of [['gam_1', 'gam_2', 'h_1', 'h_2'], ['gam_2', 'gam_3', 'h_1', 'h_2'], ['gam_2', 'gam_3', 'h_2', 'h_3']].entries()) {
    const center = point(document, `P_${i + 1}`), radius = document.result.variables.get(`w_${i + 1}`).parameterization.l
    for (const name of curves) {
      const nearest = closestPoint(document.result.variables.get(name).equation, center)
      assert.ok(nearest)
      const distance = Math.hypot(center.x - nearest.x, center.y - nearest.y)
      assert.ok(Math.abs(distance - radius) < 1e-6 * Math.max(1, radius), `w_${i + 1} lost equal distance to ${name}`)
    }
  }
  const v23 = point(document, 'V_{23}'), v33 = point(document, 'V_{33}')
  assert.ok(Math.hypot(v23.x - v33.x, v23.y - v33.y) >= 0.1 - 1e-8)
}

for (const savedInputs of [false, true]) test(`ISL stays usable through changed directions, fresh gestures, and idle preparation (saved inputs: ${savedInputs})`, () => {
  const document = demoDocument(savedInputs)
  const start = point(document, 'V_{22}'), vertex = point(document, 'V_{11}')
  const row = document.source.split('\n').findIndex(line => line.startsWith('V_{22} =')) + 1
  const before = document.snapshot()
  let seed = 1234, drag = document.beginPointMove(row)
  const random = () => { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed / 2 ** 32 }
  for (let i = 0; i < 600; i++) {
    if (i % 13 === 0) {
      drag = document.beginPointMove(row)
      const task = document.prepareRestrictions()
      while (!task.next().done) { /* Match warming between GUI gestures. */ }
    }
    const t = i % 100, phase = Math.floor(i / 100), angle = phase * 2.4
    const scale = t < 50 ? 1 - t / 50 : (t - 50) / 50
    const target = phase % 3 === 2 ? { x: vertex.x + 4 * (random() - 0.5), y: vertex.y + 4 * (random() - 0.5) } : {
      x: vertex.x + (start.x - vertex.x) * scale + Math.sin(angle) * 0.2 * (1 - scale),
      y: vertex.y + (start.y - vertex.y) * scale + Math.cos(angle) * 0.2 * (1 - scale),
    }
    drag.move(target)
    checkContacts(document)
  }
  // Other inputs also move, so the initial cursor position need not remain
  // reachable on the current branch. Require actual movement while preserving
  // every contact, rather than a particular endpoint after this long excursion.
  const recoveryStart = point(document, 'V_{22}')
  const targets = [start, ...Array.from({ length: 8 }, (_, i) => ({
    x: recoveryStart.x + 0.5 * Math.cos(i * Math.PI / 4),
    y: recoveryStart.y + 0.5 * Math.sin(i * Math.PI / 4),
  }))]
  let moved = false
  for (const target of targets) {
    drag = document.beginPointMove(row)
    for (let i = 0; i < 20; i++) {
      drag.move(target)
      checkContacts(document)
      const current = point(document, 'V_{22}')
      moved ||= Math.hypot(current.x - recoveryStart.x, current.y - recoveryStart.y) > 0.05
    }
    if (moved) break
  }
  assert.ok(moved, 'the restricted point must remain movable after the excursion')
  checkContacts(document)
  const final = document.snapshot(), restored = createDocument()
  restored.restore(final)
  checkContacts(restored)
  assert.deepEqual(restored.snapshot(), final)
  document.restore(before)
  checkContacts(document)
})
