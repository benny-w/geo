/* Font-relative spacing is shared by canvas labels, the export preview, and source. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { labelLayouts, hitTestLabels, drawLabels } = await import(moduleUrl('src/canvas/rendering/labels.ts'))
const { asymptoteObjects } = await import(moduleUrl('src/canvas/asymptote/source.ts'))
const { defaultAttributes } = await import(moduleUrl('src/presentation/attributes.ts'))
const { exportLabelOptions } = await import(moduleUrl('src/presentation/asymptote.ts'))
const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
const context = () => ({ save() {}, restore() {}, measureText(text) { return { width: text.length * parseFloat(this.font) / 2 } } })
const point = { row: 1, name: 'A', equation: { kind: 'point', point: { x: 0, y: 0 } } }
const offset = layout => ({ x: layout.origin.x - layout.anchor.x, y: layout.origin.y - layout.anchor.y })
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`)

test('point and measurement label spacing follows font size while large point markers stay clear', () => {
  for (const size of [7, 14, 28, 42]) {
    const [label, measurement] = labelLayouts(context(), view, [{ ...point, attributes: { ...defaultAttributes, size: 0 } }],
      [{ text: '2', anchor: { x: 500, y: 300 }, centered: true, offset: 8 }], { fontSize: size })
    near(offset(label).x, 4 * size / 14)
    near(offset(label).y, -4 * size / 14)
    near(offset(measurement).y, -8 * size / 14)
    assert.equal(hitTestLabels([label], { x: (label.bounds.left + label.bounds.right) / 2, y: (label.bounds.top + label.bounds.bottom) / 2 }), label)
    const [largePoint] = labelLayouts(context(), view, [{ ...point, attributes: { ...defaultAttributes, size: 40 } }], [], { fontSize: size })
    assert.ok(offset(largePoint).x >= 20 && offset(largePoint).y <= -20)
  }
})

test('saved offsets follow each label font without mutating placement and remain bounded through zoom', () => {
  const objects = [{ ...point, attributes: { ...defaultAttributes, labelPlacements: { '': { offset: { x: -30, y: 20 } } } } }]
  const original = structuredClone(objects)
  for (const scale of [30, 60, 120]) for (const size of [7, 14, 28]) {
    const [layout] = labelLayouts(context(), { ...view, scale }, objects, [], { fontSize: size })
    near(offset(layout).x, -30 * size / 14)
    near(offset(layout).y, 20 * size / 14)
  }
  const [bounded] = labelLayouts(context(), view, objects, [], { fontSize: 140 })
  near(Math.hypot(...Object.values(offset(bounded))), 120)
  assert.deepEqual(objects, original)
})

test('export preview uses individual fonts for spacing and retains printed gaps when unitsize changes', () => {
  const settings = { unitSizeCm: 1.5875, fontSizePt: 21, labelSizes: { '1:': 10.5 }, automatic: false }
  const objects = [point, { ...point, row: 2, name: 'B' }]
  for (const unitSizeCm of [0.8, 1.5875, 3]) {
    const options = exportLabelOptions({ ...settings, unitSizeCm }, view.scale)
    const [a, b] = labelLayouts(context(), view, asymptoteObjects(objects, { ...settings, unitSizeCm }, view.scale), [], options)
    near(offset(b).x, 2 * offset(a).x)
    const pixelsToPoints = unitSizeCm * 72 / 2.54 / view.scale
    near(offset(a).x * pixelsToPoints, 3)
    near(offset(b).x * pixelsToPoints, 6)
  }
})

test('angle caption clearance grows with its font while the marker size stays fixed', () => {
  const angle = { row: 1, equation: { kind: 'angle', vertex: { x: 0, y: 0 }, start: -Math.PI / 4, sweep: Math.PI / 2 } }
  const [small] = labelLayouts(context(), view, [angle], [], { fontSize: 14 })
  const [large] = labelLayouts(context(), view, [angle], [], { fontSize: 28 })
  near(large.bounds.left - small.bounds.left, 2)
})

test('export label outlines follow the printed font instead of growing with unitsize', () => {
  for (const unitSizeCm of [0.2, 0.8, 3, 10, 20]) for (const fontSizePt of [1, 8, 21]) {
    const settings = { unitSizeCm, fontSizePt, labelSizes: { '2:': fontSizePt / 2 }, automatic: false }
    const ctx = context(), strokes = []
    ctx.strokeText = text => strokes.push({ text, width: ctx.lineWidth })
    ctx.fillText = () => {}
    const options = exportLabelOptions(settings, view.scale)
    drawLabels(ctx, view, [point, { ...point, row: 2, name: 'B' }], [], options)
    assert.equal(strokes.length, 2)
    const pixelsToPoints = unitSizeCm * 72 / 2.54 / view.scale
    near(strokes[0].width * pixelsToPoints / fontSizePt, 3 / 14)
    near(strokes[1].width, strokes[0].width / 2)
  }
})
