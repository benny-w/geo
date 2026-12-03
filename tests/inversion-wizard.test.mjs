/* Linked canvas interactions, read-only controls, wizard history and cleanup. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startApp, browserFixture, canvasFixture, emit } from './helpers/app-fixture.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'
import { moduleUrl } from './helpers/load-source.mjs'
const { createDocument } = await import(moduleUrl('src/document/model.ts'))

function appFixture(t, source, persistence) {
  let session
  t.after(() => session?.())
  const browser = browserFixture(t), f = editorFixture(source), doc = f.panel.ownerDocument
  const left = canvasFixture(), right = canvasFixture()
  for (const side of [left, right]) {
    side.canvas.ownerDocument = doc; side.canvas.focus = () => { doc.activeElement = side.canvas }
    let arc
    const ctx = side.canvas.getContext()
    ctx.arc = (...args) => { arc = args; side.calls.push(['arc', ...args]) }
    ctx.isPointInPath = (x, y) => !!arc && Math.hypot(x - arc[0], y - arc[1]) <= arc[2]
    ctx.isPointInStroke = () => false
  }
  const node = (tag, className = '') => { const n = doc.createElement(tag); n.className = className; return n }
  const toggle = node('button'), prompt = node('div'), form = node('form'), input = node('input'), status = node('output'), cancel = node('button', 'inversion-cancel')
  form.append(input, status, cancel); prompt.append(form); prompt.hidden = true
  prompt.offsetWidth = 280; prompt.offsetHeight = 120
  const pane = node('section'), definitions = node('textarea', 'inversion-source'), stars = node('input', 'inversion-stars')
  stars.checked = true
  const circles = node('input', 'inversion-full-circles'); circles.checked = false
  const close = node('button', 'inversion-close'), create = node('button', 'inversion-create'), exportStatus = node('output')
  pane.append(definitions, stars, circles, close, create, exportStatus)
  const queryPane = pane.querySelector.bind(pane)
  pane.querySelector = selector => selector === 'canvas' ? right.canvas : queryPane(selector)
  const sliderLayer = node('div')
  const selectors = { canvas: left.canvas, '.equation-panel': f.panel, '.object-attributes': f.popup,
    '.toolbar': f.toolbar, '.number-input': f.numberInput, '.canvas-sliders': sliderLayer,
    '.axes-toggle': f.axesToggle, '.configuration-wizard': f.wizard, '.configuration-open': f.wizardToggle,
    '.asymptote-wizard': f.asymptote, '.asymptote-open': f.asymptoteToggle, '.asymptote-preview-badge': f.asymptoteBadge,
    '.canvas-menu': f.canvasMenu, '.inversion-open': toggle, '.inversion-pane': pane, '.inversion-prompt': prompt, '#equations': f.input }
  const root = { querySelector: selector => selectors[selector] ?? null,
    querySelectorAll: () => Object.values(f.tools), classList: { add: n => { root.active = n }, remove: () => { root.active = undefined } } }
  f.toolbar.closest = () => root.active ? root : null
  session = startApp(root, persistence)
  function open(name = 'O') { if (prompt.hidden) emit(toggle, 'click'); input.value = name; emit(form, 'submit'); browser.flush() }
  function drag(side, x, y, toX, toY, end = 'pointerup') {
    for (const [type, px, py] of [['pointerdown', x, y], ['pointermove', toX, toY], [end, toX, toY]]) {
      emit(side.canvas, type, { button: 0, pointerId: 1, clientX: side.canvas.rect.left + px, clientY: side.canvas.rect.top + py })
    }
  }
  function dots(side = right) {
    side.calls.length = 0
    emit(browser.window, 'resize')
    browser.flush()
    return side.calls.filter(c => c[0] === 'arc' && c[3] === 4).map(([, x, y]) => ({ x, y }))
  }
  function compiled() { const d = createDocument(definitions.value); assert.deepEqual(d.result.errors, []); return d.result }
  return { ...f, browser, left, right, open, close, stars, circles, definitions, status, create, root, session, drag, dots, compiled, toggle, prompt, form, centerInput: input, cancel,
    undo() { emit(doc, 'keydown', { key: 'z', ctrlKey: true }) } }
}

test('wizard validates center names, disables construction shortcuts and only closes explicitly', t => {
  const app = appFixture(t, 'O=(0,0)\nA=(2,0)')
  app.open('missing')
  assert.match(app.status.textContent, /existing point/)
  assert.equal(app.input.readOnly, undefined)
  app.open()
  assert.equal(app.root.active, 'inversion-active')
  assert.equal(app.input.readOnly, true)
  assert.ok(Object.values(app.tools).every(button => button.disabled))
  emit(app.input.ownerDocument, 'keydown', { key: 'Escape' })
  assert.equal(app.root.active, 'inversion-active')
  const before = app.input.value
  emit(app.input, 'keydown', { key: '/', ctrlKey: true })
  assert.equal(app.input.value, before)
  emit(app.close, 'click')
  assert.equal(app.input.readOnly, false)
  assert.equal(app.root.active, undefined)
  assert.ok(Object.values(app.tools).every(button => !button.disabled))
})

test('dragging either canvas updates the inverse definitions, with isolated undo and cancellation', t => {
  const app = appFixture(t, 'O=(0,0)\nA=(2,0)\nB=(0,2)\nC=(2,2)\nG=Centroid(A,B,C)')
  app.open()
  assert.equal(app.compiled().variables.get('A').point.x, 2)
  app.drag(app.left, 520, 300, 640, 300)
  assert.equal(app.compiled().variables.get('A').point.x, 1)
  app.undo()
  assert.equal(app.compiled().variables.get('A').point.x, 2)
  // Read the fitted right-hand point position from the actual renderer.
  app.right.calls.length = 0; app.browser.flush()
  const points = app.right.calls.filter(c => c[0] === 'arc' && c[3] === 4)
  const [, x, y] = points[1]
  app.drag(app.right, x, y, x + 40, y, 'pointercancel')
  assert.equal(app.compiled().variables.get('A').point.x, 2)
  app.drag(app.right, x, y, x + 40, y)
  assert.notEqual(app.compiled().variables.get('A').point.x, 2)
  app.undo()
  assert.equal(app.compiled().variables.get('A').point.x, 2)
})

test('star labels stay out of construction identifiers and disposal releases the second viewport', t => {
  const app = appFixture(t, 'O=(0,0)\nA=(2,0)')
  app.open()
  assert.match(app.definitions.value, /A = \(2,0\)/)
  assert.ok(!app.definitions.value.includes('A^{*} ='))
  app.stars.checked = false; emit(app.stars, 'change')
  emit(app.close, 'click')
  assert.ok(app.browser.observers.some(observer => observer.disconnected))
})

test('selected points follow arrow keys in either canvas with linked updates and undo', t => {
  const app = appFixture(t, 'O=(0,0)\nA=(2,0)')
  app.open()
  app.drag(app.left, 520, 300, 520, 300)
  emit(app.input.ownerDocument, 'keydown', { key: 'ArrowRight' })
  assert.ok(Math.abs(app.dots(app.left)[1].x - 530) < 0.02)
  app.undo()
  assert.equal(app.compiled().variables.get('A').point.x, 2)
  const before = app.dots(app.right)[1]
  app.drag(app.right, before.x, before.y, before.x, before.y)
  assert.equal(app.input.ownerDocument.activeElement, app.right.canvas)
  emit(app.input.ownerDocument, 'keydown', { key: 'ArrowUp', shiftKey: true })
  const after = app.dots(app.right)[1]
  assert.ok(Math.abs(after.x - before.x) < 0.02, `before ${JSON.stringify(before)}, after ${JSON.stringify(after)}`)
  assert.ok(Math.abs(after.y - before.y + 1) < 0.02, `before ${JSON.stringify(before)}, after ${JSON.stringify(after)}`)
  assert.ok(app.dots(app.left)[1].y < 300)
  app.undo()
  assert.equal(app.compiled().variables.get('A').point.y, 0)
})

test('create inverted project transfers live inputs, selected label style and independent definitions', async t => {
  const source = 'O=(0,0)\nA=(2,0)\nB=(0,2)\nG=Midpoint(A,B)'
  const document = createDocument(source)
  let created
  const app = appFixture(t, source, { initial: { document: document.snapshot(), attributes: { named: new Map(), byLine: new Map() },
    view: { center: { x: 0, y: 0 }, scale: 60 }, axesVisible: false, sliderPositions: new Map() },
    save() {}, async createProject(state) { created = state } })
  app.open()
  app.stars.checked = false; emit(app.stars, 'change')
  emit(app.create, 'click')
  await new Promise(resolve => setImmediate(resolve))
  assert.ok(created)
  const independent = createDocument(); independent.restore(created.document)
  assert.deepEqual(independent.result.errors, [])
  assert.ok(created.document.source.includes('Midpoint(Invert(A,O,2),Invert(B,O,2))'))
  assert.ok(!created.document.source.includes('_preimage_A'))
  assert.ok(!created.document.source.includes('_preimage_B'))
  const row = independent.result.graphs.find(g => g.name === 'A').row
  assert.equal(created.attributes.byLine.get(row).label, 'A')
  assert.ok(independent.beginPointMove(row))
})

test('the center prompt is anchored below the wizard button and dismisses without blocking the canvas', t => {
  const app = appFixture(t, 'O=(0,0)\nA=(2,0)')
  app.toggle.rect = { left: 200, bottom: 80 }
  emit(app.toggle, 'click')
  assert.equal(app.prompt.hidden, false)
  assert.equal(app.prompt.style.left, '200px')
  assert.equal(app.prompt.style.top, '84px')
  assert.equal(app.root.active, undefined)
  assert.equal(app.input.readOnly, undefined)
  app.toggle.rect = { left: 160, bottom: 100 }
  emit(app.browser.window, 'resize')
  assert.equal(app.prompt.style.left, '160px')
  assert.equal(app.prompt.style.top, '104px')
  emit(app.input.ownerDocument, 'pointerdown')
  assert.equal(app.prompt.hidden, true)
  emit(app.toggle, 'click')
  emit(app.prompt, 'keydown', { key: 'Escape' })
  assert.equal(app.prompt.hidden, true)
  assert.equal(app.toggle.focused, true)
  emit(app.toggle, 'click')
  emit(app.cancel, 'click')
  assert.equal(app.prompt.hidden, true)
})

for (const expression of ['(2,0)', 'Point()']) test(`an inverted ${expression} free point follows the pointer with its grab offset`, t => {
  const source = `O=(0,0)\nA=${expression}`
  const document = createDocument(source)
  if (expression === 'Point()') document.beginPointMove(2).move({ x: 2, y: 0 })
  const app = appFixture(t, source, { initial: { document: document.snapshot(), attributes: { named: new Map(), byLine: new Map() },
    view: { center: { x: 0, y: 0 }, scale: 60 }, axesVisible: false, sliderPositions: new Map() }, save() {} })
  app.open()
  const [o, a] = app.dots()
  app.drag(app.right, a.x - 3, a.y + 3, a.x + 61, a.y + 35)
  const [afterO, afterA] = app.dots()
  assert.ok(Math.abs(afterA.x - a.x - 64) < 0.15)
  assert.ok(Math.abs(afterA.y - a.y - 32) < 0.15)
  assert.deepEqual(afterO, o)
  app.undo()
  const [, restoredA] = app.dots()
  assert.ok(Math.hypot(restoredA.x - a.x, restoredA.y - a.y) < 0.01)
})

test('a point on an inverted line snaps to the nearest image-circle point', t => {
  const app = appFixture(t, 'O=(0,0)\nA=(2,0)\ng=Line((0,1),(1,1))\nP=Point(g)')
  app.open()
  const [o, a, p] = app.dots()
  const scale = (a.x - o.x) / 2
  app.drag(app.right, p.x, p.y, o.x + scale, o.y - 2 * scale)
  const [, , moved] = app.dots()
  assert.ok(Math.abs(moved.x - o.x - 2 * scale) < 0.01)
  assert.ok(Math.abs(moved.y - o.y + 2 * scale) < 0.01)
  app.undo()
  const [, , restored] = app.dots()
  assert.ok(Math.hypot(restored.x - p.x, restored.y - p.y) < 0.01)
})

test('the complete-circle checkbox updates rendering and is copied into a new project', async t => {
  const source = 'O=(0,0)\nA=(0,1)\nB=(1,1)\ns=Segment(A,B)'
  const document = createDocument(source)
  let created
  const app = appFixture(t, source, { initial: { document: document.snapshot(), attributes: { named: new Map(), byLine: new Map() },
    view: { center: { x: 0, y: 0 }, scale: 60 }, axesVisible: false, sliderPositions: new Map() },
    save() {}, async createProject(state) { created = state } })
  app.open()
  const before = app.compiled().variables.get('s').equation
  app.circles.checked = true; emit(app.circles, 'change')
  app.right.calls.length = 0; app.browser.flush()
  assert.ok(app.right.calls.some(call => call[0] === 'ellipse'))
  assert.deepEqual(app.compiled().variables.get('s').equation, before)
  emit(app.create, 'click')
  await new Promise(resolve => setImmediate(resolve))
  const independent = createDocument(); independent.restore(created.document)
  const row = independent.result.graphs.find(g => g.name === 's').row
  assert.equal(created.attributes.byLine.get(row).inversionFullCircles, true)
})

test('the wizard and exported project retain native constrained angles through left-side curve changes and undo', async t => {
  const source = 'O=(0,0)\nA=(3,0)\nc=Circle(A,1)\nP=Point(c)'
  const original = createDocument(source)
  original.beginPointMove(4).move({ x: 3, y: 1 })
  let created
  const app = appFixture(t, source, { initial: { document: original.snapshot(), attributes: { named: new Map(), byLine: new Map() },
    view: { center: { x: 0, y: 0 }, scale: 60 }, axesVisible: false, sliderPositions: new Map() },
    save() {}, async createProject(state) { created = state } })
  app.open()
  assert.match(app.definitions.value, /P = Point\(c\)/)
  assert.ok(!app.definitions.value.includes('_preimage_P'))
  assert.ok(!app.definitions.value.includes('_preimage_A'))
  emit(app.create, 'click'); await new Promise(resolve => setImmediate(resolve))
  const before = createDocument(); before.restore(created.document)
  const p = before.result.graphs.find(graph => graph.name === 'P').row
  const originalParameter = before.result.pointInputs.get(p).parameters
  // Original canvas: A=(3,0) is at (580,300); move it to (4,1).
  app.drag(app.left, 580, 300, 640, 240)
  emit(app.create, 'click'); await new Promise(resolve => setImmediate(resolve))
  const after = createDocument(); after.restore(created.document)
  assert.deepEqual(after.result.pointInputs.get(p).parameters, originalParameter)
  const power = before.getPoint('A').x * 3
  assert.ok(Math.hypot(after.getPoint('P').x - 0.2125 * power, after.getPoint('P').y - 0.1125 * power) < 1e-9)
  app.undo()
  emit(app.create, 'click'); await new Promise(resolve => setImmediate(resolve))
  const restored = createDocument(); restored.restore(created.document)
  assert.deepEqual(restored.result.pointInputs.get(p), before.result.pointInputs.get(p))
  assert.equal(restored.result.editablePoints.get(p), p)
  assert.equal(restored.result.inversionHandles?.size ?? 0, 0)
})

test('cancelling a source-side curve drag restores the inverse point input and its saved parameter exactly', async t => {
  const source = 'O=(0,0)\nA=(3,0)\nc=Circle(A,1)\nP=Point(c)'
  const original = createDocument(source)
  original.beginPointMove(4).move({ x: 3, y: 1 })
  let created
  const app = appFixture(t, source, { initial: { document: original.snapshot(), attributes: { named: new Map(), byLine: new Map() },
    view: { center: { x: 0, y: 0 }, scale: 60 }, axesVisible: false, sliderPositions: new Map() },
    save() {}, async createProject(state) { created = state } })
  app.open()
  emit(app.create, 'click'); await new Promise(resolve => setImmediate(resolve))
  const before = created.document
  app.drag(app.left, 580, 300, 640, 240, 'pointercancel')
  emit(app.create, 'click'); await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(created.document, before)
})
