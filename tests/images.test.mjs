import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { pointApp, emit } from './helpers/app-fixture.mjs'
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { emptyWorkspace } = await import(moduleUrl('src/project-storage.ts'))
const { encodeWorkspace, decodeWorkspace } = await import(moduleUrl('src/workspace-storage.ts'))
const { imageRect, pickImage, createImageRenderer } = await import(moduleUrl('src/canvas/rendering/images.ts'))
const { bindImageImport } = await import(moduleUrl('src/ui/images/index.ts'))
const { createCanvasClipboard } = await import(moduleUrl('src/ui/canvas-clipboard.ts'))
const source = 'data:image/png;base64,iVBORw0KGgo='
const placement = { center: { x: 0, y: 0 }, width: 4, height: 2 }

function workspace() {
  const doc = createDocument()
  doc.insertImage(source, 'diagram.png', placement)
  return { ...emptyWorkspace(), document: doc.snapshot() }
}

test('embedded images persist independently of source and snapshots retain placements', () => {
  const state = workspace(), doc = createDocument()
  doc.restore(state.document)
  doc.placeImage('image-1', { ...placement, center: { x: 5, y: 6 } })
  assert.deepEqual(state.document.images[0].center, { x: 0, y: 0 })
  doc.updateSource('A=(1,2)')
  assert.equal(doc.images.length, 1)
  const restored = decodeWorkspace(encodeWorkspace({ ...state, document: doc.snapshot() }))
  assert.deepEqual(restored.document.images, doc.images)
  assert.equal(doc.placeImage('image-1', { ...placement, width: -1 }), false)
  assert.equal(doc.insertImage('https://example.com/image.png', 'bad', placement), undefined)
  for (const change of [{ width: 0 }, { center: { x: 'bad', y: 0 } }, { source: 'data:image/svg+xml;base64,abcd' }]) {
    const raw = JSON.parse(encodeWorkspace(state))
    Object.assign(raw.document.images[0], change)
    assert.throws(() => decodeWorkspace(JSON.stringify(raw)))
  }
  assert.equal(doc.deleteImage('image-1'), true)
  doc.restore(state.document)
  assert.equal(doc.images.length, 1)
})

test('image picking shares draw bounds and loaded images invalidate and dispose', () => {
  const image = workspace().document.images[0]
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600 }
  assert.deepEqual(imageRect(image, view), { left: 280, top: 240, width: 240, height: 120 })
  assert.equal(pickImage([image], view, { x: 525, y: 365 }, image.id).corner, true)
  assert.equal(pickImage([image], view, { x: 525, y: 365 }), undefined)
  let element, frames = 0
  const renderer = createImageRenderer({ createElement() { return element = {} } }, () => frames++)
  const draws = [], ctx = { save() {}, restore() {}, translate() {}, rotate() {}, drawImage: (...args) => draws.push(args) }
  renderer.draw(ctx, view, [image])
  Object.assign(element, { complete: true, naturalWidth: 100 })
  element.onload()
  renderer.draw(ctx, view, [image])
  assert.equal(frames, 1)
  assert.deepEqual(draws[0].slice(1), [280, 240, 240, 120])
  renderer.dispose()
  assert.equal(element.onload, null)
})

test('canvas image moves, resizes, cancels, deletes, and restores through undo', t => {
  let saved
  const app = pointApp(t, '', undefined, { initial: workspace(), save(state) { saved = state } })
  const current = () => { app.flush(); return saved.document.images?.[0] }
  app.drag(500, 560)
  assert.deepEqual(current().center, { x: 1, y: 0 })
  app.undo()
  assert.deepEqual(current().center, { x: 0, y: 0 })
  app.undo(true)
  app.drag(560, 620, 350, 'pointercancel')
  assert.deepEqual(current().center, { x: 1, y: 0 })
  app.pointer('pointerdown', 680, 380)
  app.pointer('pointermove', 740, 410)
  app.pointer('pointerup', 740, 410)
  assert.equal(current().width, 5)
  assert.equal(current().height, 2.5)
  emit(app.input.ownerDocument, 'keydown', { key: 'Delete' })
  assert.equal(current(), undefined)
  app.undo()
  assert.equal(current().width, 5)
})

test('image upload and paste validate files and dispose pending loads', t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'FileReader')
  const readers = []
  Object.defineProperty(globalThis, 'FileReader', { configurable: true, value: class {
    constructor() { readers.push(this) }
    readAsDataURL(file) { this.file = file }
    abort() { this.aborted = true }
  } })
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'FileReader', previous); else delete globalThis.FileReader })
  const button = new EventTarget(), input = new EventTarget(), status = {}, doc = new EventTarget()
  const elements = []
  doc.createElement = () => { const image = {}; elements.push(image); return image }
  const canvas = Object.assign(new EventTarget(), { ownerDocument: doc, focus() { doc.activeElement = canvas } })
  doc.activeElement = canvas
  const root = { querySelector: selector => ({ '.image-insert': button, '.image-file': input, '.image-status': status })[selector] }
  const inserted = [], ui = bindImageImport(root, canvas, (...args) => inserted.push(args), client => ({ x: client.x / 10, y: client.y / 10 }))
  const clipboard = createCanvasClipboard(canvas, { capture() {}, paste() { assert.fail('Image paste must not insert source text') },
    pasteImage: ui.importFile, error(message) { assert.fail(message) } })
  t.after(() => ui.dispose())
  t.after(() => clipboard.dispose())
  input.files = [{ type: 'text/plain', size: 20 }]
  emit(input, 'change')
  assert.match(status.textContent, /Choose/)
  assert.equal(readers.length, 0)
  input.files = [{ type: 'image/png', size: 20, name: 'test.png' }]
  emit(input, 'change')
  readers[0].result = source
  readers[0].onload()
  Object.assign(elements[0], { naturalWidth: 100, naturalHeight: 50 })
  elements[0].onload()
  assert.deepEqual(inserted, [[source, 'test.png', 100, 50, undefined]])
  emit(doc, 'paste', { clipboardData: { files: input.files, getData: () => '' } })
  assert.equal(readers.length, 2)
  const textDrag = new Event('dragover', { cancelable: true })
  Object.assign(textDrag, { dataTransfer: { types: ['text/plain'] } })
  canvas.dispatchEvent(textDrag)
  assert.equal(textDrag.defaultPrevented, false)
  const fileDrag = new Event('dragover', { cancelable: true })
  Object.assign(fileDrag, { dataTransfer: { types: ['Files'] } })
  canvas.dispatchEvent(fileDrag)
  assert.equal(fileDrag.defaultPrevented, true)
  assert.equal(fileDrag.dataTransfer.dropEffect, 'copy')
  emit(canvas, 'drop', { dataTransfer: { files: input.files }, clientX: 50, clientY: 60 })
  readers[2].result = source
  readers[2].onload()
  Object.assign(elements[1], { naturalWidth: 100, naturalHeight: 50 })
  elements[1].onload()
  assert.deepEqual(inserted[1], [source, 'test.png', 100, 50, { x: 5, y: 6 }])
  emit(canvas, 'drop', { dataTransfer: { files: [{ type: 'text/plain', size: 1 }] } })
  assert.match(status.textContent, /Choose/)
  assert.equal(readers.length, 3)
  ui.dispose()
  assert.equal(readers[1].aborted, true)
  assert.equal(readers[1].onload, null)
  emit(canvas, 'drop', { dataTransfer: { files: input.files }, clientX: 50, clientY: 60 })
  assert.equal(readers.length, 3)
})

test('dropped images use world coordinates at the drop location and support undo', async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'FileReader')
  Object.defineProperty(globalThis, 'FileReader', { configurable: true, value: class {
    readAsDataURL() { this.result = source; this.onload() }
  } })
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'FileReader', previous); else delete globalThis.FileReader })
  let saved
  const initial = { ...emptyWorkspace(), view: { center: { x: 3, y: 4 }, scale: 120 } }
  const app = pointApp(t, '', undefined, { initial, save(state) { saved = state } })
  const doc = app.canvas.ownerDocument, createElement = doc.createElement
  doc.createElement = tag => tag === 'img' ? {
    naturalWidth: 100, naturalHeight: 50,
    set src(value) { queueMicrotask(() => this.onload?.()) },
  } : createElement(tag)
  emit(app.canvas, 'drop', { dataTransfer: { files: [{ type: 'image/png', size: 20, name: 'drop.png' }] }, clientX: 620, clientY: 200 })
  await Promise.resolve()
  app.flush()
  assert.deepEqual(saved.document.images[0].center, { x: 4, y: 5 })
  assert.equal(saved.document.images[0].width, 100 / 120)
  app.undo()
  app.flush()
  assert.equal(saved.document.images, undefined)
  app.undo(true)
  app.flush()
  assert.deepEqual(saved.document.images[0].center, { x: 4, y: 5 })
})

test('rotated images pick their visible interior and resize corner', () => {
  const image = workspace().document.images[0]
  const view = { center: { x: 0, y: 0 }, scale: 60, width: 800, height: 600, rotation: Math.PI / 2 }
  assert.equal(pickImage([image], view, { x: 400, y: 190 }).image, image)
  assert.equal(pickImage([image], view, { x: 510, y: 300 }), undefined)
  assert.equal(pickImage([image], view, { x: 460, y: 180 }, image.id).corner, true)
})
