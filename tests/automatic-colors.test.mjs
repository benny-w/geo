/* Automatic colors follow evaluated types; explicit colors survive edits and saved history. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { attributeApp } from './helpers/app-fixture.mjs'

const { appearancePresets } = await import(moduleUrl('src/presentation/appearance-defaults.ts'))
const { emptyWorkspace } = await import(moduleUrl('src/project-storage.ts'))
const { encodeWorkspace, decodeWorkspace } = await import(moduleUrl('src/workspace-storage.ts'))

const base = 'A=(0,0)\nB=(2,0)\nC=(0,2)\nS=(1,1)\nL=(1,2)\n'
const row = 6
const color = app => app.button(row).style['--object-color']
function memory(source = base, appearance = appearancePresets.Sketch) {
  const state = emptyWorkspace(appearance)
  state.document.source = source
  const entries = new Map([['geometryapp.workspace', encodeWorkspace(state)]])
  return { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) }
}

for (const preset of ['Sketch', 'Olympiad', 'Color']) {
  test(`${preset} colors agree for typed and complete circle, segment, line, and shorthand expressions`, t => {
    const appearance = appearancePresets[preset]
    for (const expression of ['c=Circle(A,2)', 's=Segment(A,B)', 'g=Line(A,B)', 'g=Line(A,AB)']) {
      const app = attributeApp(t, '', memory(base, appearance))
      const expected = expression.includes('Circle') ? appearance.conicColor : appearance.curveColor
      for (let end = 1; end <= expression.length; end++) app.edit(base + expression.slice(0, end))
      assert.equal(color(app), expected, expression)
      // Rendering uses the same corrected color as the editor gutter.
      app.calls.length = 0
      app.browser.flush()
      assert.ok(app.calls.some(([name, color]) => name === 'stroke' && color === expected), expression)
      app.dispose()
      const complete = attributeApp(t, '', memory(base + expression, appearance))
      assert.equal(color(complete), expected, expression)
      complete.dispose()
    }
  })
}

test('unrelated styling leaves color automatic while deliberate colors survive type changes', t => {
  const app = attributeApp(t, '', memory(base + 'c=C'))
  app.open(row)
  app.set('size', '20')
  app.set('label', 'Custom', 'input')
  app.edit(base + 'c=Ci')
  app.edit(base + 'c=Circle(A,2)')
  assert.equal(color(app), '#999999')
  app.open(row)
  // Choosing the point default deliberately must survive a later point intermediate.
  app.set('custom-color', '#666666')
  app.edit(base + 'c=C')
  app.edit(base + 'c=Ci')
  app.edit(base + 'c=Circle(A,2)')
  assert.equal(color(app), '#666666')
  app.setAppearance(appearancePresets.Color, 'builtin:Color')
  assert.equal(color(app), '#666666')
})

test('automatic colors survive refresh at invalid text, undo/redo, and preset changes', t => {
  const storage = memory(base + 'c=C')
  let app = attributeApp(t, '', storage)
  app.edit(base + 'c=Ci')
  app.dispose()
  app = attributeApp(t, '', storage)
  app.edit(base + 'c=Circle(A,2)')
  assert.equal(color(app), '#999999')
  app.undo()
  app.undo(true)
  assert.equal(color(app), '#999999')
  app.setAppearance(appearancePresets.Olympiad, 'builtin:Olympiad')
  assert.equal(color(app), appearancePresets.Olympiad.conicColor)
  app.edit(base + 'c=C')
  assert.equal(color(app), appearancePresets.Olympiad.pointColor)
  app.dispose()
  app = attributeApp(t, '', storage)
  app.edit(base + 'c=Circle(A,2)')
  assert.equal(color(app), appearancePresets.Olympiad.conicColor)
})

test('legacy colors are preserved and applying the preset to all objects restores automatic colors', t => {
  const storage = memory(base + 'c=Circle(A,2)')
  const state = decodeWorkspace(storage.getItem('geometryapp.workspace'))
  const legacy = { hidden: false, color: '#666666' }
  state.attributes.named.set('c', legacy)
  state.attributes.byLine.set(row, legacy)
  storage.setItem('geometryapp.workspace', encodeWorkspace(state))
  const app = attributeApp(t, '', storage)
  assert.equal(color(app), '#666666')
  app.setAppearance(appearancePresets.Sketch, 'builtin:Sketch', true)
  assert.equal(color(app), '#999999')
  app.undo()
  assert.equal(color(app), '#666666')
  app.undo(true)
  app.edit(base + 'c=C')
  assert.equal(color(app), '#666666')
  app.edit(base + 'c=Circle(A,2)')
  assert.equal(color(app), '#999999')
})

test('workspace validation rejects malformed automatic-color provenance', () => {
  for (const automaticColor of [true, false, undefined, null, 'true', 1]) {
    const storage = memory(base + 'c=C')
    const state = decodeWorkspace(storage.getItem('geometryapp.workspace'))
    state.attributes.byLine.set(row, { hidden: false, color: '#666666', automaticColor })
    const encoded = encodeWorkspace(state)
    if (automaticColor === undefined || typeof automaticColor === 'boolean') assert.ok(decodeWorkspace(encoded))
    else assert.throws(() => decodeWorkspace(encoded))
  }
})


test('applying an explicit style color continues to respect the supplied color', async () => {
  const { createAttributeStore } = await import(moduleUrl('src/presentation/attribute-store.ts'))
  const { appearanceAttributes } = await import(moduleUrl('src/settings/appearance.ts'))
  const store = createAttributeStore(target => appearanceAttributes(appearancePresets.Sketch, target))
  store.resolve([{ row: 1, name: 'c', kind: 'curve', conic: true }])
  store.applyStyle(target => ({ ...appearanceAttributes(appearancePresets.Sketch, target), color: '#123456' }))
  store.resolve([{ row: 1, name: 'c', kind: 'point' }])
  assert.equal(store.rows.get(1).color, '#123456')
})
