/* Menu keyboard focus skips unavailable commands and wraps consistently. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'
import { browserFixture, emit, pointApp } from './helpers/app-fixture.mjs'
const { navigateMenu } = await import(moduleUrl('src/ui/menu-navigation.ts'))
const { createToolbar } = await import(moduleUrl('src/ui/toolbar/index.ts'))
const { createWizardMenu } = await import(moduleUrl('src/ui/toolbar/wizards.ts'))

function key(current, items, name) {
  const event = Object.assign(new Event('keydown', { cancelable: true }), { key: name })
  navigateMenu(event, items, current)
  return event.defaultPrevented
}

test('menu arrows wrap around hidden and disabled commands; Home and End choose available endpoints', () => {
  const doc = editorFixture().panel.ownerDocument
  const items = Array.from({ length: 6 }, () => doc.createElement('button'))
  items[0].hidden = items[3].hidden = true
  items[2].disabled = items[5].disabled = true
  items[1].focus()
  for (const [name, target] of [['ArrowDown', 4], ['ArrowDown', 1], ['ArrowUp', 4], ['Home', 1], ['End', 4]]) {
    assert.equal(key(doc.activeElement, items, name), true)
    assert.equal(doc.activeElement, items[target], name)
  }
})

test('empty menus, unavailable commands, unrelated focus, and ordinary keys retain native keyboard behavior', () => {
  const doc = editorFixture().panel.ownerDocument
  const button = doc.createElement('button'), input = doc.createElement('input')
  input.focus()
  for (const name of ['ArrowDown', 'ArrowUp', 'Home', 'End']) {
    assert.equal(key(button, [], name), false)
    assert.equal(key(input, [button], name), false)
    button.disabled = true
    assert.equal(key(button, [button], name), false)
    button.disabled = false
    assert.equal(doc.activeElement, input)
  }
  button.focus()
  for (const name of ['Tab', 'Escape', 'Enter', 'a']) {
    assert.equal(key(button, [button], name), false)
    assert.equal(doc.activeElement, button)
  }
  assert.equal(key(button, [button], 'ArrowDown'), true)
  assert.equal(doc.activeElement, button)
})

test('toolbar menus use shared focus navigation and release handlers when disposed', t => {
  browserFixture(t)
  const fixture = editorFixture(), doc = fixture.toolbar.ownerDocument
  const toolbar = createToolbar(fixture.toolbar, () => {})
  t.after(() => toolbar.dispose())
  const panel = fixture.menus.findIndex(menu => menu.children.length > 2)
  const items = fixture.menus[panel].children
  assert.ok(items.length > 2)
  items[1].disabled = true
  emit(fixture.toggles[panel], 'keydown', { key: 'ArrowDown' })
  assert.equal(doc.activeElement, items[0])
  emit(items[0], 'keydown', { key: 'ArrowDown' })
  assert.equal(doc.activeElement, items[2])
  emit(items[2], 'keydown', { key: 'Home' })
  assert.equal(doc.activeElement, items[0])
  emit(items[0], 'keydown', { key: 'ArrowUp' })
  assert.equal(doc.activeElement, items.at(-1))
  toolbar.dispose()
  emit(items.at(-1), 'keydown', { key: 'Home' })
  assert.equal(doc.activeElement, items.at(-1))
})

test('wizard menus share wrapping and endpoint navigation while preserving dismissal focus', t => {
  browserFixture(t)
  const doc = editorFixture().panel.ownerDocument, toolbar = doc.createElement('div')
  const root = doc.createElement('div'), toggle = doc.createElement('button'), popup = doc.createElement('div')
  root.className = 'wizard-menu'; toggle.className = 'wizard-menu-toggle'; popup.className = 'wizard-menu-popup'
  const items = Array.from({ length: 3 }, () => doc.createElement('button'))
  popup.querySelectorAll = () => items
  popup.append(...items); root.append(toggle, popup); toolbar.append(root)
  const menu = createWizardMenu(toolbar, () => {})
  t.after(() => menu.dispose())
  emit(toggle, 'keydown', { key: 'ArrowUp' })
  assert.equal(doc.activeElement, items[2])
  emit(items[2], 'keydown', { key: 'ArrowDown' })
  assert.equal(doc.activeElement, items[0])
  emit(items[0], 'keydown', { key: 'End' })
  assert.equal(doc.activeElement, items[2])
  emit(items[2], 'keydown', { key: 'Home' })
  assert.equal(doc.activeElement, items[0])
  emit(doc, 'keydown', { key: 'Escape' })
  assert.equal(popup.hidden, true)
  assert.equal(doc.activeElement, toggle)
})

test('canvas menu keyboard navigation skips hidden object actions and leaves appearance fields alone', t => {
  const app = pointApp(t, ''), doc = app.canvas.ownerDocument
  emit(app.canvas, 'contextmenu', { clientX: 700, clientY: 400 })
  const paste = app.canvasMenu.querySelector('.canvas-menu-paste')
  assert.equal(app.canvasMenu.hidden, false)
  assert.equal(doc.activeElement, paste)
  for (const name of ['ArrowDown', 'ArrowUp', 'Home', 'End']) {
    emit(doc, 'keydown', { key: name })
    assert.equal(doc.activeElement, paste)
  }
  const input = app.canvasMenu.querySelector('.attributes-custom-color')
  input.focus()
  emit(doc, 'keydown', { key: 'Home' })
  assert.equal(doc.activeElement, input)
  emit(doc, 'keydown', { key: 'Escape' })
  assert.equal(app.canvasMenu.hidden, true)
  assert.equal(doc.activeElement, app.canvas)
})

test('canvas menu keyboard navigation starts with clipboard commands and ends with delete', t => {
  const app = pointApp(t, 'P=(0,0)'), doc = app.canvas.ownerDocument
  emit(app.canvas, 'contextmenu', { clientX: 500, clientY: 320 })
  assert.equal(doc.activeElement, app.menuElements.cut)
  for (const name of ['copy', 'paste', 'rename', 'trace', 'expand', 'delete', 'cut']) {
    emit(doc, 'keydown', { key: 'ArrowDown' })
    assert.equal(doc.activeElement, app.menuElements[name], name)
  }
  emit(doc, 'keydown', { key: 'End' })
  assert.equal(doc.activeElement, app.menuElements.delete)
  emit(doc, 'keydown', { key: 'Home' })
  assert.equal(doc.activeElement, app.menuElements.cut)
})
