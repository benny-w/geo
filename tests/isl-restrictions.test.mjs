/* Regression for the ISL arc/ray configuration near coincident vertices. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { moduleUrl } from './helpers/load-source.mjs'
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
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

test('separation preferences allow coincidences required by the actual restrictions', () => {
  const document = createDocument('P=(1,0)\nQ=(-1,0)\nRestrict(P,P.x==Q.x && P.y==Q.y)\nRestrict(Q,Q.x+P.x==0 && Q.y==0)')
  assert.deepEqual(document.result.errors, [])
  assert.ok(Math.hypot(point(document, 'P').x, point(document, 'P').y) < 1e-8)
  assert.ok(Math.hypot(point(document, 'Q').x, point(document, 'Q').y) < 1e-8)
})

test('a failed restricted drag restores all groups atomically and can continue immediately', () => {
  const document = createDocument('P=(1,0)\nQ=(1,0)\nRestrict(P,P.y==0)\nRestrict(Q,Q.x^2==P.x && Q.y==0)\nM=Midpoint(P,Q)')
  const original = document.snapshot(), drag = document.beginPointMove(1)
  assert.ok(drag.move({ x: 2, y: 0 }))
  const beforeFailure = document.snapshot()
  assert.equal(drag.move({ x: -100, y: 0 }), false)
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(document.snapshot(), beforeFailure)
  assert.ok(drag.move({ x: 4, y: 0 }))
  assert.ok(Math.abs(point(document, 'Q').x - 2) < 1e-8)
  drag.cancel()
  assert.deepEqual(document.snapshot(), original)
})
