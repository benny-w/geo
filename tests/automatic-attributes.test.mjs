/* Default appearance follows evaluated types and explicit choices retain their provenance. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { attributeApp } from './helpers/app-fixture.mjs'

const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { createAttributeStore } = await import(moduleUrl('src/presentation/attribute-store.ts'))
const { attributeTargets } = await import(moduleUrl('src/presentation/objects.ts'))
const { appearanceAttributes } = await import(moduleUrl('src/settings/appearance.ts'))
const { appearancePresets } = await import(moduleUrl('src/presentation/appearance-defaults.ts'))
const { defaultAttributes } = await import(moduleUrl('src/presentation/attributes.ts'))
const { emptyWorkspace } = await import(moduleUrl('src/project-storage.ts'))
const { encodeWorkspace, decodeWorkspace } = await import(moduleUrl('src/workspace-storage.ts'))
const base = 'A=(0,0)\nB=(2,0)\nC=(0,2)\n'
const row = 4

function memory(source = base + 'q=C', appearance = appearancePresets.Sketch) {
  const state = emptyWorkspace(appearance)
  state.document.source = source
  const entries = new Map([['geometryapp.workspace', encodeWorkspace(state)]])
  return { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) }
}

for (const preset of ['Sketch', 'Olympiad', 'Color']) {
  test(`${preset}: every untouched attribute agrees with entering the completed expression at once`, () => {
    const document = createDocument(base)
    const defaults = target => appearanceAttributes(appearancePresets[preset], target)
    const store = createAttributeStore(defaults)
    store.resolve(attributeTargets(document.result))
    for (const text of ['q=C', 'q=Ci', 'q=Circle(A,2)', 'q=Angle(A,B,C)', 'q=Circle(A,2)',
      'q=Slider(0,1)', 'q=Point()', 'q=Segment(A,B)', 'q=Angle(A,B,C)', 'q=C', 'q=Slider(0,1)']) {
      const source = base + text
      store.reconcile(document.source, source)
      document.updateSource(source)
      const targets = attributeTargets(document.result)
      store.resolve(targets)
      const fresh = createAttributeStore(defaults)
      fresh.resolve(targets)
      assert.deepEqual(store.rows.get(row), fresh.rows.get(row), text)
    }
  })
}

test('untouched attributes follow defaults while explicit choices equal to defaults remain overrides', () => {
  const choices = [
    ['hidden', false, true], ['color', '#333333', '#123456'], ['size', 6, 12],
    ['thickness', 1.25, 5], ['opacity', 0.2, 0.7], ['fillColor', 'none', '#654321'],
    ['fillStyle', 'solid', 'dotted'], ['pointStyle', 'ring', 'dot'], ['labelVisible', true, false],
    ['markerStyle', 'ticks', 'crosses'], ['markerCount', 1, 3], ['markerSize', 10, 18],
    ['lineStyle', 'solid', 'dashed'], ['label', 'first', 'second'],
    ['labelPlacements', { '': { offset: { x: 4, y: 2 } } }, { '': { offset: { x: 8, y: 6 } } }],
    ['labelPosition', 'automatic', 'fixed'], ['lineLabelPosition', 'screen', 'parameter'],
    ['lineExtent', { mode: 'screen' }, { mode: 'outermost' }],
    ['angleDisplay', 'smaller', 'directional'], ['inversionFullCircles', false, true],
  ]
  for (const [key, first, second] of choices) {
    let defaults = { ...defaultAttributes, [key]: first }
    const automatic = createAttributeStore(() => defaults)
    const explicit = createAttributeStore(() => defaults)
    const kind = key === 'pointStyle' || key === 'size' ? 'point' : key === 'angleDisplay' ? 'angle' : 'curve'
    const target = { row: 1, name: 'q', kind, segment: true, conic: true, line: true }
    automatic.resolve([target]); explicit.resolve([target])
    explicit.update(1, { ...explicit.rows.get(1) }, [key])
    defaults = { ...defaultAttributes, [key]: second }
    automatic.rebaseDefaults(); explicit.rebaseDefaults()
    assert.deepEqual(automatic.rows.get(1)[key], second, `automatic ${key}`)
    assert.deepEqual(explicit.rows.get(1)[key], first, `explicit ${key}`)
  }
})

test('UI choices equal to defaults stay explicit through presets, dormant types, undo, and reload', t => {
  const storage = memory()
  let app = attributeApp(t, '', storage)
  app.open(row)
  app.set('size', '6')
  app.set('point-style', 'ring')
  app.edit(base + 'q=Slider(0,1)')
  app.open(row)
  assert.equal(app.field('size').value, '6', 'the explicit point size carries into the slider')
  app.edit(base + 'q=Circle(A,2)')
  app.open(row)
  app.set('thickness', '1.25')
  app.set('label-visible', false)
  app.setAppearance(appearancePresets.Olympiad, 'builtin:Olympiad')
  app.open(row)
  assert.equal(app.field('thickness').value, '1.25')
  assert.equal(app.field('opacity').value, '8', 'untouched opacity follows the preset')
  app.undo()
  app.open(row)
  assert.equal(app.field('opacity').value, '20')
  app.undo(true)
  app.edit(base + 'q=Ci')
  app.dispose()
  app = attributeApp(t, '', storage)
  app.edit(base + 'q=C')
  app.open(row)
  assert.equal(app.field('size').value, '6')
  assert.equal(app.field('point-style').value, 'ring')
  assert.equal(app.field('label-visible').checked, false)
  app.edit(base + 'q=Circle(A,2)')
  app.open(row)
  assert.equal(app.field('thickness').value, '1.25')
  assert.equal(app.field('opacity').value, '8')
  app.setAppearance(appearancePresets.Olympiad, 'builtin:Olympiad', true)
  app.open(row)
  assert.equal(app.field('thickness').value, '1.7')
  app.edit(base + 'q=C')
  app.open(row)
  assert.equal(app.field('size').value, '7')
  assert.equal(app.field('point-style').value, 'dot')
  assert.equal(app.field('label-visible').checked, true)
  app.edit(base + 'q=Slider(0,1)')
  app.open(row)
  assert.equal(app.field('size').value, '14', 'applying a preset clears dormant size overrides too')
  app.dispose()
})

test('legacy styles and the earlier automatic-color flag migrate without losing choices', () => {
  const store = createAttributeStore(target => appearanceAttributes(appearancePresets.Color, target))
  const saved = { ...defaultAttributes, color: '#666666', automaticColor: true, size: 21,
    pointStyle: 'ring', fillColor: '#123456', opacity: 0.6, lineStyle: 'dashed', labelVisible: false }
  store.restore({ named: new Map([['q', saved]]), byLine: new Map([[row, saved]]) })
  const point = { row, name: 'q', kind: 'point' }, curve = { row, name: 'q', kind: 'curve', conic: true }
  store.resolve([point])
  assert.equal(store.rows.get(row).color, appearancePresets.Color.pointColor)
  assert.equal(store.rows.get(row).size, 21)
  store.resolve([curve])
  assert.equal(store.rows.get(row).fillColor, '#123456')
  assert.equal(store.rows.get(row).opacity, 0.6)
  assert.equal(store.rows.get(row).labelVisible, false)
  store.resolve([point])
  assert.equal(store.rows.get(row).pointStyle, 'ring')
  assert.equal(store.rows.get(row).size, 21)
})

test('workspace validation accepts explicit override names and rejects malformed provenance', () => {
  for (const overrides of [[], ['color', 'pointStyle'], null, {}, 'color', ['color', 'color'],
    ['automaticColor'], ['unknown'], [null], ['size'], ['thickness'], ['opacity'], ['labelVisible']]) {
    const state = emptyWorkspace()
    state.attributes.byLine.set(1, { hidden: false, color: '#333333', overrides })
    const encoded = encodeWorkspace(state)
    if (Array.isArray(overrides) && (overrides.length === 0 || overrides[1] === 'pointStyle')) {
      assert.deepEqual(decodeWorkspace(encoded).attributes.byLine.get(1).overrides, overrides)
    } else assert.throws(() => decodeWorkspace(encoded), JSON.stringify(overrides))
  }
})
