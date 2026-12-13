/* Measurement caption precision changes presentation, with history and persistence. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { attributeApp, emit, enableMeasurementLabels } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'

const { formatDistance } = await import(moduleUrl('src/utils/format-value.ts'))
const { emptyWorkspace } = await import(moduleUrl('src/project-storage.ts'))
const { encodeWorkspace, decodeWorkspace } = await import(moduleUrl('src/workspace-storage.ts'))

function captions(app) {
  app.calls.length = 0
  app.browser.flush()
  return app.calls.filter(([name]) => name === 'fillText').map(([, text]) => text)
}

test('decimal places round measurements and preserve trailing zeros', () => {
  for (const [value, digits, expected] of [[4, 2, '4.00'], [0, 3, '0.000'], [26.565, 0, '27'],
    [Math.sqrt(2), 4, '1.4142'], [0.01234, 2, '0.01'], [0.000001234, 3, '0.000'],
    [12345678, 3, '12345678.000'], [9.999, 2, '10.00']]) {
    assert.equal(formatDistance(value, digits), expected)
  }
})

test('angle and distance precision previews, validates, resets, and survives undo and refresh', t => {
  enableMeasurementLabels(t)
  let saved
  const storage = { getItem: () => saved ?? null, setItem: (_key, value) => { saved = value } }
  const source = 'a=Angle((1,0),(0,0),(2,1))\nd=Distance((0,0),(1,1))\nn=a+d'
  const app = attributeApp(t, source, storage)
  const annotation = app.elements['.editor-result-lines'].children.map(row => row.textContent)
  assert.deepEqual(captions(app), ['27°', '1.41'])
  app.open(1)
  assert.equal(app.field('precision-row').hidden, false)
  assert.equal(app.field('precision').value, '')
  app.set('precision', '2', 'input')
  assert.equal(app.field('precision').value, '2')
  assert.deepEqual(captions(app), ['26.57°', '1.41'])
  app.set('precision', '2')
  app.undo()
  assert.deepEqual(captions(app), ['27°', '1.41'], 'committing a live preview adds no duplicate undo step')
  app.undo(true)
  app.open(2)
  app.set('precision', '5')
  assert.deepEqual(captions(app), ['26.57°', '1.41421'])
  for (const invalid of ['-1', '16', '2.5', 'invalid']) {
    app.set('precision', invalid)
    assert.equal(app.field('precision').value, '5')
  }
  app.set('precision', '')
  assert.deepEqual(captions(app), ['26.57°', '1.41'])
  app.undo()
  assert.deepEqual(captions(app), ['26.57°', '1.41421'])
  assert.deepEqual(app.elements['.editor-result-lines'].children.map(row => row.textContent), annotation)
  assertEditorSource(app.input, source)
  emit(app.browser.window, 'pagehide')
  app.dispose()
  const restored = attributeApp(t, '', storage)
  assert.deepEqual(captions(restored), ['26.57°', '1.41421'])
  restored.open(1)
  assert.equal(restored.field('precision').value, '2')
  restored.open(2)
  assert.equal(restored.field('precision').value, '5')
  restored.dispose()
})

test('mixed angle and distance selections share precision and isolate other object types', t => {
  enableMeasurementLabels(t)
  const app = attributeApp(t, 'a=Angle((1,0),(0,0),(2,1))\nd=Distance((0,0),(1,1))\nP=(0,0)')
  emit(app.elements['.editor-line-numbers'].children[0], 'click')
  emit(app.elements['.editor-line-numbers'].children[1], 'click', { shiftKey: true })
  app.open(1)
  assert.equal(app.field('precision-row').hidden, false)
  app.set('precision', '3')
  const shared = captions(app)
  assert.ok(shared.includes('26.565°'))
  assert.ok(shared.includes('1.414'))
  app.undo()
  assert.ok(captions(app).includes('27°'))
  emit(app.elements['.editor-line-numbers'].children[0], 'click')
  emit(app.elements['.editor-line-numbers'].children[2], 'click', { shiftKey: true })
  app.open(3)
  assert.equal(app.field('precision-row').hidden, true)
  assert.equal(app.field('precision-row', 'Angle').hidden, false)
  assert.equal(app.field('precision-row', 'Distance').hidden, false)
  app.set('precision', '5', 'change', 'Distance')
  const isolated = captions(app)
  assert.ok(isolated.includes('1.41421'))
  assert.ok(isolated.includes('27°'))
})

test('saved precision accepts supported integers and rejects malformed values', () => {
  for (const decimalPlaces of [undefined, 0, 1, 15, -1, 16, 2.5, '3', null]) {
    const state = emptyWorkspace()
    state.attributes.byLine = new Map([[1, { hidden: false, color: '#333333', decimalPlaces }]])
    if (decimalPlaces === undefined || decimalPlaces === 0 || decimalPlaces === 1 || decimalPlaces === 15) {
      assert.equal(decodeWorkspace(encodeWorkspace(state)).attributes.byLine.get(1).decimalPlaces, decimalPlaces)
    } else assert.throws(() => decodeWorkspace(encodeWorkspace(state)))
  }
})

test('zero decimal places are selectable and explicit decimal places pad whole distances', t => {
  enableMeasurementLabels(t)
  const app = attributeApp(t, 'a=Angle((1,0),(0,0),(2,1))\nd=Distance((0,0),(4,0))')
  app.open(1)
  app.set('precision', '0')
  assert.equal(app.field('precision').value, '0')
  app.open(2)
  app.set('precision', '0')
  assert.deepEqual(captions(app), ['27°', '4'])
  app.set('precision', '2')
  assert.deepEqual(captions(app), ['27°', '4.00'])
})

test('earlier significant-figure settings migrate to decimal places with their saved history', () => {
  const state = emptyWorkspace()
  const saved = { hidden: false, color: '#333333', significantFigures: 3, overrides: ['significantFigures'] }
  state.attributes.named = new Map([['a', saved]])
  state.attributes.byLine = new Map([[1, saved]])
  state.history = { entries: [emptyWorkspace(), { ...state }], index: 1 }
  const restored = decodeWorkspace(encodeWorkspace(state))
  assert.equal(restored.attributes.named.get('a').decimalPlaces, 3)
  assert.deepEqual(restored.attributes.byLine.get(1).overrides, ['decimalPlaces'])
  assert.equal(restored.history.entries[1].attributes.byLine.get(1).decimalPlaces, 3)
  assert.equal(restored.history.index, 1)
  assert.ok(!encodeWorkspace(restored).includes('significantFigures'))
})
