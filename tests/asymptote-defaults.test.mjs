/* Browser defaults select one independent dimension and never inherit document positions. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { defaultSettings, validateSettings, updateSettings, saveSettings, loadSettings, getSettings } = await import(moduleUrl('src/settings/model.ts'))
const { applyDefaultSizing } = await import(moduleUrl('src/settings/asymptote.ts'))
const { diagramBounds } = await import(moduleUrl('src/presentation/asymptote-layout.ts'))
const { appearanceAttributes } = await import(moduleUrl('src/settings/appearance.ts'))
const { validateAppearance } = await import(moduleUrl('src/presentation/appearance-defaults.ts'))

test('each independent export sizing choice preserves coordinate bounds and derives the other dimensions', () => {
  for (const [sizing, sizeCm, expectedUnit] of [['unit', 2, 2], ['width', 12, 1.5], ['height', 12, 3]]) {
    const defaults = defaultSettings().asymptote
    Object.assign(defaults, { sizing, sizeCm })
    const clipBounds = { left: 6, right: 14, bottom: -6, top: -2 }
    const settings = { ...defaults.style, clipBounds, unitSizeCm: 1.5,
      layout: { frame: { left: -6, right: 6, bottom: -3, top: 3 }, center: { x: 10, y: -4 } } }
    applyDefaultSizing(settings, defaults)
    assert.equal(settings.unitSizeCm, expectedUnit)
    assert.deepEqual(diagramBounds(settings), clipBounds)
    assert.equal(settings.layout.frame.left + settings.layout.frame.right, 0)
    assert.equal(settings.layout.frame.bottom + settings.layout.frame.top, 0)
  }
})

test('wizard style defaults validate, migrate older settings, and persist without crop or per-label state', t => {
  t.after(() => updateSettings(defaultSettings()))
  const next = defaultSettings()
  next.asymptote.sizing = 'width'; next.asymptote.sizeCm = 15
  next.asymptote.style.fontSizePt = 17
  next.asymptote.style.labelSizes = { '1:': 22 }
  next.asymptote.style.clipBounds = { left: -1, right: 1, bottom: -1, top: 1 }
  assert.ok(updateSettings(next))
  const map = new Map(), storage = { getItem: key => map.get(key), setItem: (key, value) => map.set(key, value) }
  assert.ok(saveSettings(storage)); updateSettings(defaultSettings()); loadSettings(storage)
  assert.equal(getSettings().asymptote.sizing, 'width')
  assert.equal(getSettings().asymptote.sizeCm, 15)
  assert.equal(getSettings().asymptote.style.fontSizePt, 17)
  assert.equal(getSettings().asymptote.style.clipBounds, undefined)
  assert.deepEqual(getSettings().asymptote.style.labelSizes, {})
  for (const patch of [{ sizing: 'both' }, { sizeCm: 0 }, { sizeCm: Infinity }, { style: { ...next.asymptote.style, fontSizePt: -1 } }]) {
    assert.equal(validateSettings({ ...next, asymptote: { ...next.asymptote, ...patch } }), undefined)
  }
  const { asymptote: _defaults, ...old } = defaultSettings()
  assert.deepEqual(validateSettings(old).asymptote, defaultSettings().asymptote)
})

test('outermost defaults apply to lines while legacy appearances retain screen extension', () => {
  const appearance = { ...defaultSettings().appearance, lineExtent: 'outermost' }
  assert.deepEqual(appearanceAttributes(appearance, { row: 1, kind: 'curve', line: true }).lineExtent, { mode: 'outermost' })
  assert.equal(appearanceAttributes(appearance, { row: 1, kind: 'point' }).lineExtent, undefined)
  const { lineExtent: _extent, ...old } = appearance
  assert.equal(validateAppearance(old).lineExtent, 'screen')
  assert.equal(validateAppearance({ ...appearance, lineExtent: 'invalid' }), undefined)
})

test('default style controls edit sizing, physical ink dimensions, appearance, and reset independently', async t => {
  const { editorFixture } = await import('./helpers/editor-fixture.mjs')
  const { emit } = await import('./helpers/app-fixture.mjs')
  const { createAsymptoteDefaultsUI } = await import(moduleUrl('src/ui/settings/asymptote.ts'))
  updateSettings(defaultSettings()); t.after(() => updateSettings(defaultSettings()))
  const doc = editorFixture().panel.ownerDocument
  const controls = Object.fromEntries(['point-scale', 'point-unit', 'stroke-scale', 'stroke-unit'].map(key => [`.asymptote-${key}`, doc.createElement('input')]))
  const preset = controls['.settings-asymptote-preset'] = doc.createElement('select')
  const reset = controls['.settings-asymptote-reset'] = doc.createElement('button')
  const fields = ['sizing', 'sizeCm', 'style.fontSizePt'].map(key => {
    const input = doc.createElement('input'); input.dataset.asymptoteDefault = key
    input.type = key === 'sizing' ? 'select-one' : 'number'; return input
  })
  const events = new AbortController(), errors = []
  const ui = createAsymptoteDefaultsUI({ ownerDocument: doc, querySelector: selector => controls[selector], querySelectorAll: () => fields }, updateSettings, text => errors.push(text), events.signal)
  ui.render(); assert.equal(fields[1].disabled, true)
  fields[0].value = 'width'; ui.edit(fields[0], true)
  assert.equal(fields[1].disabled, false)
  fields[1].value = '12.5'; ui.edit(fields[1], false)
  assert.equal(getSettings().asymptote.sizeCm, 12.5)
  fields[2].value = '18'; ui.edit(fields[2], false)
  const dot = controls['.asymptote-point-scale'], unit = controls['.asymptote-point-unit']
  dot.value = '150'; emit(dot, 'input')
  assert.equal(getSettings().asymptote.style.fontSizePt, 18)
  assert.deepEqual(getSettings().asymptote.style.pointSize, { value: 150, unit: '%' })
  unit.value = 'mm'; emit(unit, 'change')
  assert.ok(Math.abs(getSettings().asymptote.style.pointSize.value - 2.38125) < 1e-12)
  preset.value = 'builtin:Olympiad'; emit(preset, 'change')
  assert.equal(getSettings().asymptote.style.appearance.curveColor, '#00aeb3')
  fields[1].value = '0'; ui.edit(fields[1], true)
  assert.equal(getSettings().asymptote.sizeCm, 12.5)
  emit(reset, 'click'); assert.deepEqual(getSettings().asymptote, defaultSettings().asymptote)
  events.abort(); dot.value = '40'; emit(dot, 'input')
  assert.deepEqual(getSettings().asymptote, defaultSettings().asymptote)
})
