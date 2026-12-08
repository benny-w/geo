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

test('export preset library edits copies, chooses session defaults, and keeps Canvas presets independent', async t => {
  const { editorFixture } = await import('./helpers/editor-fixture.mjs')
  const { emit } = await import('./helpers/app-fixture.mjs')
  const { createAsymptoteDefaultsUI } = await import(moduleUrl('src/ui/settings/asymptote.ts'))
  updateSettings(defaultSettings()); t.after(() => updateSettings(defaultSettings()))
  const doc = editorFixture().panel.ownerDocument
  const controls = Object.fromEntries(['point-scale', 'point-unit', 'stroke-scale', 'stroke-unit'].map(key => [`.asymptote-${key}`, doc.createElement('input')]))
  for (const key of ['preset', 'library', 'default', 'name', 'fields', 'create', 'clone']) controls[`.settings-asymptote-${key}`] = doc.createElement('input')
  const fields = ['sizing', 'sizeCm', 'style.fontSizePt'].map(key => {
    const input = doc.createElement('input'); input.dataset.asymptoteDefault = key
    input.type = key === 'sizing' ? 'select-one' : 'number'; return input
  })
  const events = new AbortController(), errors = []
  const ui = createAsymptoteDefaultsUI({ ownerDocument: doc, querySelector: selector => controls[selector], querySelectorAll: () => fields }, updateSettings, text => errors.push(text), events.signal)
  ui.render()
  const library = controls['.settings-asymptote-library'], fresh = controls['.settings-asymptote-default']
  assert.equal(controls['.settings-asymptote-fields'].disabled, true)
  assert.equal(library.children.length, 1, 'only Default ships with the app')
  emit(controls['.settings-asymptote-clone'], 'click')
  const id = library.value
  assert.ok(id.startsWith('custom:'))
  assert.equal(controls['.settings-asymptote-fields'].disabled, false)
  assert.equal(fresh.value, 'builtin:Default', 'cloning does not select a new default')
  fields[0].value = 'width'; ui.edit(fields[0], true)
  fields[1].value = '12.5'; ui.edit(fields[1], false)
  fields[2].value = '18'; ui.edit(fields[2], false)
  const dot = controls['.asymptote-point-scale'], unit = controls['.asymptote-point-unit']
  dot.value = '150'; emit(dot, 'input')
  unit.value = 'mm'; emit(unit, 'change')
  const appearance = controls['.settings-asymptote-preset']
  appearance.value = 'builtin:Olympiad'; emit(appearance, 'change')
  let preset = getSettings().customAsymptotePresets[0]
  assert.equal(preset.defaults.sizeCm, 12.5)
  assert.equal(preset.defaults.style.fontSizePt, 18)
  assert.ok(Math.abs(preset.defaults.style.pointSize.value - 2.38125) < 1e-12)
  assert.equal(preset.defaults.style.appearance.curveColor, '#00aeb3')
  assert.deepEqual(getSettings().asymptote, defaultSettings().asymptote)
  assert.deepEqual(getSettings().appearance, defaultSettings().appearance)
  fresh.value = id; emit(fresh, 'change')
  assert.equal(getSettings().defaultAsymptotePresetId, id)
  fields[2].value = '9'; ui.edit(fields[2], false)
  assert.equal(getSettings().asymptote.style.fontSizePt, 9)
  fields[1].value = '0'; ui.edit(fields[1], true)
  assert.equal(getSettings().asymptote.sizeCm, 12.5)
  library.value = 'builtin:Default'; emit(library, 'change')
  assert.equal(fields[2].value, '8')
  assert.equal(getSettings().asymptote.style.fontSizePt, 9, 'browsing presets leaves the default unchanged')
  events.abort(); dot.value = '40'; emit(dot, 'input')
  assert.equal(getSettings().asymptote.style.fontSizePt, 9)
})

test('named Asymptote presets validate and persist complete independent export appearances', t => {
  updateSettings(defaultSettings()); t.after(() => updateSettings(defaultSettings()))
  const next = defaultSettings(), defaults = structuredClone(next.asymptote)
  defaults.sizing = 'width'; defaults.sizeCm = 12
  defaults.style.fontSizePt = 7
  defaults.style.labelSizes = { '1:': 20 }
  defaults.style.clipBounds = { left: -1, right: 1, bottom: -1, top: 1 }
  next.customAsymptotePresets = [{ id: 'custom:print', name: 'Print', defaults }]
  next.defaultAsymptotePresetId = 'custom:print'; next.asymptote = defaults
  assert.ok(updateSettings(next))
  const map = new Map(), storage = { getItem: key => map.get(key), setItem: (key, value) => map.set(key, value) }
  assert.ok(saveSettings(storage)); updateSettings(defaultSettings()); loadSettings(storage)
  const preset = getSettings().customAsymptotePresets[0]
  assert.equal(getSettings().defaultAsymptotePresetId, preset.id)
  assert.equal(preset.defaults.style.fontSizePt, 7)
  assert.deepEqual(preset.defaults.style.labelSizes, {})
  assert.equal(preset.defaults.style.clipBounds, undefined)
  assert.equal(getSettings().appearance.labelSize, 13)
  for (const presets of [null, [{}], [next.customAsymptotePresets[0], next.customAsymptotePresets[0]],
    [{ ...next.customAsymptotePresets[0], name: 'Default' }],
    [{ ...next.customAsymptotePresets[0], defaults: { ...defaults, style: { ...defaults.style, appearance: undefined } } }]]) {
    assert.equal(validateSettings({ ...next, customAsymptotePresets: presets }), undefined)
  }
  const { customAsymptotePresets: _presets, defaultAsymptotePresetId: _id, ...legacy } = next
  const migrated = validateSettings(legacy)
  assert.deepEqual(migrated.customAsymptotePresets, [])
  assert.equal(migrated.asymptote.style.fontSizePt, 7)
})
