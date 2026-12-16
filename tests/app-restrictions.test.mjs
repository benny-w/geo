/* Pointer capture, zoom suppression, undo and refresh for restricted point gestures. */
import assert from 'node:assert/strict'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { test } from 'node:test'
import { emit, pointApp } from './helpers/app-fixture.mjs'

function nearDots(actual, expected) {
  assert.equal(actual.length, expected.length)
  actual.forEach((point, i) => assert.ok(Math.hypot(point[0] - expected[i][0], point[1] - expected[i][1]) < 1e-5))
}

test('restricted aliases drag through solutions, suppress zoom, roll back capture loss, and save undo history', t => {
  const entries = new Map()
  const storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) }
  const source = 'P=Point(Circle((0,0),2))\nQ=P\nRestrict(Q,P.y==0)'
  let app = pointApp(t, source, storage)
  nearDots(app.dots(), [[520, 300], [520, 300]])
  app.pointer('pointerdown', 620, 320)
  emit(app.canvas, 'wheel', { clientX: 620, clientY: 320, deltaY: -1000, deltaMode: 0 })
  app.pointer('pointermove', 380, 320)
  app.pointer('pointerup', 380, 320)
  nearDots(app.dots(), [[280, 300], [280, 300]])
  assertEditorSource(app.input, source)
  app.pointer('pointerdown', 380, 320)
  app.pointer('pointermove', 620, 320)
  app.pointer('lostpointercapture', 620, 320)
  nearDots(app.dots(), [[280, 300], [280, 300]])
  assert.equal(app.captured.size, 0)
  emit(app.browser.window, 'pagehide')
  app.dispose()
  app = pointApp(t, '', storage)
  nearDots(app.dots(), [[280, 300], [280, 300]])
  app.undo()
  nearDots(app.dots(), [[520, 300], [520, 300]])
  app.undo(true)
  nearDots(app.dots(), [[280, 300], [280, 300]])
  app.dispose()
})

test('coupled point drags render together and share capture rollback, saved state, and one undo step', t => {
  const entries = new Map()
  const storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) }
  const source = 'P=Point()\nQ=(2,0)\nRestrict(P,P.x==Q.x)\nRestrict(Q,Q.y==P.y)'
  let app = pointApp(t, source, storage)
  const initial = app.dots(), startX = initial[0][0] + 100
  nearDots(initial, [[460, 300], [460, 300]])
  app.pointer('pointerdown', startX, 320)
  emit(app.canvas, 'wheel', { clientX: startX, clientY: 320, deltaY: -1000, deltaMode: 0 })
  app.pointer('pointermove', 680, 200)
  app.pointer('pointerup', 680, 200)
  nearDots(app.dots(), [[580, 180], [580, 180]])
  const changedSource = app.input.value
  app.pointer('pointerdown', 680, 200)
  app.pointer('pointermove', 380, 440)
  app.pointer('lostpointercapture', 380, 440)
  nearDots(app.dots(), [[580, 180], [580, 180]])
  assert.equal(app.captured.size, 0)
  assertEditorSource(app.input, changedSource)
  emit(app.browser.window, 'pagehide')
  app.dispose()
  app = pointApp(t, '', storage)
  nearDots(app.dots(), [[580, 180], [580, 180]])
  app.undo()
  nearDots(app.dots(), initial)
  app.undo(true)
  nearDots(app.dots(), [[580, 180], [580, 180]])
  assert.equal(app.errors.textContent, '')
  app.dispose()
})

test('idle warming leaves the drawing and history untouched and cancels when a canvas drag starts', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const app = pointApp(t, 'P=Point()\nQ=(2,0)\nRestrict(P,P.x==Q.x)\nRestrict(Q,Q.y==P.y)')
  const callbacks = new Map()
  let id = 0
  Object.assign(app.browser.window, {
    requestIdleCallback(callback) { callbacks.set(++id, callback); return id },
    cancelIdleCallback(id) { callbacks.delete(id) },
  })
  const initial = app.dots(), source = app.input.value
  t.mock.timers.tick(250)
  const step = () => {
    const [id, callback] = callbacks.entries().next().value
    callbacks.delete(id)
    callback({ timeRemaining: () => 50 })
  }
  assert.equal(callbacks.size, 1)
  step(); step()
  assert.equal(app.browser.frames.size, 0)
  emit(app.browser.window, 'resize')
  nearDots(app.dots(), initial)
  assert.equal(app.input.value, source)
  emit(app.input.ownerDocument, 'pointerdown', { pointerId: 1 })
  app.pointer('pointerdown', 560, 320)
  assert.equal(callbacks.size, 0)
  app.pointer('pointermove', 680, 200)
  t.mock.timers.tick(1000)
  assert.equal(callbacks.size, 0)
  emit(app.input.ownerDocument, 'pointerup', { pointerId: 1 })
  app.pointer('pointerup', 680, 200)
  const moved = app.dots(), movedSource = app.input.value
  t.mock.timers.tick(250)
  let slices = 0
  while (callbacks.size) { assert.ok(slices++ < 160); step() }
  assert.equal(app.browser.frames.size, 0)
  emit(app.browser.window, 'resize')
  nearDots(app.dots(), moved)
  assert.equal(app.input.value, movedSource)
  app.undo()
  nearDots(app.dots(), initial)
  app.undo(true)
  nearDots(app.dots(), moved)
  app.dispose()
  assert.equal(callbacks.size, 0)
})

test('dragging a free input updates the restricted point and its displayed dependents in the same frame', t => {
  const app = pointApp(t, 'A=(0,0)\nP=Point(Circle((0,0),2))\nRestrict(P,P.x==A.x)\nQ=P+(0,1)')
  const initial = app.dots()
  app.drag(500, 560)
  const next = app.dots()
  assert.equal(app.errors.textContent, '')
  assert.equal(next.length, 3)
  assert.ok(Math.abs(next[0][0] - 460) < 1e-5)
  for (const point of next.slice(1)) assert.ok(Math.abs(point[0] - 460) < 1e-5)
  assert.ok(Math.abs(next[2][1] - next[1][1] + 60) < 1e-5)
  app.undo()
  nearDots(app.dots(), initial)
})

test('canvas deletion removes the entire restricted point in one undo step and shifts surviving appearances', t => {
  const source = 'P=Point(Circle((0,0),2))\nQ=P\nRestrict(Q,P.y==0)\nRestrict(P,P.x>=0)\n(5,0)\nN=Point()'
  const app = pointApp(t, source)
  emit(app.elements['.editor-visibility-lines'].children[4].children[0], 'click')
  app.drag(500, 540, 280)
  const before = app.dots()
  app.pointer('pointerdown', 620, 320)
  app.pointer('pointerup', 620, 320)
  emit(app.input.ownerDocument, 'keydown', { key: 'Delete' })
  assertEditorSource(app.input, '(5,0)\nN=Point()')
  assert.equal(app.errors.textContent, '')
  nearDots(app.dots(), [[440, 260]])
  assert.equal(app.elements['.editor-visibility-lines'].children[0].children[0].attributes['aria-pressed'], 'false')
  app.undo()
  assertEditorSource(app.input, source)
  nearDots(app.dots(), before)
  app.undo(true)
  assertEditorSource(app.input, '(5,0)\nN=Point()')
  nearDots(app.dots(), [[440, 260]])
})

test('canvas dragging selects the foot root beside B and keeps it while A moves', t => {
  const source = 'A=(0.8381,-2.234)\nB=(0.8627,-3.718)\nC=(3.739,-3.673)\nc,a,b,t=Polygon(A,B,C)\nD=Point(Line(B,C))\nI_1=Center(Circle(A,B,D))\nI_2=Center(Circle(A,D,C))\nRestrict(D,Distance(I_1,Line(B,C))==Distance(I_2,Line(B,C)))'
  const app = pointApp(t, source)
  const foot = a => {
    const b = { x: 0.8627, y: -3.718 }, dx = 3.739 - b.x, dy = -3.673 - b.y
    const ratio = ((a.x - b.x) * dx + (a.y - b.y) * dy) / (dx * dx + dy * dy)
    return [400 + 60 * (b.x + ratio * dx), 300 - 60 * (b.y + ratio * dy)]
  }
  const initial = app.dots(), expected = foot({ x: 0.8381, y: -2.234 })
  app.pointer('pointerdown', initial[3][0] + 100, initial[3][1] + 20)
  app.pointer('pointermove', expected[0] + 102, expected[1] + 22)
  app.pointer('pointerup', expected[0] + 102, expected[1] + 22)
  nearDots([app.dots()[3]], [expected])
  app.pointer('pointerdown', initial[0][0] + 100, initial[0][1] + 20)
  app.pointer('pointermove', 572, 446)
  app.pointer('pointerup', 572, 446)
  assert.equal(app.errors.textContent, '')
  nearDots([app.dots()[3]], [foot({ x: 1.2, y: -2.1 })])
  app.undo()
  nearDots([app.dots()[3]], [expected])
})

test('restriction rows show satisfaction without a color button, attributes, or duplicate canvas point', t => {
  const source = 'P=Point(Circle((0,0),2))\nRestrict(P,P.y==0)'
  const app = pointApp(t, source)
  const visibility = () => app.elements['.editor-visibility-lines'].children
  assert.equal(visibility()[0].children.length, 1)
  assert.equal(visibility()[1].children.length, 0)
  const tag = app.elements['.editor-result-lines'].children[1].children[0]
  assert.match(tag.getAttribute('aria-label'), /^Line 2 result: [\d.]+%$/)
  nearDots(app.dots(), [[520, 300]])
  emit(visibility()[0].children[0], 'click')
  nearDots(app.dots(), [])
  app.edit(source.replace('P.y==0', 'P.x==3'))
  assert.match(app.errors.textContent, /Restrict/)
  assert.equal(visibility()[1].children.length, 0)
})

test('ISL canvas dragging towards V11 can move away again before release and retains undo', async t => {
  const { readFileSync } = await import('node:fs')
  const { moduleUrl } = await import('./helpers/load-source.mjs')
  const { createDocument } = await import(moduleUrl('src/document/model.ts'))
  const saved = JSON.parse(readFileSync(new URL('../public/demos/2010 ISL G7.geometry', import.meta.url), 'utf8'))
  const initial = createDocument(saved.document.source)
  const start = initial.result.variables.get('V_{22}').point
  const vertex = initial.result.variables.get('V_{11}').point
  const app = pointApp(t, saved.document.source)
  let dots = app.dots()
  // Original inputs A, C, B, V11, V22, V33, P1, P2, P3 precede fixed outputs.
  const check = () => {
    const drawn = app.dots()
    // Rejected pointer moves keep the previous frame and need no redraw.
    if (drawn.length) dots = drawn
    assert.ok(dots.length >= 9)
    assert.equal(app.errors.textContent, '')
    // Valid nearby points may occupy the same screen pixel. The written
    // restrictions and the recovery check below govern this gesture's validity.
  }
  app.pointer('pointerdown', dots[4][0] + 100, dots[4][1] + 20)
  for (let gesture = 0; gesture < 4; gesture++) {
    for (let i = 0; i < 70; i++) {
      const t = Math.min(i / 50, 1)
      const target = gesture % 2 ? start : {
        x: start.x + t * (vertex.x - start.x), y: start.y + t * (vertex.y - start.y),
      }
      app.pointer('pointermove', 500 + target.x * 60, 320 - target.y * 60)
      check()
    }
  }
  app.pointer('pointerup', dots[4][0] + 100, dots[4][1] + 20)
  assert.ok(Math.hypot(dots[4][0] - (400 + start.x * 60), dots[4][1] - (300 - start.y * 60)) < 3, JSON.stringify({ actual: dots[4], target: start }))
  const changed = app.input.value
  app.undo(); check()
  app.undo(true); check()
  assert.equal(app.input.value, changed)
})

test('idle recovery refreshes restriction percentages and joins the edit undo step through reload', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const entries=new Map(), storage={getItem:key=>entries.get(key)??null,setItem:(key,value)=>entries.set(key,value)}
  let app=pointApp(t,'P=Point()',storage)
  const callbacks=new Map();let id=0
  Object.assign(app.browser.window,{
    requestIdleCallback(callback){callbacks.set(++id,callback);return id},
    cancelIdleCallback(key){callbacks.delete(key)},
  })
  const source='P=Point()\nRestrict(P,(P.x-100)^2==0)'
  app.edit(source)
  assert.match(app.errors.textContent,/Restrict/)
  emit(app.asymptoteToggle,'click')
  t.mock.timers.tick(250)
  assert.equal(callbacks.size,0,'recovery ran inside temporary export history')
  assert.match(app.errors.textContent,/Restrict/)
  emit(app.asymptoteNodes.close,'click')
  t.mock.timers.tick(250)
  let steps=0
  while(callbacks.size){
    const [key,callback]=callbacks.entries().next().value;callbacks.delete(key)
    callback({timeRemaining:()=>50})
    assert.ok(steps++<640)
  }
  assert.equal(app.errors.textContent,'')
  assert.match(app.elements['.editor-result-lines'].children[1].children[0].getAttribute('aria-label'), /^Line 2 result: [\d.]+%$/)
  app.undo()
  assertEditorSource(app.input,'P=Point()')
  app.undo(true)
  assertEditorSource(app.input,source)
  assert.equal(app.errors.textContent,'')
  emit(app.browser.window,'pagehide');app.dispose()
  app=pointApp(t,'',storage)
  assertEditorSource(app.input,source)
  assert.equal(app.errors.textContent,'')
})
