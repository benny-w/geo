/* Covers result targeting, keyboard access, copying, and settings updates. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'
import { browserFixture } from './helpers/app-fixture.mjs'

const { createAnnotations } = await import(moduleUrl('src/ui/editor/annotations.ts'))
const { createEditor } = await import(moduleUrl('src/ui/editor/index.ts'))
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { defaultSettings, updateSettings } = await import(moduleUrl('src/settings/model.ts'))

function eventAt(target, type, properties) {
  const event = Object.assign(new Event(type, { cancelable: true }), properties)
  target.dispatchEvent(event)
  return event.defaultPrevented
}

function annotationsFixture(t, source, withEditor = false) {
  browserFixture(t)
  const { panel, input, elements } = editorFixture(source)
  const annotations = withEditor ? createEditor(panel, () => {}, () => {}) : createAnnotations(panel, () => {})
  t.after(() => annotations.dispose())
  const program = runProgram(source)
  if (withEditor) annotations.render(program, new Map())
  else annotations.render(source.split('\n').length, program, new Map())
  const viewport = elements['.editor-results']
  const scroller = elements['.editor-input-scroll']
  const rows = elements['.editor-result-lines'].children
  const menu = panel.children[0]
  return { annotations, viewport, scroller, rows, menu, input, doc: panel.ownerDocument }
}

test('secondary clicks target the visible part of a scrolled annotation without handling primary presses', t => {
  const { scroller, viewport, rows, menu } = annotationsFixture(t, 'a=2\nb=1/3\n')
  viewport.rect = { left: 50, top: 100, right: 300, bottom: 200 }
  rows[0].rect = { top: 76, height: 24 }
  rows[1].firstElementChild.rect = { left: 250, top: 100, right: 340, bottom: 124 }
  const position = { clientX: 280, clientY: 112 }
  assert.equal(eventAt(scroller, 'mousedown', { ...position, button: 0 }), false)
  assert.equal(eventAt(scroller, 'mousedown', { ...position, button: 2 }), true)
  assert.equal(eventAt(scroller, 'contextmenu', { ...position, clientX: 310 }), false)
  assert.equal(eventAt(scroller, 'contextmenu', { ...position, clientX: 200 }), false)
  assert.equal(menu.hidden, true)
  assert.equal(eventAt(scroller, 'contextmenu', position), true)
  assert.equal(menu.hidden, false)
  assert.equal(menu.children[0].textContent, 'Line 2 · Number')
  assert.equal(menu.children[1].textContent, String(1 / 3))
  assert.equal(rows[1].firstElementChild.dataset.tooltip, undefined)
})

test('the caret row opens the result menu, copies the full value, and restores editor focus', async t => {
  const { annotations, input, menu, rows, doc } = annotationsFixture(t, 'A=(2,0)\nB=(0,1)\ns=Segment(A,B)\n\n', true)
  const clipboard = []
  const navigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    clipboard: { async writeText(text) { clipboard.push(text) } },
  } })
  t.after(() => Object.defineProperty(globalThis, 'navigator', navigator))
  input.selectionStart = input.selectionEnd = input.value.indexOf('s=') + 1
  const open = () => eventAt(input, 'keydown', { key: 'F10', shiftKey: true })
  assert.equal(open(), true)
  const copy = menu.children[3]
  assert.equal(doc.activeElement, copy)
  assert.equal(menu.children[0].textContent, 'Line 3 · Segment')
  assert.equal(eventAt(menu, 'keydown', { key: 'Escape' }), true)
  assert.equal(doc.activeElement, input)
  assert.equal(menu.hidden, true)
  assert.equal(open(), true)
  copy.click()
  await Promise.resolve()
  assert.deepEqual(clipboard, [String(Math.sqrt(5))])
  assert.equal(doc.activeElement, input)
  assert.equal(menu.hidden, true)
  assert.equal(input.selectionEnd, input.value.indexOf('s=') + 1)
  assert.equal(rows[2].firstElementChild.getAttribute('tabindex'), null)
  input.selectionStart = input.selectionEnd = input.value.length
  assert.equal(open(), false)
  annotations.dispose()
  assert.equal(menu.parentElement, null)
})

test('annotation shading updates an already rendered editor and stops after disposal', t => {
  const source = 'n=1/3\nA=(n,0)\n'
  const { annotations, viewport, rows } = annotationsFixture(t, source)
  t.after(() => updateSettings(defaultSettings()))
  assert.equal(viewport.classList.contains('is-shaded'), false)
  assert.deepEqual(rows.slice(0, 2).map(row => row.firstElementChild.dataset.kind), ['number', 'point'])
  const settings = defaultSettings()
  settings.editor.shadeAnnotations = true
  assert.equal(updateSettings(settings), true)
  assert.equal(viewport.classList.contains('is-shaded'), true)
  annotations.dispose()
  updateSettings(defaultSettings())
  assert.equal(viewport.classList.contains('is-shaded'), true)
})
