/* Output dimensions, independent wizard controls, preset persistence, and the shared library UI. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'
import { browserFixture, canvasFixture, emit } from './helpers/app-fixture.mjs'
const { defaultSettings, validateSettings, updateSettings, saveSettings, loadSettings, getSettings } = await import(moduleUrl('src/settings/model.ts'))
const { applyDefaultSizing, createAsymptoteSettings, imageSizeCm, validateAsymptoteDefaults } = await import(moduleUrl('src/settings/asymptote.ts'))
const { diagramBounds } = await import(moduleUrl('src/presentation/asymptote-layout.ts'))
const { appearanceAttributes } = await import(moduleUrl('src/settings/appearance.ts'))
const { validateAppearance, appearancePresets } = await import(moduleUrl('src/presentation/appearance-defaults.ts'))
const { createAsymptoteDefaultsUI } = await import(moduleUrl('src/ui/settings/asymptote.ts'))
const { createSettingsUI } = await import(moduleUrl('src/ui/settings/index.ts'))

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} ≠ ${expected}`)

test('preset width and height resize the frame independently without changing unitsize or either center', () => {
  for (const [unit, width, height] of [['cm', 10.16, 5.08], ['mm', 101.6, 50.8], ['in', 4, 2],
    ['px', 384, 192], ['pt', 289.08, 144.54], ['bp', 288, 144], ['pc', 24.09, 12.045]]) {
    const defaults = defaultSettings().asymptote
    defaults.width = { value: width, unit }; defaults.height = { value: height, unit }
    const settings = { ...createAsymptoteSettings(defaults), unitSizeCm: 1.5,
      layout: { frame: { left: -4, right: 8, bottom: -2, top: 4 }, center: { x: 10, y: -4 } } }
    applyDefaultSizing(settings, defaults)
    close(settings.layout.frame.right - settings.layout.frame.left, 10.16)
    close(settings.layout.frame.top - settings.layout.frame.bottom, 5.08)
    assert.equal(settings.unitSizeCm, 1.5)
    close((settings.layout.frame.left + settings.layout.frame.right) / 2, 2)
    close((settings.layout.frame.bottom + settings.layout.frame.top) / 2, 1)
    assert.deepEqual(settings.layout.center, { x: 10, y: -4 })
    assert.deepEqual(settings.clipBounds, diagramBounds(settings))
    const withoutLayout = { ...createAsymptoteSettings(defaults), unitSizeCm: 2,
      clipBounds: { left: 6, right: 14, bottom: -6, top: -2 } }
    applyDefaultSizing(withoutLayout, defaults)
    close((withoutLayout.clipBounds.right - withoutLayout.clipBounds.left) * 2, 10.16)
    close((withoutLayout.clipBounds.top - withoutLayout.clipBounds.bottom) * 2, 5.08)
    close((withoutLayout.clipBounds.left + withoutLayout.clipBounds.right) / 2, 10)
    assert.equal(withoutLayout.unitSizeCm, 2)
  }
})

test('presets persist dimensions and typography while excluding scale, Canvas appearance, and document state', t => {
  updateSettings(defaultSettings()); t.after(() => updateSettings(defaultSettings()))
  const next = defaultSettings()
  next.asymptote.width = { value: 6, unit: 'in' }; next.asymptote.height = { value: 80, unit: 'mm' }
  Object.assign(next.asymptote.style, { fontSizePt: 17, unitSizeCm: 3, appearance: appearancePresets.Sketch,
    presetId: 'builtin:Sketch', labelSizes: { '1:': 22 }, clipBounds: { left: -1, right: 1, bottom: -1, top: 1 } })
  assert.ok(updateSettings(next))
  const map = new Map(), storage = { getItem: key => map.get(key), setItem: (key, value) => map.set(key, value) }
  assert.ok(saveSettings(storage)); updateSettings(defaultSettings()); loadSettings(storage)
  const defaults = getSettings().asymptote
  assert.deepEqual(defaults.width, { value: 6, unit: 'in' })
  assert.deepEqual(defaults.height, { value: 80, unit: 'mm' })
  assert.equal(defaults.style.fontSizePt, 17)
  for (const key of ['unitSizeCm', 'presetId', 'appearance', 'labelSizes', 'clipBounds', 'layout', 'stylePresetId']) assert.equal(key in defaults.style, false, key)
  for (const width of [{ value: 0, unit: 'cm' }, { value: Infinity, unit: 'cm' }, { value: 1, unit: '%' },
    { value: 1, unit: 'coordinate' }, { value: 1, unit: 'invalid' }, { value: 1e6, unit: 'in' }]) {
    assert.equal(validateAsymptoteDefaults({ ...defaults, width }), undefined)
    assert.equal(validateAsymptoteDefaults({ ...defaults, height: width }), undefined)
  }
})

test('legacy presets migrate independent sizing modes and discard former Canvas and unitsize bindings', () => {
  for (const [sizing, width, height] of [['fit', 14, 10], ['unit', 14, 10], ['width', 12, 12 / 1.4], ['height', 16.8, 12]]) {
    const defaults = validateAsymptoteDefaults({ sizing, sizeCm: 12, style: {
      ...createAsymptoteSettings(defaultSettings().asymptote), fontSizePt: 7, appearance: appearancePresets.Classic, presetId: 'builtin:Classic' } })
    close(imageSizeCm(defaults.width), width); close(imageSizeCm(defaults.height), height)
    assert.equal(defaults.style.fontSizePt, 7)
    assert.equal(defaults.style.unitSizeCm, undefined); assert.equal(defaults.style.appearance, undefined)
  }
  const { asymptote: _defaults, customAsymptotePresets: _presets, defaultAsymptotePresetId: _id, ...old } = defaultSettings()
  assert.deepEqual(validateSettings(old).asymptote, defaultSettings().asymptote)
})

test('outermost defaults apply to lines while legacy appearances retain screen extension', () => {
  const appearance = { ...defaultSettings().appearance, lineExtent: 'outermost' }
  assert.deepEqual(appearanceAttributes(appearance, { row: 1, kind: 'curve', line: true }).lineExtent, { mode: 'outermost' })
  const { lineExtent: _extent, ...old } = appearance
  assert.equal(validateAppearance(old).lineExtent, 'screen')
})

test('export library edits and previews copied presets, preserves sizes on unit switches, and disposes cleanly', t => {
  const browser = browserFixture(t)
  updateSettings(defaultSettings()); t.after(() => updateSettings(defaultSettings()))
  const doc = editorFixture().panel.ownerDocument, { canvas, calls } = canvasFixture(); canvas.ownerDocument = doc
  const controls = Object.fromEntries(['point-scale', 'point-unit', 'stroke-scale', 'stroke-unit'].map(key => [`.asymptote-${key}`, doc.createElement('input')]))
  for (const key of ['library', 'name', 'fields', 'create', 'clone', 'delete', 'width', 'height', 'width-unit', 'height-unit']) controls[`.settings-asymptote-${key}`] = doc.createElement('input')
  controls['.settings-style-preview canvas'] = canvas
  const field = doc.createElement('input'); field.type = 'number'; field.dataset.asymptoteDefault = 'style.fontSizePt'
  const sizes = ['arrowSizePercent', 'angleSizePercent', 'markerSizePercent'].map(key => {
    const input = doc.createElement('input')
    input.type = 'number'; input.min = '1'; input.max = '1000'; input.dataset.asymptoteDefault = `style.${key}`
    return [key, input]
  })
  const events = new AbortController(), errors = []
  const ui = createAsymptoteDefaultsUI({ ownerDocument: doc, querySelector: selector => controls[selector], querySelectorAll: () => [field, ...sizes.map(([, input]) => input)] }, updateSettings, text => errors.push(text), events.signal)
  ui.render()
  assert.deepEqual(sizes.map(([, input]) => input.value), ['100', '100', '100'])
  const library = controls['.settings-asymptote-library'], width = controls['.settings-asymptote-width']
  assert.equal(controls['.settings-asymptote-fields'].disabled, true)
  assert.equal(library.children.length, 1)
  assert.equal(controls['.settings-asymptote-delete'].disabled, true)
  assert.ok(calls.some(call => call[0] === 'strokeRect'), 'the export preview includes the output frame')
  emit(controls['.settings-asymptote-clone'], 'click')
  const id = library.value
  assert.ok(id.startsWith('custom:'))
  assert.equal(controls['.settings-asymptote-fields'].disabled, false)
  for (const [key, input] of sizes) {
    input.value = '150'; ui.edit(input, false)
    assert.equal(getSettings().customAsymptotePresets[0].defaults.style[key], 150)
  }
  width.value = '12.5'; emit(width, 'input')
  const height = controls['.settings-asymptote-height']; height.value = '8'; emit(height, 'input')
  field.value = '18'; ui.edit(field, false)
  const unit = controls['.settings-asymptote-width-unit']; unit.value = 'in'; emit(unit, 'change')
  close(imageSizeCm(getSettings().customAsymptotePresets[0].defaults.width), 12.5)
  assert.equal(getSettings().customAsymptotePresets[0].defaults.height.value, 8)
  field.value = '19'; ui.edit(field, false)
  assert.equal(getSettings().customAsymptotePresets[0].defaults.style.fontSizePt, 19)
  assert.ok(calls.some(call => call[0] === 'clip'), 'preview rendering respects the frame')
  const dot = controls['.asymptote-point-scale']; dot.value = '150'; emit(dot, 'input')
  assert.deepEqual(getSettings().customAsymptotePresets[0].defaults.style.pointSize, { value: 150, unit: '%' })
  assert.deepEqual(getSettings().asymptote, defaultSettings().asymptote)
  assert.deepEqual(getSettings().appearance, defaultSettings().appearance)
  field.value = '9'; ui.edit(field, false)
  assert.equal(getSettings().customAsymptotePresets[0].defaults.style.fontSizePt, 9)
  width.value = '0'; emit(width, 'input')
  close(imageSizeCm(getSettings().customAsymptotePresets[0].defaults.width), 12.5)
  assert.equal(width.getAttribute('aria-invalid'), 'true')
  emit(width, 'change'); assert.equal(width.getAttribute('aria-invalid'), 'false')
  library.value = 'builtin:Default'; emit(library, 'change')
  assert.equal(field.value, '8')
  assert.deepEqual(getSettings().asymptote, defaultSettings().asymptote)
  library.value = id; emit(library, 'change')
  assert.equal(controls['.settings-asymptote-delete'].disabled, false)
  emit(controls['.settings-asymptote-delete'], 'click')
  assert.deepEqual(getSettings().customAsymptotePresets, [])
  assert.equal(getSettings().defaultAsymptotePresetId, 'builtin:Default')
  assert.deepEqual(getSettings().asymptote, defaultSettings().asymptote)
  events.abort(); const count = calls.length
  dot.value = '40'; emit(dot, 'input'); browser.observers[0].callback()
  assert.equal(calls.length, count)
  assert.equal(browser.observers[0].disconnected, true)
})

test('the Asymptote settings preview follows the new-project Canvas default across project and default changes', t => {
  browserFixture(t)
  updateSettings(defaultSettings()); t.after(() => updateSettings(defaultSettings()))
  const doc = editorFixture().panel.ownerDocument
  function node() {
    const element = doc.createElement('div'), children = new Map(); element.value = ''
    element.querySelector = selector => {
      if (!children.has(selector)) {
        const child = selector === '.settings-style-preview canvas' ? canvasFixture().canvas : node()
        child.ownerDocument = doc; children.set(selector, child)
      }
      return children.get(selector)
    }
    element.querySelectorAll = () => []
    element.showModal = () => { element.open = true }
    element.close = () => { element.open = false }
    return element
  }
  const root = node(), dialog = root.querySelector('#settings-dialog')
  let project = { name: 'Sketch project', appearance: { ...appearancePresets.Sketch } }
  const ui = createSettingsUI(root, { current: () => project, apply: () => false, colorToolkit: () => undefined })
  t.after(() => ui.dispose())
  const canvas = dialog.querySelector('[data-settings-section="asymptote"]').querySelector('.settings-style-preview canvas')
  const context = canvas.getContext('2d'), colors = []
  context.stroke = () => colors.push(context.strokeStyle)
  function preview() {
    colors.length = 0
    emit(root.querySelector('.settings-open'), 'click')
    assert.ok(colors.includes(getSettings().appearance.curveColor))
    assert.ok(!colors.includes(appearancePresets.Sketch.curveColor))
  }
  const next = defaultSettings()
  next.appearance = { ...appearancePresets.Classic }
  next.defaultPresetId = 'builtin:Classic'
  assert.ok(updateSettings(next)); preview()
  const custom = { ...next, appearance: { ...appearancePresets.Color, curveColor: '#123456' }, defaultPresetId: 'custom:canvas' }
  custom.customPresets = [{ id: 'custom:canvas', name: 'Custom canvas', appearance: { ...custom.appearance } }]
  assert.ok(updateSettings(custom)); preview()
  project = { name: 'Other project', appearance: { ...appearancePresets.Olympiad } }; preview()
  project = undefined; preview()
})

test('custom export dimensions and styles survive settings persistence without requiring Canvas appearance', t => {
  updateSettings(defaultSettings()); t.after(() => updateSettings(defaultSettings()))
  const next = defaultSettings(), defaults = structuredClone(next.asymptote)
  defaults.width = { value: 400, unit: 'px' }; defaults.height = { value: 3, unit: 'in' }; defaults.style.fontSizePt = 7
  next.customAsymptotePresets = [{ id: 'custom:print', name: 'Print', defaults }]
  next.defaultAsymptotePresetId = 'custom:print'; next.asymptote = defaults
  assert.ok(updateSettings(next))
  const map = new Map(), storage = { getItem: key => map.get(key), setItem: (key, value) => map.set(key, value) }
  assert.ok(saveSettings(storage)); updateSettings(defaultSettings()); loadSettings(storage)
  const preset = getSettings().customAsymptotePresets[0]
  assert.equal(getSettings().defaultAsymptotePresetId, preset.id)
  assert.deepEqual(preset.defaults, defaults)
  for (const presets of [null, [{}], [next.customAsymptotePresets[0], next.customAsymptotePresets[0]],
    [{ ...next.customAsymptotePresets[0], name: 'Default' }]]) {
    assert.equal(validateSettings({ ...next, customAsymptotePresets: presets }), undefined)
  }
})

test('Asymptote settings use the Canvas library layout without a wizard default, unitsize, or Canvas selector', () => {
  const html = readFileSync('index.html', 'utf8').split('data-settings-section="asymptote"')[1].split('</section>')[0]
  for (const name of ['settings-style-workspace', 'settings-style-library', 'settings-style-list', 'settings-style-editor', 'settings-style-preview', 'settings-style-fields']) assert.ok(html.includes(name), name)
  assert.match(html, /settings-asymptote-library" size="6"/)
  assert.doesNotMatch(html, /settings-asymptote-default|Default for new wizard sessions|settings-asymptote-preset|unitsize|sizeCm|data-asymptote-default="sizing"/i)
})
