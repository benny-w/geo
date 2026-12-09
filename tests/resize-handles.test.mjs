/* Resize affordances keep visible handles, picking, and cursors in agreement. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { browserFixture, canvasFixture, emit } from './helpers/app-fixture.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'

const { createViewport } = await import(moduleUrl('src/canvas/viewport.ts'))
const { drawCropBox, cropSides } = await import(moduleUrl('src/canvas/asymptote/crop.ts'))
const { createImageRenderer, pickImage } = await import(moduleUrl('src/canvas/rendering/images.ts'))
const { toScreen } = await import(moduleUrl('src/canvas/view.ts'))

const image = { id: 'image-1', name: 'Image', source: 'data:image/png;base64,iVBORw0KGgo=', center: { x: 0, y: 0 }, width: 4, height: 2 }
const bounds = { left: -2, right: 2, top: 1, bottom: -1 }
const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }

function recordingContext() {
  const squares = [], frames = []
  const ctx = { save() {}, restore() {}, translate() {}, rotate() {}, setLineDash() {},
    fillRect(...rect) { if (rect[2] === rect[3]) squares.push({ rect, fill: this.fillStyle, stroke: this.strokeStyle, width: this.lineWidth }) },
    strokeRect(...rect) { frames.push(rect) },
  }
  return { ctx, squares, frames }
}

test('image and clipping handles share appearance and their full picking target', () => {
  const crop = recordingContext(), pasted = recordingContext()
  drawCropBox(crop.ctx, view, bounds)
  const renderer = createImageRenderer({ createElement: () => ({}) }, () => {})
  renderer.draw(pasted.ctx, view, [image], image.id)
  renderer.dispose()
  assert.equal(crop.squares.length, 8)
  assert.equal(pasted.squares.length, 1)
  assert.deepEqual(pasted.squares[0], crop.squares.at(-1), 'same corner has the same handle in both views')
  for (const { rect: [left, top, width, height] } of crop.squares) {
    assert.ok(cropSides(bounds, view, { x: left + width / 2, y: top + height / 2 }).length)
  }
  for (const delta of [0, 4, 9, 10]) {
    const pointer = { x: 520 + delta, y: 360 + delta }
    assert.equal(!!pickImage([image], view, pointer, image.id)?.corner, delta <= 9)
    assert.equal(cropSides(bounds, view, pointer).length > 0, delta <= 9)
  }
  assert.deepEqual(cropSides(bounds, view, { x: 400, y: 300 }), [])
})

test('rotated image handle picking follows the rotated square and its target', () => {
  const rotated = { ...view, rotation: Math.PI / 4 }
  for (const delta of [4, 9, 10]) {
    const pointer = toScreen({ x: 2 + delta / view.scale, y: -1 - delta / view.scale }, rotated)
    assert.equal(!!pickImage([image], rotated, pointer, image.id)?.corner, delta <= 9)
  }
})

test('image move and resize cursors follow rotation and clear on leave and disposal', t => {
  const browser = browserFixture(t), fixture = canvasFixture()
  fixture.canvas.ownerDocument = editorFixture().panel.ownerDocument
  const viewport = createViewport(fixture.canvas, () => [], undefined, undefined, undefined, undefined, undefined, undefined,
    { images: () => [image], selectedImage: () => image.id })
  const hover = (x, y) => { emit(fixture.canvas, 'pointermove', { clientX: x + 100, clientY: y + 20 }); browser.flush() }
  browser.flush()
  hover(400, 300)
  assert.equal(fixture.classes.has('move-handle'), true)
  hover(520, 360)
  assert.equal(fixture.classes.has('resize-nwse'), true)
  assert.equal(fixture.classes.has('move-handle'), false)
  viewport.rotate(Math.PI / 2)
  hover(460, 180)
  assert.equal(fixture.classes.has('resize-nesw'), true)
  assert.equal(fixture.classes.has('resize-nwse'), false)
  emit(fixture.canvas, 'pointerleave')
  assert.equal(fixture.classes.has('resize-nesw'), false)
  hover(460, 180)
  viewport.dispose()
  assert.equal(fixture.classes.has('resize-nesw'), false)
  assert.equal(browser.frames.size, 0)
  hover(400, 300)
  assert.equal(fixture.classes.has('move-handle'), false)
})

test('clipping handles use the shared resize cursor and clear it when preview ends', t => {
  const browser = browserFixture(t), fixture = canvasFixture()
  fixture.canvas.ownerDocument = editorFixture().panel.ownerDocument
  const doc = fixture.canvas.ownerDocument, create = doc.createElement
  doc.createElement = tag => {
    if (tag !== 'canvas') return create(tag)
    const preview = canvasFixture().canvas
    preview.ownerDocument = doc
    return preview
  }
  const viewport = createViewport(fixture.canvas, () => [])
  const clipping = viewport.beginAsymptote({ unitSizeCm: 1.5875, fontSizePt: 8, labelSizes: {}, automatic: false }).clipBounds
  browser.flush()
  const pointer = viewport.screenPoint({ x: clipping.right, y: (clipping.top + clipping.bottom) / 2 })
  emit(fixture.canvas, 'pointermove', { clientX: pointer.x, clientY: pointer.y })
  browser.flush()
  assert.equal(fixture.classes.has('resize-horizontal'), true)
  viewport.endAsymptote()
  assert.equal(fixture.classes.has('resize-horizontal'), false)
  viewport.dispose()
})
