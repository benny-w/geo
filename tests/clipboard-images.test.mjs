/* Every canvas paste route shares image import, selection priority, and cleanup. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { pointApp, emit } from './helpers/app-fixture.mjs'
import { assertEditorSource } from './helpers/editor-fixture.mjs'

const { bindImageImport } = await import(moduleUrl('src/ui/images/index.ts'))
const { createCanvasClipboard } = await import(moduleUrl('src/ui/canvas-clipboard.ts'))
const { maxImageBytes } = await import(moduleUrl('src/document/images.ts'))
const source = 'data:image/png;base64,iVBORw0KGgo='
const tick = () => new Promise(setImmediate)

function global(t, key, value) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, key)
  Object.defineProperty(globalThis, key, { configurable: true, value })
  t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key])
}

function item(entries) {
  return { types: Object.keys(entries), async getType(type) { return entries[type] } }
}

function nativePaste(doc, files = [], entries = {}, prevented = false) {
  const event = Object.assign(new Event('paste', { cancelable: true }), {
    clipboardData: { files, getData: type => entries[type] ?? '' },
  })
  if (prevented) event.preventDefault()
  doc.dispatchEvent(event)
  return event
}

function decoder(t, doc) {
  const readers = []
  let mode = 'load'
  global(t, 'FileReader', class {
    constructor() { readers.push(this) }
    readAsDataURL(file) { this.file = file; this.result = source; queueMicrotask(() => this.onload?.()) }
    abort() { this.aborted = true }
  })
  const create = doc.createElement?.bind(doc)
  doc.createElement = tag => tag === 'img' ? {
    naturalWidth: 100, naturalHeight: 50,
    set src(value) { queueMicrotask(() => mode === 'error' ? this.onerror?.() : this.onload?.()) },
  } : create?.(tag)
  return { readers, fail() { mode = 'error' } }
}

function fixture(t, read) {
  const doc = new EventTarget(), canvas = Object.assign(new EventTarget(), { ownerDocument: doc,
    focus() { doc.activeElement = canvas } })
  doc.activeElement = canvas
  const status = {}, inserted = [], pasted = [], errors = []
  const root = { querySelector: selector => selector === '.image-status' ? status : null }
  const decoding = decoder(t, doc)
  global(t, 'navigator', { clipboard: { read } })
  const images = bindImageImport(root, canvas, (...args) => inserted.push(args))
  const clipboard = createCanvasClipboard(canvas, { capture() {}, paste: (...args) => pasted.push(args),
    pasteImage: images.importFile, error: message => errors.push(message) })
  const dispose = () => { clipboard.dispose(); images.dispose() }
  t.after(dispose)
  return { doc, canvas, status, inserted, pasted, errors, clipboard, images, decoding, dispose }
}

test('native and menu image paste insert through one pipeline, ignore accompanying captions, and each undo in one step', async t => {
  const file = new File(['image'], 'image.png', { type: 'image/png' })
  global(t, 'navigator', { clipboard: { async read() {
    return [item({ 'image/png': file, 'text/plain': new Blob(['caption'], { type: 'text/plain' }) })]
  } } })
  let saved
  const app = pointApp(t, 'P=(0,0)', undefined, { save(value) { saved = value } })
  decoder(t, app.canvas.ownerDocument)
  app.canvas.focus()
  assert.equal(nativePaste(app.canvas.ownerDocument, [file], { 'text/plain': 'caption' }).defaultPrevented, true)
  await tick(); app.flush()
  assertEditorSource(app.input, 'P=(0,0)')
  const native = saved.document.images[0]
  assert.equal(saved.document.images.length, 1)
  app.undo(); app.flush()
  assert.equal(saved.document.images, undefined)
  emit(app.canvas, 'contextmenu', { clientX: 700, clientY: 450 })
  emit(app.canvasMenu.querySelector('.canvas-menu-paste'), 'click')
  await tick(); app.flush()
  assertEditorSource(app.input, 'P=(0,0)')
  assert.equal(saved.document.images.length, 1)
  const pasted = saved.document.images[0]
  assert.deepEqual([pasted.source, pasted.center, pasted.width, pasted.height],
    [native.source, native.center, native.width, native.height])
  app.undo(); app.flush()
  assert.equal(saved.document.images, undefined)
})

test('native and menu paste prefer portable constructions over image representations', async t => {
  const file = new File(['image'], 'image.png', { type: 'image/png' })
  const encoded = `<pre data-geometryapp="${encodeURIComponent('portable')}">P=(1,2)</pre>`
  const ui = fixture(t, async () => [
    item({ 'image/png': file, 'text/plain': new Blob(['P=(1,2)']), 'text/html': new Blob([encoded]) }),
    item({ 'text/html': new Blob(['<p>unrelated HTML</p>']) }),
  ])
  nativePaste(ui.doc, [file], { 'text/plain': 'P=(1,2)', 'application/x-geometryapp-selection': 'portable' })
  await ui.clipboard.paste()
  assert.deepEqual(ui.pasted, [['portable', 'P=(1,2)'], ['portable', 'P=(1,2)']])
  assert.equal(ui.decoding.readers.length, 0)
  assert.deepEqual(ui.inserted, [])
})

test('native and menu image paste share type, size, and decoding errors without inserting source', async t => {
  let file
  const ui = fixture(t, async () => [item({ [file.type]: file })])
  for (const [next, message, corrupt] of [
    [new File(['image'], 'unsupported.svg', { type: 'image/svg+xml' }), /Choose a PNG/, false],
    [new File([new Uint8Array(maxImageBytes + 1)], 'large.png', { type: 'image/png' }), /5 MB/, false],
    [new File(['corrupt'], 'corrupt.png', { type: 'image/png' }), /Could not load/, true],
  ]) {
    file = next
    if (corrupt) ui.decoding.fail()
    nativePaste(ui.doc, [file])
    await tick()
    const messageNative = ui.status.textContent
    assert.match(messageNative, message)
    ui.status.textContent = ''
    await ui.clipboard.paste(); await tick()
    assert.equal(ui.status.textContent, messageNative)
  }
  assert.deepEqual(ui.inserted, [])
  assert.deepEqual(ui.pasted, [])
  assert.deepEqual(ui.errors, [])
})

test('image paste respects editable focus, handled native events, and clipboard disposal during a read', async t => {
  const file = new File(['image'], 'image.png', { type: 'image/png' })
  let resolve
  const ui = fixture(t, () => new Promise(done => { resolve = done }))
  ui.doc.activeElement = {}
  assert.equal(nativePaste(ui.doc, [file]).defaultPrevented, false)
  ui.canvas.focus()
  nativePaste(ui.doc, [file], {}, true)
  assert.equal(ui.decoding.readers.length, 0)
  const pending = ui.clipboard.paste()
  ui.dispose()
  resolve([item({ 'image/png': file })])
  await pending; await tick()
  ui.images.importFile(file)
  assert.equal(ui.decoding.readers.length, 0)
  assert.deepEqual(ui.inserted, [])
  assert.deepEqual(ui.pasted, [])
  assert.deepEqual(ui.errors, [])
})

test('clipboard disposal while an image blob is pending prevents late image import', async t => {
  let resolve
  const ui = fixture(t, async () => [{ types: ['image/png'], getType: () => new Promise(done => { resolve = done }) }])
  const pending = ui.clipboard.paste()
  await tick()
  ui.dispose()
  resolve(new Blob(['image'], { type: 'image/png' }))
  await pending; await tick()
  assert.equal(ui.decoding.readers.length, 0)
  assert.deepEqual(ui.inserted, [])
})
