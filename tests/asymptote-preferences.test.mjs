/* Physical export units, saved preferences, and optional-data recovery. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { sizeInPixels, convertSize } = await import(moduleUrl('src/presentation/asymptote-units.ts'))
const { defaultAsymptoteAxes } = await import(moduleUrl('src/presentation/asymptote.ts'))
const { validateAsymptoteSettings } = await import(moduleUrl('src/presentation/asymptote-validation.ts'))
const { encodeWorkspace, decodeWorkspace } = await import(moduleUrl('src/workspace-storage.ts'))
const { emptyWorkspace } = await import(moduleUrl('src/project-storage.ts'))
const { asymptoteObjects } = await import(moduleUrl('src/canvas/asymptote/source.ts'))
const { defaultAttributes } = await import(moduleUrl('src/presentation/attributes.ts'))

const preferences = () => ({ unitSizeCm: 1.25, fontSizePt: 10, labelSizes: { '1:': 12 }, automatic: true, symbolic: true, aopsCompatible: true,
  axes: { ...defaultAsymptoteAxes(), visible: true, scalePercent: 150 },
  pointSize: { value: 2, unit: 'mm' }, strokeWidth: { value: 0.7, unit: 'pt' }, presetId: 'builtin:Sketch',
  arrowSize: { value: 5, unit: 'bp' }, angleSize: { value: 4, unit: 'mm' }, markerSize: { value: 120, unit: '%' },
  layout: { frame: { left: -6, right: 6, bottom: -4, top: 4 }, center: { x: 2, y: -3 }, paperScale: 20, paperOffset: { x: 15, y: 25 } } })

test('TeX and physical size units agree on one inch and unit switches preserve dimensions', () => {
  for (const [unit, value] of [['in', 1], ['cm', 2.54], ['mm', 25.4], ['pt', 72.27], ['bp', 72], ['pc', 72.27 / 12], ['px', 96]]) {
    assert.ok(Math.abs(sizeInPixels({ value, unit }, 8) - 96) < 1e-10)
    const relative = convertSize({ value, unit }, '%', 8)
    assert.ok(Math.abs(relative.value - 1200) < 1e-10)
    assert.ok(Math.abs(convertSize(relative, unit, 8).value - value) < 1e-10)
  }
})

test('absolute sizes apply uniformly while percentages preserve individual object dimensions', () => {
  const objects = [8, 20].map(size => ({ equation: { kind: 'point', point: { x: 0, y: 0 } }, attributes: { ...defaultAttributes, size } }))
  const settings = preferences()
  assert.equal(asymptoteObjects(objects, settings)[0].attributes.size, asymptoteObjects(objects, settings)[1].attributes.size)
  const relative = asymptoteObjects(objects, { ...settings, pointSize: { value: 150, unit: '%' } })
  assert.deepEqual(relative.map(o => o.attributes.size), [12, 30])
  const zoomed = asymptoteObjects(objects, { ...settings, unitSizeCm: 3 })
  assert.equal(zoomed[0].attributes.size, asymptoteObjects(objects, settings)[0].attributes.size)
})

test('export preferences round trip outside undo history, including paper layout and label placements', () => {
  const state = emptyWorkspace()
  state.document.source = 'A=(0,0)'
  state.asymptote = { settings: preferences(), attributes: { named: new Map([['A', { ...defaultAttributes,
    labelPlacements: { '': { offset: { x: 20, y: -15 } } } }]]), byLine: new Map() } }
  const restored = decodeWorkspace(encodeWorkspace(state))
  assert.deepEqual(restored.asymptote, state.asymptote)
  assert.equal(restored.document.source, state.document.source)
})

test('damaged optional export preferences do not prevent restoring the document', () => {
  for (const patch of [{ unitSizeCm: 0 }, { pointSize: { value: 2, unit: 'unknown' } }, { axes: { ...defaultAsymptoteAxes(), scalePercent: -1 } },
    { layout: { ...preferences().layout, frame: { left: 1, right: -1, top: 2, bottom: -2 } } }, { appearance: { pointColor: 'invalid' } }, { symbolic: 'true' }, { aopsCompatible: 'true' }]) {
    const settings = { ...preferences(), ...patch }
    assert.equal(validateAsymptoteSettings(settings), undefined)
    const state = emptyWorkspace(); state.document.source = 'A=(0,0)'
    state.asymptote = { settings, attributes: { named: new Map(), byLine: new Map() } }
    const restored = decodeWorkspace(encodeWorkspace(state))
    assert.equal(restored.document.source, 'A=(0,0)')
    assert.equal(restored.asymptote, undefined)
  }
})

test('legacy decoration percentages migrate when a saved project is opened', () => {
  const { arrowSize, angleSize, markerSize, ...settings } = preferences()
  const state = emptyWorkspace()
  state.asymptote = { settings: { ...settings, arrowSizePercent: 140, angleSizePercent: 160, markerSizePercent: 80 },
    attributes: { named: new Map(), byLine: new Map() } }
  const restored = decodeWorkspace(encodeWorkspace(state)).asymptote.settings
  assert.deepEqual(restored, { ...settings, arrowSize: { value: 140, unit: '%' },
    angleSize: { value: 160, unit: '%' }, markerSize: { value: 80, unit: '%' } })
})
