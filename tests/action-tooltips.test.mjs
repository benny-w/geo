/* GUI action tips track user bindings, platform modifiers, and component cleanup. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'
const { bindActionTooltips } = await import(moduleUrl('src/ui/action-tooltips.ts'))
const { defaultSettings, getSettings, updateSettings } = await import(moduleUrl('src/settings/model.ts'))

function fixture(t, platform) {
 const previous = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
 Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { platform } })
 updateSettings(defaultSettings())
 t.after(() => { updateSettings(defaultSettings()); if (previous) Object.defineProperty(globalThis, 'navigator', previous); else delete globalThis.navigator })
 const doc = editorFixture().panel.ownerDocument, root = doc.createElement('div'), buttons = []
 root.querySelectorAll = () => buttons
 function button(label, action, keys) {
  const node = doc.createElement('button'); node.setAttribute('aria-label', label); node.title = label
  if (action) node.dataset.shortcutAction = action
  if (keys) node.dataset.shortcutKeys = keys
  node.closest = () => node
  root.append(node); buttons.push(node); return node
 }
 const projects = button('Projects', 'action:projects'), wizard = button('Asymptote wizard', 'action:asymptote')
 const paste = button('Paste', undefined, 'Mod+v')
 const ui = bindActionTooltips(root); t.after(() => ui.dispose())
 return { root, button, projects, wizard, paste, ui }
}

for (const [platform, alt, mod, aria] of [['MacIntel','Option','⌘','Meta'], ['Win32','Alt','Ctrl','Control']]) {
 test(`button tips display current shortcuts and accessible bindings on ${platform}`, t => {
  const f = fixture(t, platform)
  assert.equal(f.projects.dataset.tooltip, `Projects (${alt}+o)`)
  assert.equal(f.wizard.dataset.tooltip, 'Asymptote wizard (Shift+e)')
  assert.equal(f.paste.dataset.tooltip, `Paste (${mod}+v)`)
  assert.equal(f.paste.getAttribute('aria-keyshortcuts'), `${aria}+v`)
  assert.equal(f.projects.title, '')
  const next = structuredClone(getSettings())
  next.shortcuts = next.shortcuts.filter(binding => binding.tool !== 'action:projects')
  next.shortcuts.push({ keys: 'Mod+Shift+o', tool: 'action:projects' }, { keys: 'j', tool: 'action:projects' })
  updateSettings(next)
  assert.equal(f.projects.dataset.tooltip, `Projects (${mod}+Shift+o, j)`)
  assert.equal(f.projects.getAttribute('aria-keyshortcuts'), `${aria}+Shift+o j`)
  next.shortcuts = next.shortcuts.filter(binding => binding.tool !== 'action:projects'); updateSettings(next)
  assert.equal(f.projects.dataset.tooltip, 'Projects')
  assert.equal(f.projects.getAttribute('aria-keyshortcuts'), null)
  assert.equal(f.projects.getAttribute('aria-description'), 'Projects')
 })
}

test('new and relabeled controls receive tips on hover and focus, and disposal releases listeners', t => {
 const f = fixture(t, 'MacIntel')
 const button = f.button('More attributes', 'action:attributes')
 function visit(type) {
  const event = new Event(type); Object.defineProperty(event, 'target', { value: button }); f.root.dispatchEvent(event)
 }
 visit('pointerover'); assert.equal(button.dataset.tooltip, 'More attributes (Shift+p)')
 button.setAttribute('aria-label', 'Object attributes'); button.title = 'Old native tooltip'
 visit('focusin'); assert.equal(button.dataset.tooltip, 'Object attributes (Shift+p)'); assert.equal(button.title, '')
 f.ui.dispose()
 const next = structuredClone(getSettings()); next.shortcuts = []; updateSettings(next)
 button.setAttribute('aria-label', 'Changed'); visit('pointerover')
 assert.equal(button.dataset.tooltip, 'Object attributes (Shift+p)')
 assert.equal(f.projects.dataset.tooltip, 'Projects (Option+o)')
})

test('workspace, wizards, insertion, view and object controls expose shortcut metadata in the GUI', () => {
 const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
 const controls = [...html.matchAll(/<(?:button|input|select)\b[^>]*>/g)].map(match => match[0])
 for (const name of ['projects','settings','configuration','inversion','moving-points','asymptote','note','image','fit','axes','rename','color','labels','visibility','lock','extent','attributes']) {
  assert.ok(controls.some(control => control.includes(`data-shortcut-action="action:${name}"`)), name)
 }
 for (const key of ['c','x','v']) assert.ok(controls.some(control => control.includes(`data-shortcut-keys="Mod+${key}"`)))
})
