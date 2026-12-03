/* Settings persist on input, retaining the last valid value through partial edits. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'
import { browserFixture, canvasFixture, emit } from './helpers/app-fixture.mjs'
const { createSettingsUI } = await import(moduleUrl('src/ui/settings/index.ts'))
const { defaultSettings, getSettings, updateSettings, loadSettings, settingsStorageKey } = await import(moduleUrl('src/settings/model.ts'))

test('preferences persist before blur and recover from empty and out-of-range input', t => {
 const browser = browserFixture(t), doc = editorFixture().panel.ownerDocument
 updateSettings(defaultSettings()); t.after(() => updateSettings(defaultSettings()))
 const stored = new Map()
 browser.window.localStorage = { getItem: key => stored.get(key), setItem: (key, value) => stored.set(key, value) }
 function node() {
  const element = doc.createElement('div'), children = new Map()
  element.querySelector = selector => {
   if (!children.has(selector)) {
    const child = selector === '.settings-style-preview canvas' ? canvasFixture().canvas : node()
    child.ownerDocument = doc; children.set(selector, child)
   }
   return children.get(selector)
  }
  element.querySelectorAll = () => []
  element.close = () => {}
  return element
 }
 const root = node(), dialog = root.querySelector('#settings-dialog')
 const ui = createSettingsUI(root, { current: () => undefined, apply: () => false })
 t.after(() => ui.dispose())
 const field = doc.createElement('input'); field.type = 'number'; field.dataset.setting = 'canvas.zoomSpeed'
 const status = dialog.querySelector('.settings-status')
 function edit(value, type = 'input') {
  field.value = value
  const event = new Event(type)
  Object.defineProperty(event, 'target', { value: field })
  dialog.dispatchEvent(event)
 }
 edit('1.7')
 assert.equal(getSettings().canvas.zoomSpeed, 1.7)
 assert.equal(JSON.parse(stored.get(settingsStorageKey)).settings.canvas.zoomSpeed, 1.7)
 for (const text of ['', '4']) {
  edit(text)
  assert.equal(field.value, text)
  assert.equal(getSettings().canvas.zoomSpeed, 1.7)
  assert.equal(status.classList.contains('is-error'), true)
 }
 edit('2.3')
 assert.equal(status.classList.contains('is-error'), false)
 updateSettings(defaultSettings()); loadSettings(browser.window.localStorage)
 assert.equal(getSettings().canvas.zoomSpeed, 2.3)
 edit('', 'change'); assert.equal(field.value, '2.3')
 ui.dispose(); edit('1.2')
 assert.equal(getSettings().canvas.zoomSpeed, 2.3)
})
