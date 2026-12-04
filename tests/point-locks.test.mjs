/* Point locks are document anchors shared by aliases, solver trials, and history. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { attributeApp, emit } from './helpers/app-fixture.mjs'
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { emptyWorkspace } = await import(moduleUrl('src/project-storage.ts'))
const { encodeWorkspace, decodeWorkspace } = await import(moduleUrl('src/workspace-storage.ts'))
const p = (document, name) => document.result.variables.get(name).point

for (const definition of ['(1.234567,2.345678)', 'Point()']) test(`locks protect ${definition} and its aliases from point and shape moves`, () => {
  const document = createDocument(`A=${definition}\nB=(4,0)\nC=(0,4)\nD=A\ns=Segment(A,B)\nt=Polygon(A,B,C)\nF=A+(1,0)\nK=Point(s)`)
  const before = { ...p(document, 'A') }
  assert.equal(document.setPointLocked(4, true), true)
  assert.equal(document.isPointLocked(1), true)
  assert.equal(document.isPointLocked(4), true)
  assert.equal(document.isPointLockable(7), false)
  assert.equal(document.isPointLockable(8), false)
  assert.equal(document.beginPointMove(1), undefined)
  assert.equal(document.beginPointMove(4), undefined)
  assert.equal(document.translationTargets.has(1), false)
  assert.equal(document.translationTargets.has(5), false)
  assert.equal(document.translationTargets.has(6), false)
  const move = document.beginTranslation([1, 2, 4])
  assert.ok(move)
  move.move({ x: 2, y: 3 })
  assert.deepEqual(p(document, 'A'), before)
  assert.deepEqual(p(document, 'B'), { x: 6, y: 3 })
  assert.equal(document.setPointLocked(4, false), true)
  assert.ok(document.beginPointMove(1))
})

test('locked targets remain fixed inside coupled solves and failed restrictions remain unlockable', () => {
  const document = createDocument('A=(1,0)\nP=(1,0)\nQ=(1,0)\nRestrict(P,P.x==Q.x && P.y==0)\nRestrict(Q,Q.x==P.x && Q.y==0)')
  document.setPointLocked(2, true)
  document.beginPointMove(3).move({ x: 4, y: 0 })
  assert.deepEqual(p(document, 'P'), { x: 1, y: 0 })
  assert.ok(Math.abs(p(document, 'Q').x - 1) < 1e-10)
  document.updateSource(document.source + '\nRestrict(P,P.x==A.x)')
  document.beginPointMove(1).move({ x: 3, y: 0 })
  assert.deepEqual(p(document, 'P'), { x: 1, y: 0 })
  assert.ok(document.result.errors.length)
  for (const step of document.prepareRestrictions()) void step
  assert.deepEqual(p(document, 'P'), { x: 1, y: 0 })
  assert.equal(document.setPointLocked(2, false), true)
  assert.deepEqual(document.result.errors, [])
  assert.ok(Math.abs(p(document, 'P').x - 3) < 1e-8)
})

test('changing a locked free definition to a constrained point restores its existing movement rules', () => {
  const document = createDocument('A=Point()')
  document.setPointLocked(1, true)
  document.updateSource('A=Point(Circle((0,0),2))')
  assert.equal(document.isPointLockable(1), false)
  assert.equal(document.isPointLocked(1), false)
  assert.ok(document.beginPointMove(1).move({ x: 0, y: 2 }))
  assert.ok(Math.hypot(p(document, 'A').x, p(document, 'A').y - 2) < 1e-10)
})

test('restriction fallback and configuration searches preserve unmentioned locked anchors', async () => {
  const document = createDocument('A=(7,8)\nP=Point()')
  document.setPointLocked(1, true)
  document.updateSource(document.source + '\nRestrict(P,(P.x-A.x-100)^2==0)')
  for (const step of document.prepareRestrictions()) void step
  assert.deepEqual(document.result.errors, [])
  assert.deepEqual(p(document, 'A'), { x: 7, y: 8 })
  document.updateSource('A=(7,8)\nP=Point()')
  const candidates = await document.configurations('AP==2', { limit: 2, maxEvaluations: 1000 })
  assert.ok(candidates.length)
  for (const state of candidates) {
    const restored = createDocument(); restored.restore(state)
    assert.deepEqual(p(restored, 'A'), { x: 7, y: 8 })
    assert.equal(restored.isPointLocked(1), true)
  }
})

test('locks retain exact coordinates through saves, renames, row edits, and manual coordinate changes', () => {
  const document = createDocument('A=(1.234567,2.345678)\nB=A')
  document.setPointLocked(1, true)
  const saved = decodeWorkspace(encodeWorkspace({ ...emptyWorkspace(), document: document.snapshot() }))
  const restored = createDocument(); restored.restore(saved.document)
  assert.deepEqual(p(restored, 'A'), { x: 1.234567, y: 2.345678 })
  assert.equal(restored.isPointLocked(2), true)
  restored.updateSource('// header\n' + restored.source)
  assert.equal(restored.isPointLocked(2), true)
  restored.renameObject(2, 'X')
  assert.equal(restored.isPointLocked(3), true)
  restored.updateSource(restored.source.replace('1.234567,2.345678', '3.14159265,2.7182818'))
  assert.equal(restored.isPointLocked(2), true)
  assert.deepEqual(p(restored, 'X'), { x: 3.14159265, y: 2.7182818 })
  restored.updateSource(restored.source + '\nRestrict(X,X.x==3.14159265)')
  restored.updateSource(restored.source + '\nn=42')
  assert.deepEqual(restored.result.errors, [])
  assert.deepEqual(p(restored, 'X'), { x: 3.14159265, y: 2.7182818 })
  const invalid = JSON.parse(encodeWorkspace(saved))
  invalid.document.byLine[0][1].locked = 'yes'
  assert.throws(() => decodeWorkspace(JSON.stringify(invalid)), /entries/)
})

test('typing the rounded spelling of a locked literal explicitly changes its retained position', () => {
  for (const prefix of ['A=', '']) {
    const document = createDocument(`${prefix}(1.234567,2.345678)`)
    document.setPointLocked(1, true)
    document.updateSource(`${prefix}(1.235,2.346)`)
    document.updateSource(document.source + '\nn=42')
    assert.deepEqual(document.result.lineValues.get(1).point, { x: 1.235, y: 2.346 })
    assert.equal(document.isPointLocked(1), true)
  }
})

test('attributes and right-click locks share one undo step, fixed-point picking, and saved state', t => {
  let saved
  const storage = { getItem: () => saved ?? null, setItem: (_key, value) => { saved = value } }
  const app = attributeApp(t, 'A=(0,0)\nB=A\nC=(2,0)\ns=Segment(A,C)\nD=A+(0,1)\nP=Point(Circle((6,0),1))', storage)
  app.open(1)
  assert.equal(app.field('lock-row').hidden, false)
  app.set('locked', true)
  app.open(2); assert.equal(app.field('locked').checked, true)
  const before = app.input.value
  app.pointer('pointerdown', 500, 320); app.pointer('pointermove', 620, 320); app.pointer('pointerup', 620, 320)
  assert.equal(app.input.value, before)
  app.undo(); app.open(1); assert.equal(app.field('locked').checked, false)
  app.undo(true); app.open(1); assert.equal(app.field('locked').checked, true)
  app.pointer('contextmenu', 500, 320)
  assert.equal(app.menuElements.locked.parentElement.hidden, false)
  assert.equal(app.menuElements.locked.checked, true)
  app.menuElements.locked.checked = false; emit(app.menuElements.locked, 'change')
  app.open(1); assert.equal(app.field('locked').checked, false)
  app.undo(); app.open(1); assert.equal(app.field('locked').checked, true)
  app.open(5); assert.equal(app.field('lock-row').hidden, true)
  app.open(6); assert.equal(app.field('lock-row').hidden, true)
  emit(app.browser.window, 'pagehide'); app.dispose()
  const restored = attributeApp(t, '', storage)
  restored.open(1); assert.equal(restored.field('locked').checked, true)
  restored.dispose()
})
