/* Expanded controls and validation keep floating UI inside the screen. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'
import { attributeApp, browserFixture, emit } from './helpers/app-fixture.mjs'

const { createNumberInput } = await import(moduleUrl('src/ui/number-input/index.ts'))
const { createToolbar } = await import(moduleUrl('src/ui/toolbar/index.ts'))

function inside(popup, screen, margin = 8) {
  const left = parseFloat(popup.style.left), top = parseFloat(popup.style.top)
  assert.ok(left >= margin && left + popup.offsetWidth <= screen.clientWidth - margin)
  assert.ok(top >= margin && top + popup.offsetHeight <= screen.clientHeight - margin)
}

test('appearance panels follow expanding boundary and fill color selectors at the bottom edge', t => {
  const app = attributeApp(t, 'c=Circle((0,0),1)')
  const boundary = app.field('color-picker')
  const fillRoot = app.field('fill-color-controls')
  const fill = fillRoot.querySelector('.attributes-color-picker')
  Object.defineProperty(app.popup, 'offsetHeight', {
    get: () => 180 + (boundary.hidden ? 0 : 220) + (fill.hidden ? 0 : 220),
  })
  app.button(1).rect = { left: 990, right: 1014, top: 740 }
  app.open(1)
  const observer = app.browser.observers.at(-1)
  assert.equal(app.popup.style.top, '580px')
  emit(app.field('color-picker-toggle'), 'click')
  observer.callback()
  assert.equal(app.popup.style.top, '360px')
  inside(app.popup, app.input.ownerDocument.documentElement)
  emit(fillRoot.querySelector('.attributes-color-picker-toggle'), 'click')
  observer.callback()
  inside(app.popup, app.input.ownerDocument.documentElement)
  app.dispose()
  assert.equal(observer.disconnected, true)
})

test('canvas menus reposition after expanding their color selector and release size observation', t => {
  const app = attributeApp(t, 'P=(0,0)')
  emit(app.elements['.editor-line-numbers'].children[0], 'click')
  const picker = app.canvasMenu.querySelector('.attributes-color-picker')
  Object.defineProperty(app.canvasMenu, 'offsetHeight', { get: () => picker.hidden ? 360 : 580 })
  emit(app.canvas, 'contextmenu', { clientX: 1000, clientY: 750 })
  const observer = app.browser.observers.at(-1)
  assert.equal(app.canvasMenu.style.top, '400px')
  emit(app.canvasMenu.querySelector('.attributes-color-picker-toggle'), 'click')
  observer.callback()
  assert.equal(app.canvasMenu.style.top, '180px')
  inside(app.canvasMenu, app.input.ownerDocument.documentElement)
  emit(app.input.ownerDocument, 'keydown', { key: 'Escape' })
  assert.equal(observer.disconnected, true)
})

test('numeric construction validation stays inline and stops listening after disposal', t => {
  const browser = browserFixture(t)
  const { numberInput: element, numberForm, numberError, numberField } = editorFixture()
  let submitted
  const input = createNumberInput(element, () => {}, value => { submitted = value }, () => {})
  t.after(() => input.dispose())
  input.open('Radius', false)
  emit(numberForm, 'submit')
  assert.ok(numberError.textContent)
  assert.equal(element.style.top, undefined)
  assert.equal(browser.observers.length, 0)
  numberField.value = '2'; emit(numberForm, 'submit')
  assert.equal(submitted, 2)
  input.dispose(); numberField.value = '3'; emit(numberForm, 'submit')
  assert.equal(submitted, 2)
})

test('tool menus fit a short screen even when their toolbar anchor is at its bottom', t => {
  browserFixture(t)
  const { toolbar, toggles, menus } = editorFixture()
  toolbar.ownerDocument.documentElement.clientHeight = 120
  toolbar.children[1].rect = { left: 990, top: 90, right: 1014, bottom: 114 }
  Object.assign(menus[1], { offsetWidth: 214, offsetHeight: 108 })
  const controller = createToolbar(toolbar, () => {})
  t.after(() => controller.dispose())
  emit(toggles[1], 'click')
  inside(menus[1], toolbar.ownerDocument.documentElement, 4)
})
