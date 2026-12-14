/* Wizards share one dropdown with keyboard navigation and visible focus return. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'
import { browserFixture, emit } from './helpers/app-fixture.mjs'
const { createWizardMenu, wizardAnchor } = await import(moduleUrl('src/ui/toolbar/wizards.ts'))
const { createToolbar } = await import(moduleUrl('src/ui/toolbar/index.ts'))

function setup(t) {
  const browser = browserFixture(t), f = editorFixture(), doc = f.panel.ownerDocument
  const make = (tag, className) => Object.assign(doc.createElement(tag), { className })
  const root = make('div', 'wizard-menu'), toggle = make('button', 'wizard-menu-toggle')
  const menu = make('div', 'wizard-menu-popup'), items = [f.wizardToggle, make('button', 'inversion-open'), f.asymptoteToggle]
  menu.append(...items); root.append(toggle, menu); f.toolbar.append(root)
  menu.querySelectorAll = () => items
  items.forEach(item => { item.closest = () => root })
  let opened = 0
  const ui = createWizardMenu(f.toolbar, () => opened++)
  t.after(() => ui.dispose())
  return { ...f, ...browser, doc, root, toggle, menu, items, ui, opened: () => opened }
}

test('all wizard buttons live in the single construction toolbar dropdown', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const menu = html.match(/class="wizard-menu"[\s\S]*?(?=class="command-dialog)/)[0]
  for (const name of ['configuration', 'inversion', 'moving-points', 'asymptote', 'renaming']) {
    assert.equal([...html.matchAll(new RegExp(`class="${name}-open"`, 'g'))].length, 1)
    assert.match(menu, new RegExp(`role="menuitem" class="${name}-open"`))
  }
})

test('wizard dropdown supports arrows, Home/End, Escape, outside focus, and cleanup', t => {
  const f = setup(t)
  assert.equal(f.menu.hidden, true)
  emit(f.toggle, 'keydown', { key: 'ArrowUp' })
  assert.equal(f.menu.hidden, false)
  assert.equal(f.doc.activeElement, f.items[2])
  emit(f.items[2], 'keydown', { key: 'ArrowDown' })
  assert.equal(f.doc.activeElement, f.items[0])
  emit(f.items[0], 'keydown', { key: 'End' })
  assert.equal(f.doc.activeElement, f.items[2])
  emit(f.items[2], 'keydown', { key: 'Home' })
  assert.equal(f.doc.activeElement, f.items[0])
  emit(f.doc, 'keydown', { key: 'Escape' })
  assert.equal(f.menu.hidden, true)
  assert.equal(f.doc.activeElement, f.toggle)
  assert.equal(f.toggle.attributes['aria-expanded'], 'false')
  for (const [target, type] of [[f.doc, 'pointerdown'], [f.doc, 'focusin'], [f.window, 'resize'], [f.toolbar, 'scroll']]) {
    emit(f.toggle, 'click'); emit(target, type)
    assert.equal(f.menu.hidden, true, type)
  }
  f.ui.dispose(); emit(f.toggle, 'click')
  assert.equal(f.menu.hidden, true)
})

test('choosing a wizard dismisses the menu before its contents take focus', t => {
  const f = setup(t), input = f.doc.createElement('input')
  f.items[1].addEventListener('click', () => input.focus())
  emit(f.toggle, 'click'); emit(f.items[1], 'click')
  assert.equal(f.menu.hidden, true)
  assert.equal(f.doc.activeElement, input)
  assert.equal(wizardAnchor(f.items[1]), f.toggle)
})

test('opening Wizards and construction menus closes the other menu', t => {
  const f = setup(t)
  // The toolbar owns the menu instance in the application.
  f.ui.dispose()
  const toolbar = createToolbar(f.toolbar, () => {})
  t.after(() => toolbar.dispose())
  emit(f.toggles[1], 'click')
  assert.equal(f.menus[1].hidden, false)
  emit(f.toggle, 'click')
  assert.equal(f.menus[1].hidden, true)
  assert.equal(f.menu.hidden, false)
  emit(f.toggles[1], 'click')
  assert.equal(f.menu.hidden, true)
  assert.equal(f.menus[1].hidden, false)
  emit(f.doc, 'focusin')
  assert.equal(f.menus[1].hidden, true)
})
