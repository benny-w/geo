/* Project styles preview their colors without adding them to the toolkit. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { attributeApp, emit } from './helpers/app-fixture.mjs'
import { moduleUrl } from './helpers/load-source.mjs'
const { appearancePresets } = await import(moduleUrl('src/presentation/appearance-defaults.ts'))
const { emptyWorkspace } = await import(moduleUrl('src/project-storage.ts'))
const { encodeWorkspace, decodeWorkspace } = await import(moduleUrl('src/workspace-storage.ts'))

function storageFor(style, recentColors = []) {
  const state = emptyWorkspace(style)
  state.document.source = 'P=(0,0)\nc=Circle(P,2)'
  state.recentColors = recentColors
  const entries = new Map([['geometryapp.workspace', encodeWorkspace(state)]])
  return { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) }
}

for (const name of ['Olympiad', 'Sketch', 'Color']) test(`${name} colors preview without automatic toolkit additions`, t => {
  const style = appearancePresets[name]
  const app = attributeApp(t, '', storageFor(style))
  app.open(2)
  const roots = [app.field('color-controls'), app.field('fill-color-controls'),
    app.canvasMenu.querySelector('.attributes-color-controls')]
  for (const root of roots) {
    const picker = root.querySelector('.attributes-color-picker')
    assert.equal(picker.hidden, true)
    emit(root.querySelector('.attributes-color-picker-toggle'), 'click')
    assert.equal(picker.hidden, false)
    assert.equal(root.querySelector('.attributes-recent-colors').children.length, 0)
  }
  assert.equal(app.field('color-preview').style['--color'], style.conicColor)
  assert.equal(roots[1].querySelector('.attributes-color-preview').style['--color'], style.conicColor)
  emit(app.field('color-add'), 'click')
  for (const root of roots) {
    assert.deepEqual(root.querySelector('.attributes-recent-colors').children.map(button => button.dataset.color), [style.conicColor])
  }
  app.open(1)
  assert.equal(app.field('color-preview').style['--color'], style.pointColor)
  emit(app.field('recent-colors').children[0], 'click')
  assert.equal(app.button(1).style['--object-color'], style.conicColor)
  app.undo()
  assert.equal(app.button(1).style['--object-color'], style.pointColor)
})

test('opening and changing project styles preserves a full saved toolkit', t => {
  const recent = ['#ABCDEF', ...Array.from({ length: 11 }, (_, index) => `#${(index + 1).toString(16).padStart(6, '0')}`)]
  const storage = storageFor(appearancePresets.Sketch, recent)
  let app = attributeApp(t, '', storage)
  app.open(1)
  const used = () => app.field('recent-colors').children.map(button => button.dataset.color)
  assert.equal(used().length, 12)
  assert.equal(used()[0], '#abcdef')
  assert.deepEqual(used(), recent.map(color => color.toLowerCase()))
  app.setAppearance(appearancePresets.Color, 'builtin:Color')
  assert.deepEqual(used(), recent.map(color => color.toLowerCase()))
  app.dispose()
  const saved = decodeWorkspace(storage.getItem('geometryapp.workspace'))
  assert.equal(saved.recentColors.length, 12)
  app = attributeApp(t, '', storage)
  app.open(1)
  assert.deepEqual(used(), saved.recentColors)
  assert.equal(new Set(used()).size, 12)
  app.dispose()
})
