/* Exercises native clipboard events, dependency copies, collision naming, and canvas menus. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { attributeApp, emit } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'

const select = (app, rows) => rows.forEach((row, index) =>
  emit(app.elements['.editor-line-numbers'].children[row - 1], 'click', { metaKey: index > 0 }))
const selected = app => app.elements['.editor-highlight-lines'].children.flatMap((row, index) => row.classList.contains('is-selected') ? [index + 1] : [])
const transfer = () => {
  const entries = new Map()
  return { getData: type => entries.get(type) ?? '', setData: (type, value) => entries.set(type, value) }
}
function clipboard(app, type, data = transfer()) {
  const event = new Event(type, { cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: data })
  app.canvas.ownerDocument.dispatchEvent(event)
  return { event, data }
}
const menu = (app, x = 800, y = 500) => emit(app.canvas, 'contextmenu', { clientX: x, clientY: y })

test('copy/paste duplicates dependencies with subscript names and selects only copied roots', t => {
  const source = 'A=(0,0)\nB=(2,0)\ng=Segment(A,B)'
  const app = attributeApp(t, source)
  app.open(3)
  app.set('marker-style', 'slashes')
  app.set('marker-count', '2')
  app.set('marker-size', '14')
  select(app, [3])
  const { data, event } = clipboard(app, 'copy')
  assert.equal(event.defaultPrevented, true)
  assert.equal(data.getData('text/plain'), source)
  clipboard(app, 'paste', data)
  assertEditorSource(app.input, `${source}\nA_{1}=(0,0)\nB_{1}=(2,0)\ng_{1}=Segment(A_{1},B_{1})`)
  assert.deepEqual(selected(app), [6])
  app.open(6)
  assert.equal(app.field('label-visible').checked, false, 'copying preserves automatic curve label defaults')
  assert.equal(app.field('marker-style').value, 'slashes')
  assert.equal(app.field('marker-count').value, '2')
  assert.equal(app.field('marker-size').value, '14')
  app.canvas.focus()
  app.drag(500, 560)
  assert.match(app.input.value, /A_\{1\}=\(1,0\)\nB_\{1\}=\(3,0\)/)
  assert.ok(app.input.value.startsWith(source))
  app.undo()
  app.undo()
  assertEditorSource(app.input, source)
  app.undo(true)
  assert.match(app.input.value, /g_\{1\}=Segment\(A_\{1\},B_\{1\}\)/)
  app.canvas.focus()
  clipboard(app, 'paste', data)
  assert.match(app.input.value, /A_\{2\}=\(0,0\)\nB_\{2\}=\(2,0\)\ng_\{2\}=Segment\(A_\{2\},B_\{2\}\)/)
})

test('copied Graph strings, distance shorthand, aliases, and polygon targets rename together', t => {
  const source = 'A=(0,0)\nB=(2,0)\nC=(0,2)\ns=AB\ng=Graph("y=A.x")\na,b,c,tri=Polygon(A,B,C)\nq=tri'
  const app = attributeApp(t, source)
  select(app, [4, 5, 7])
  const { data } = clipboard(app, 'copy')
  clipboard(app, 'paste', data)
  assert.match(app.input.value, /s_\{1\}=\(A_\{1\} B_\{1\}\)/)
  assert.match(app.input.value, /g_\{1\}=Graph\("y=A_\{1\}.x"\)/)
  assert.match(app.input.value, /a_\{1\},b_\{1\},c_\{1\},tri_\{1\}=Polygon\(A_\{1\},B_\{1\},C_\{1\}\)/)
  assert.match(app.input.value, /q_\{1\}=tri_\{1\}/)
  assert.equal(app.errors.textContent, '')
})

test('cut and paste preserve Point inputs, appearance, custom captions, and one-step undo', t => {
  const source = 'P=Point()\nQ=(2,0)'
  const app = attributeApp(t, source)
  app.drag(500, 507, 311)
  app.open(1)
  app.set('custom-color', '#12abcd')
  app.set('label', 'Original', 'input')
  select(app, [1])
  const { data } = clipboard(app, 'cut')
  assertEditorSource(app.input, 'Q=(2,0)')
  app.undo()
  assertEditorSource(app.input, source)
  app.undo(true)
  app.canvas.focus()
  clipboard(app, 'paste', data)
  assertEditorSource(app.input, 'Q=(2,0)\nP=Point()')
  assert.deepEqual(app.dots(), [[520, 300], [407, 291]])
  app.open(2)
  assert.equal(app.field('label').value, 'Original')
  assert.equal(app.button(2).style['--object-color'], '#12abcd')
  app.undo()
  assertEditorSource(app.input, 'Q=(2,0)')
  app.undo(true)
  assert.deepEqual(app.dots(), [[520, 300], [407, 291]])
})

test('plain source paste reserves incoming names and does not hijack text editing', t => {
  const app = attributeApp(t, 'A=(0,0)')
  const data = transfer()
  data.setData('text/plain', 'A=(2,0)\nA_{1}=(4,0)\ng=Line(A,A_{1})')
  app.canvas.ownerDocument.activeElement = app.input
  assert.equal(clipboard(app, 'paste', data).event.defaultPrevented, false)
  assertEditorSource(app.input, 'A=(0,0)')
  app.canvas.focus()
  clipboard(app, 'paste', data)
  assert.match(app.input.value, /A_\{2\}=\(2,0\)\nA_\{1\}=\(4,0\)\ng=Line\(A_\{2\},A_\{1\}\)/)
  assert.equal(app.errors.textContent, '')
})

test('right click preserves a group, edits mini attributes, and expands the full panel', t => {
  const app = attributeApp(t, 'P=(0,0)\nQ=(2,0)')
  select(app, [1, 2])
  menu(app, 500, 320)
  assert.equal(app.canvasMenu.hidden, false)
  assert.deepEqual(selected(app), [1, 2])
  assert.equal(app.menuElements.copy.hidden, false)
  const custom = app.canvasMenu.querySelector('.attributes-custom-color')
  custom.value = '#a1b2c3'
  emit(custom, 'change')
  for (const row of [1, 2]) assert.equal(app.button(row).style['--object-color'], '#a1b2c3')
  assert.equal(app.canvasMenu.querySelector('.attributes-color-preview').style['--color'], '#a1b2c3')
  assert.deepEqual(app.field('recent-colors').children.map(button => button.dataset.color), ['#333333'])
  emit(app.canvasMenu.querySelector('.attributes-color-add'), 'click')
  assert.equal(app.field('recent-colors').children[0].dataset.color, '#a1b2c3')
  emit(app.menuElements.expand, 'click')
  assert.equal(app.canvasMenu.hidden, true)
  assert.equal(app.popup.hidden, false)
  assert.equal(app.field('title').textContent, '2 objects')
  assert.equal(app.field('label').hidden, true)
  assert.equal(app.field('label').disabled, true)
  app.set('label', 'Shared', 'input')
  for (const row of [1, 2]) {
    select(app, [row])
    app.open(row)
    assert.equal(app.field('label').value, row === 1 ? 'P' : 'Q')
  }
})

test('empty canvas menus offer paste and right-drag selection does not open a menu', t => {
  const app = attributeApp(t, 'P=(0,0)\nQ=(2,0)')
  menu(app)
  assert.equal(app.canvasMenu.hidden, false)
  for (const key of ['copy', 'cut', 'expand', 'appearance']) assert.equal(app.menuElements[key].hidden, true)
  emit(app.canvas.ownerDocument, 'keydown', { key: 'Escape' })
  assert.equal(app.canvasMenu.hidden, true)
  for (const [type, x, y] of [['pointerdown', 450, 270], ['pointermove', 650, 350], ['pointerup', 650, 350]]) {
    emit(app.canvas, type, { button: 2, pointerId: 5, clientX: x, clientY: y })
  }
  menu(app, 650, 350)
  assert.equal(app.canvasMenu.hidden, true)
  assert.deepEqual(selected(app), [1, 2])
  emit(app.canvas, 'keydown', { key: 'F10', shiftKey: true })
  assert.equal(app.canvasMenu.hidden, false)
})

test('menu copy/cut/paste use the system clipboard and release native event handlers', async t => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  let text = ''
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    clipboard: { async writeText(value) { text = value }, async readText() { return text } },
  } })
  t.after(() => descriptor ? Object.defineProperty(globalThis, 'navigator', descriptor) : delete globalThis.navigator)
  const app = attributeApp(t, 'P=(0,0)')
  select(app, [1])
  menu(app)
  emit(app.menuElements.copy, 'click')
  await new Promise(setImmediate)
  assert.equal(text, 'P=(0,0)')
  menu(app)
  emit(app.menuElements.paste, 'click')
  await new Promise(setImmediate)
  assert.match(app.input.value, /P_\{1\}=\(0,0\)/)
  menu(app)
  emit(app.menuElements.cut, 'click')
  await new Promise(setImmediate)
  assertEditorSource(app.input, 'P=(0,0)')
  app.canvas.focus()
  app.dispose()
  assert.equal(clipboard(app, 'paste', transfer()).event.defaultPrevented, false)
  assert.equal(app.browser.frames.size, 0)
})

test('denied menu clipboard access preserves a cut selection and permits native paste as a fallback', async t => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    clipboard: { async writeText() { throw new Error('denied') }, async readText() { throw new Error('denied') } },
  } })
  t.after(() => descriptor ? Object.defineProperty(globalThis, 'navigator', descriptor) : delete globalThis.navigator)
  const app = attributeApp(t, 'P=(0,0)')
  select(app, [1])
  menu(app)
  emit(app.menuElements.cut, 'click')
  await new Promise(setImmediate)
  assertEditorSource(app.input, 'P=(0,0)')
  assert.equal(app.canvasMenu.hidden, false)
  assert.equal(app.menuElements.status.hidden, false)
  const data = transfer()
  data.setData('text/plain', 'Q=(2,0)')
  assert.equal(clipboard(app, 'paste', data).event.defaultPrevented, true)
  assertEditorSource(app.input, 'P=(0,0)\nQ=(2,0)')
})

test('Control clipboard shortcuts also work on macOS without replacing text input behavior', async t => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  let text = ''
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    platform: 'MacIntel', clipboard: { async writeText(value) { text = value }, async readText() { return text } },
  } })
  t.after(() => descriptor ? Object.defineProperty(globalThis, 'navigator', descriptor) : delete globalThis.navigator)
  const app = attributeApp(t, 'P=(0,0)')
  select(app, [1])
  emit(app.canvas.ownerDocument, 'keydown', { key: 'c', ctrlKey: true })
  await new Promise(setImmediate)
  assert.equal(text, 'P=(0,0)')
  emit(app.canvas.ownerDocument, 'keydown', { key: 'v', ctrlKey: true })
  await new Promise(setImmediate)
  assert.match(app.input.value, /P_\{1\}=\(0,0\)/)
  app.canvas.ownerDocument.activeElement = app.input
  emit(app.canvas.ownerDocument, 'keydown', { key: 'x', ctrlKey: true })
  await new Promise(setImmediate)
  assert.match(app.input.value, /P_\{1\}=\(0,0\)/)
  app.canvas.focus()
  emit(app.canvas.ownerDocument, 'keydown', { key: 'x', ctrlKey: true })
  await new Promise(setImmediate)
  assertEditorSource(app.input, 'P=(0,0)')
})

test('right-click Trace adds a live point or curve definition in one undo step', t => {
  const app = attributeApp(t, '(0,0)\nc=Circle((2,0),1)')
  menu(app, 500, 320)
  assert.equal(app.menuElements.trace.hidden, false)
  emit(app.menuElements.trace, 'click')
  assert.equal(app.canvasMenu.hidden, true)
  assert.match(app.input.value, /^A = \(0,0\)/)
  assert.match(app.input.value, /Trace\(A\)/)
  assert.equal(app.errors.textContent, '')
  const pointTrace = app.input.value
  app.undo()
  assertEditorSource(app.input, '(0,0)\nc=Circle((2,0),1)')
  app.undo(true)
  assert.equal(app.input.value, pointTrace)
  app.open(3)
  assert.equal(app.field('label-row').hidden, true)
  // Curve picking in this fixture normally reports no stroke hits.
  app.canvas.getContext().isPointInStroke = () => true
  menu(app, 680, 320)
  assert.equal(app.menuElements.trace.hidden, false)
  emit(app.menuElements.trace, 'click')
  assert.match(app.input.value, /Trace\(c\)/)
  app.open(4)
  assert.equal(app.field('custom-color').value, '#333333')
  assert.equal(Number(app.field('thickness').value), 1)
  assert.equal(app.field('line-style').value, 'solid')
  assert.equal(app.field('label-row').hidden, true)
  app.undo()
  assert.equal(app.input.value, pointTrace)
})
