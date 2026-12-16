/* Export-only settings, validation, stale async results, and listener cleanup. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { assertEditorSource, editorFixture } from './helpers/editor-fixture.mjs'
import { browserFixture, canvasFixture, emit, pointApp } from './helpers/app-fixture.mjs'
const { createAsymptoteWizard } = await import(moduleUrl('src/ui/asymptote/index.ts'))
const { createViewport } = await import(moduleUrl('src/canvas/viewport.ts'))
const { createSliders } = await import(moduleUrl('src/ui/sliders/index.ts'))
const { appearancePresets, defaultSettings, updateSettings } = await import(moduleUrl('src/settings/model.ts'))
const classicSettings = () => ({ ...defaultSettings(), appearance: { ...appearancePresets.Classic } })
const { defaultAsymptoteAxes } = await import(moduleUrl('src/presentation/asymptote.ts'))
const { emptyWorkspace } = await import(moduleUrl('src/project-storage.ts'))
const { decodeWorkspace, encodeWorkspace } = await import(moduleUrl('src/workspace-storage.ts'))

function clipboardFixture(t) {
  const clipboard = { text: '', async writeText(text) { this.text = text } }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard } })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'navigator', original)
    else delete globalThis.navigator
  })
  return clipboard
}

function fixture(initial) {
  const f = editorFixture()
  const sidebar = f.asymptote, toggle = f.asymptoteToggle, badge = f.asymptoteBadge, nodes = f.asymptoteNodes
  const previews = [], calls = []
  let resolveSource
  const wizard = createAsymptoteWizard(sidebar, toggle, badge, {
    initial,
    open: () => { calls.push('open'); return { scale: 60, bounds: { left: -8, right: 8, bottom: -6, top: 6 }, clipBounds: { left: -8, right: 8, bottom: -6, top: 6 } } },
    close: () => calls.push('close'), preview: settings => previews.push(settings),
    labels: () => [{ id: '1:', text: 'A' }, { id: '2:', text: 'B' }],
    source: () => new Promise(resolve => { resolveSource = resolve }),
  })
  const set = (key, value) => { nodes[key].value = String(value); emit(nodes[key], 'input') }
  return { wizard, sidebar, toggle, badge, nodes, previews, calls, set, finish: text => resolveSource(text) }
}

test('fresh wizards use the first export preset despite a former default, while saved sessions retain their style', t => {
  updateSettings(defaultSettings()); t.after(() => updateSettings(defaultSettings()))
  const next = defaultSettings(), defaults = structuredClone(next.asymptote)
  defaults.width.value = 12; defaults.height.value = 6; defaults.style.fontSizePt = 17
  Object.assign(defaults.style, { arrowSize: { value: 140, unit: '%' },
    angleSize: { value: 16, unit: 'bp' }, markerSize: { value: 1.8, unit: 'mm' } })
  next.customAsymptotePresets = [{ id: 'custom:print', name: 'Print', defaults }]
  next.asymptote = defaults; next.defaultAsymptotePresetId = 'custom:print'
  assert.ok(updateSettings(next))
  const f = fixture(); t.after(() => f.wizard.dispose())
  emit(f.toggle, 'click')
  assert.equal(f.nodes['style-preset'].value, 'builtin:Default')
  assert.equal(f.nodes.font.value, '8')
  const settings = f.wizard.snapshot().settings
  assert.ok(Math.abs((settings.clipBounds.right - settings.clipBounds.left) * settings.unitSizeCm - 14) < 1e-10)
  assert.ok(Math.abs((settings.clipBounds.top - settings.clipBounds.bottom) * settings.unitSizeCm - 10) < 1e-10)
  f.nodes['style-preset'].value = 'custom:print'; emit(f.nodes['style-preset'], 'change')
  assert.deepEqual(['arrow', 'angle', 'marker'].map(kind => [f.nodes[`${kind}-scale`].value, f.nodes[`${kind}-unit`].value]),
    [['140', '%'], ['16', 'bp'], ['1.8', 'mm']])
  const saved = f.wizard.snapshot().settings
  emit(f.nodes.close, 'click'); emit(f.toggle, 'click')
  assert.equal(f.nodes['style-preset'].value, 'custom:print')
  assert.equal(f.nodes.font.value, '17')
  const restored = fixture(saved); t.after(() => restored.wizard.dispose())
  emit(restored.toggle, 'click')
  assert.equal(restored.nodes['style-preset'].value, 'custom:print')
  assert.equal(restored.nodes.font.value, '17')
})

test('unitsize starts at the current zoom; all and individual label sizes preview without committing appearance', () => {
  const f = fixture()
  emit(f.toggle, 'click')
  assert.equal(f.badge.hidden, false)
  assert.equal(f.nodes.labels.children.length, 2)
  assert.equal(f.nodes.outline.checked, true)
  assert.equal(f.nodes['hide-shading'].checked, false)
  assert.equal(f.nodes.unitsize.value, '1.587')
  assert.equal(f.nodes.font.value, '8')
  f.set('unitsize', 2.5)
  assert.equal(f.previews.at(-1).unitSizeCm, 2.5)
  f.set('font', 18)
  const individual = f.nodes.labels.children[0].children[1]
  individual.value = '24'; emit(individual, 'input')
  assert.deepEqual(f.previews.at(-1).labelSizes, { '1:': 24 })
  f.nodes.automatic.checked = true; emit(f.nodes.automatic, 'change')
  assert.equal(f.previews.at(-1).automatic, true)
  f.nodes.outline.checked = false; emit(f.nodes.outline, 'change')
  assert.equal(f.previews.at(-1).labelOutline, false)
  f.nodes['hide-shading'].checked = true; emit(f.nodes['hide-shading'], 'change')
  assert.equal(f.previews.at(-1).hideShading, true)
  emit(f.sidebar, 'keydown', { key: 'Escape' })
  assert.equal(f.sidebar.hidden, true)
  assert.equal(f.badge.hidden, true)
  assert.deepEqual(f.calls, ['open', 'close'])
  emit(f.toggle, 'click')
  assert.equal(f.nodes.outline.checked, false)
  assert.equal(f.nodes['hide-shading'].checked, true)
  f.wizard.dispose()
  emit(f.toggle, 'click')
  assert.equal(f.sidebar.hidden, true)
})

test('invalid values block both exports and closing cancels a pending copy', async t => {
  const clipboard = clipboardFixture(t)
  const f = fixture()
  emit(f.toggle, 'click')
  f.set('font', '')
  f.set('unitsize', 1.5)
  assert.equal(f.nodes.copy.disabled, true)
  assert.equal(f.nodes.download.disabled, true)
  f.set('font', 12)
  assert.equal(f.nodes.copy.disabled, false)
  f.set('unitsize', 0)
  assert.equal(f.nodes.copy.disabled, true)
  f.set('unitsize', 1.6)
  assert.equal(f.nodes.copy.disabled, false)
  emit(f.nodes.copy, 'click')
  assert.equal(f.nodes.download.disabled, true)
  emit(f.nodes.close, 'click')
  f.finish('stale source')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(clipboard.text, '')
  assert.equal(f.nodes.status.textContent, '')
  emit(f.toggle, 'click')
  emit(f.nodes.copy, 'click')
  f.finish('fresh source')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(clipboard.text, 'fresh source')
  assert.equal(f.nodes.status.textContent, 'Source copied.')
  f.set('unitsize', 1.6)
  assert.equal(f.nodes.status.textContent, '')
  assert.equal(f.nodes.download.disabled, false)
  f.wizard.dispose()
})

test('download creates a fresh file directly and clipboard errors leave download available', async t => {
  const clipboard = clipboardFixture(t)
  clipboard.writeText = async () => { throw new Error('denied') }
  const f = fixture()
  t.after(() => f.wizard.dispose())
  const doc = f.sidebar.ownerDocument, create = doc.createElement
  let file
  doc.createElement = tag => {
    const element = create(tag)
    if (tag === 'a') element.addEventListener('click', () => {
      file = { url: element.href, name: element.download }
    })
    return element
  }
  emit(f.toggle, 'click')
  emit(f.nodes.download, 'click')
  f.finish('first version')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(file.name, 'diagram.asy')
  assert.equal(await (await fetch(file.url)).text(), 'first version')
  emit(f.nodes.copy, 'click')
  f.finish('copy requested')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(f.nodes.status.textContent, 'Could not copy source. Use Download .asy.')
  assert.equal(f.nodes.download.disabled, false)
  f.set('font', 17)
  emit(f.nodes.download, 'click')
  f.finish('edited version')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(await (await fetch(file.url)).text(), 'edited version')
})

test('preview centers the diagram and keeps paper navigation separate from the normal view', t => {
  const browser = browserFixture(t), main = canvasFixture(), previews = []
  const doc = editorFixture().panel.ownerDocument
  main.canvas.ownerDocument = doc
  const create = doc.createElement
  doc.createElement = tag => {
    if (tag !== 'canvas') return create(tag)
    const preview = canvasFixture(); preview.canvas.ownerDocument = doc; previews.push(preview); return preview.canvas
  }
  const graphs = [{ row: 1, name: 'A', equation: { kind: 'point', point: { x: 1, y: 2 } } }]
  let gestures = 0
  const viewport = createViewport(main.canvas, () => graphs, undefined, undefined, {
    targets: () => new Map(), isPointDraggable: () => true, start() { gestures++ }, move() {}, finish() {},
  })
  browser.flush()
  const before = structuredClone(viewport.view)
  const dots = calls => calls.filter(call => call[0] === 'arc' && call[3] === 4).map(call => call.slice(1, 3))
  const original = dots(main.calls)
  viewport.beginAsymptote({ unitSizeCm: 1.5875, fontSizePt: 24, labelSizes: {}, automatic: true })
  main.canvas.rect.width = 500; browser.observers[0].callback(); browser.flush()
  assert.equal(dots(previews[0].calls).length, 1)
  assert.deepEqual(viewport.asymptoteSettings().layout.center, { x: 1, y: 2 })
  emit(main.canvas, 'wheel', { deltaY: 100, deltaMode: 0, clientX: 500, clientY: 300 })
  emit(main.canvas, 'pointerdown', { button: 0, pointerId: 1, clientX: 500, clientY: 300 })
  assert.equal(gestures, 0)
  emit(main.canvas, 'pointerup', { button: 0, pointerId: 1, clientX: 500, clientY: 300 })
  assert.equal(main.captured.size, 0)
  assert.deepEqual(viewport.view, before)
  viewport.endAsymptote(); main.canvas.rect.width = 800; browser.observers[0].callback()
  main.calls.length = 0; browser.flush()
  assert.deepEqual(dots(main.calls), original)
  assert.deepEqual(viewport.view, before)
  viewport.dispose()
  assert.equal(browser.frames.size, 0)
})

test('export sidebar resizing leaves saved slider positions and canvas captions untouched', t => {
  const browser = browserFixture(t), { canvas } = canvasFixture()
  const doc = editorFixture().panel.ownerDocument, layer = doc.createElement('div')
  const sliders = createSliders(layer, canvas, { start() {}, move() {}, finish() {} }, new Map([[1, { x: 550, y: 400 }]]))
  sliders.render([{ id: 1, row: 1, name: 's', value: 0.5, min: 0, max: 1, increment: 0.1 }])
  const before = sliders.getPositions(), captions = sliders.getLabels()
  sliders.setSuspended(true)
  canvas.rect.width = 300; browser.observers[0].callback()
  assert.equal(layer.hidden, true)
  assert.deepEqual(sliders.getPositions(), before)
  assert.deepEqual(sliders.getLabels(), captions)
  canvas.rect.width = 800; sliders.setSuspended(false); browser.observers[0].callback()
  assert.equal(layer.hidden, false)
  assert.deepEqual(sliders.getPositions(), before)
  sliders.dispose()
})

function previewApp(t, source, storage, appearance) {
  const clipboard = clipboardFixture(t)
  if (!storage) { const values = new Map(); storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) } }
  if (!storage.getItem('geometryapp.workspace')) {
    const state = emptyWorkspace(appearance)
    state.document.source = `${source.trimEnd()}\n`
    state.asymptote = { settings: { axes: defaultAsymptoteAxes(), unitSizeCm: 1.5875, fontSizePt: 10.5,
      labelSizes: {}, automatic: false, labelOutline: true, hideShading: false, pointScale: 1, strokeScale: 1,
      layout: { frame: { left: -800 / 120 * 1.5875, right: 800 / 120 * 1.5875, bottom: -5 * 1.5875, top: 5 * 1.5875 }, center: { x: 0, y: 0 } } },
      attributes: { named: new Map(), byLine: new Map() } }
    storage.setItem('geometryapp.workspace', encodeWorkspace(state))
  }
  const app = pointApp(t, source, storage)
  const doc = app.panel.ownerDocument, create = doc.createElement, previews = []
  doc.createElement = tag => {
    if (tag !== 'canvas') return create(tag)
    const preview = canvasFixture(); previews.push(preview); preview.canvas.ownerDocument = doc
    const ctx = preview.canvas.getContext('2d')
    ctx.stroke = () => preview.calls.push(['stroke-width', ctx.lineWidth])
    ctx.fillText = (text, x, y) => { preview.calls.push(['fillText', text, x, y]); preview.calls.push(['text-font', ctx.font]) }
    return preview.canvas
  }
  app.browser.flush()
  emit(app.asymptoteToggle, 'click')
  app.canvas.rect.width = 500
  app.browser.observers[0].callback()
  const screen = (x, y) => {
    app.browser.flush()
    const image = app.calls.findLast(call => call[0] === 'drawImage' && previews.some(preview => preview.canvas === call[1]))
    const transform = previews.find(preview => preview.canvas === image[1]).calls.findLast(call => call[0] === 'setTransform')
    const width = image[1].width / transform[1], height = image[1].height / transform[4]
    return [100 + image[2] + (width / 2 + x * 60) * image[4] / width, 20 + image[3] + (height / 2 - y * 60) * image[5] / height]
  }
  const pointer = (type, x, y, id = 1) => app.pointer(type, ...screen(x, y), id)
  return { ...app, previewPointer: pointer, previewScreen: screen,
    resizeFrame(horizontal, vertical, dxCm, dyCm) {
      app.browser.flush()
      const rect = app.calls.findLast(call => call[0] === 'strokeRect' && call[3] > 8 && call[4] > 8)
      const paper = app.calls.findLast(call => call[0] === 'fillRect' && Math.abs(call[3] / call[4] - 8.5 / 11) < 1e-10)
      const scale = paper[3] / 21.59
      const x = 100 + rect[1] + rect[3] * horizontal, y = 20 + rect[2] + rect[4] * vertical
      app.pointer('pointerdown', x, y); app.pointer('pointermove', x + dxCm * scale, y - dyCm * scale)
      app.pointer('pointerup', x + dxCm * scale, y - dyCm * scale)
    },
    wheel(x, y, deltaY) { const [clientX, clientY] = screen(x, y); emit(app.canvas, 'wheel', { clientX, clientY, deltaY, deltaMode: 0 }) },
    previewMetrics() {
      app.browser.flush()
      const image = app.calls.findLast(call => call[0] === 'drawImage' && previews.some(preview => preview.canvas === call[1]))
      const calls = previews.find(preview => preview.canvas === image[1]).calls
      const transform = calls.findLast(call => call[0] === 'setTransform'), width = image[1].width / transform[1], ratio = image[4] / width
      const paper = app.calls.findLast(call => call[0] === 'fillRect' && Math.abs(call[3] / call[4] - 8.5 / 11) < 1e-10)
      return { diagram: image.slice(2, 4), diagramWidth: image[4], diagramHeight: image[5], paper: paper.slice(1),
        dot: calls.findLast(call => call[0] === 'arc')[3] * ratio,
        stroke: (calls.findLast(call => call[0] === 'stroke-width')?.[1] ?? 0) * ratio,
        font: parseFloat(calls.findLast(call => call[0] === 'text-font')[1]) * ratio }
    },
    previewLabels() {
      for (const preview of previews) preview.calls.length = 0
      app.browser.flush()
      return previews.flatMap(preview => preview.calls.filter(call => call[0] === 'fillText').map(([, text, x, y]) => ({ text, x, y })))
    },
    axisArrowLengths() {
      app.browser.flush()
      const calls = previews.at(-1).calls
      const frame = calls.slice(calls.findLastIndex(call => call[0] === 'clearRect'))
      return frame.flatMap(([method], i) => {
        if (method !== 'closePath' || frame.slice(i - 3, i).map(([name]) => name).join() !== 'moveTo,lineTo,lineTo') return []
        const [[, x, y], [, wingX, wingY]] = frame.slice(i - 3, i - 1)
        return [Math.hypot(x - wingX, y - wingY)]
      })
    },
    labelGesture(label, dx, dy, finish = 'pointerup') {
      app.browser.flush()
      const preview = previews.at(-1), transform = preview.calls.findLast(call => call[0] === 'setTransform')
      const width = preview.canvas.width / transform[1], height = preview.canvas.height / transform[4]
      const x = (label.x + 3 - width / 2) / 60, y = (height / 2 - label.y + 6) / 60
      pointer('pointerdown', x, y); pointer('pointermove', x + dx / 60, y - dy / 60); pointer(finish, x + dx / 60, y - dy / 60)
    },
    reopen() {
      app.browser.flush(); emit(app.asymptoteToggle, 'click'); app.canvas.rect.width = 500
      app.browser.observers[0].callback()
    },
    dots: () => app.dots().map(point => point.map(value => Number(value.toFixed(8)))),
    move(from, to, finish = 'pointerup') {
      pointer('pointerdown', ...from); pointer('pointermove', ...to); pointer(finish, ...to)
    },
    close() {
      emit(app.asymptoteNodes.close, 'click')
      app.canvas.rect.width = 800; app.browser.observers[0].callback()
    },
    clipboard,
    async copySource() {
      emit(app.asymptoteNodes.copy, 'click')
      await new Promise(resolve => setImmediate(resolve))
      return clipboard.text
    },
  }
}

test('wizard undo stops at opening, supports document edits and redo, and discards its session on closing',t=>{
 const app=previewApp(t,'A=(0,0)\nB=(3,0)')
 app.close()
 const baseline='k=2\nA=(0,0)\nB=(3,0)'
 app.edit(baseline);app.reopen()
 app.undo();assertEditorSource(app.input,baseline)
 app.move([0,0],[1,1]);app.move([3,0],[2,2])
 emit(app.asymptote,'keydown',{key:'z',ctrlKey:true})
 assertEditorSource(app.input,baseline.replace('A=(0,0)','A=(1,1)'))
 app.undo();app.undo();assertEditorSource(app.input,baseline)
 emit(app.asymptote,'keydown',{key:'z',metaKey:true,shiftKey:true})
 const moved=baseline.replace('A=(0,0)','A=(1,1)')
 assertEditorSource(app.input,moved)
 app.edit(`${moved}\nC=(4,1)`);app.undo();assertEditorSource(app.input,moved)
 app.close();app.undo();assertEditorSource(app.input,baseline)
 app.undo();assertEditorSource(app.input,'A=(0,0)\nB=(3,0)')
 app.undo(true);app.undo(true);assertEditorSource(app.input,moved)
 app.reopen();app.undo();app.undo(true);assertEditorSource(app.input,moved)
})

test('wizard settings undo and redo from focused fields share ordering with geometry edits', async t => {
  const app = previewApp(t, 'A=(0,0)\nB=(3,0)\ng=Line(A,B)')
  const nodes = app.asymptoteNodes
  const shortcut = (key, modifiers = {}) => {
    const event = new Event('keydown', { cancelable: true })
    Object.assign(event, { key, ctrlKey: true, ...modifiers })
    Object.defineProperty(event, 'target', { value: nodes['stroke-scale'] })
    app.asymptote.dispatchEvent(event)
    assert.equal(event.defaultPrevented, true)
  }
  const before = await app.copySource(), initial = nodes['stroke-scale'].value
  nodes['stroke-scale'].value = '250'; emit(nodes['stroke-scale'], 'input')
  const thick = await app.copySource()
  assert.notEqual(thick, before)
  shortcut('z')
  assert.equal(nodes['stroke-scale'].value, initial)
  assert.equal(nodes.status.textContent, '')
  assert.equal(await app.copySource(), before)
  shortcut('z', { shiftKey: true })
  assert.equal(nodes['stroke-scale'].value, '250')
  assert.equal(await app.copySource(), thick)
  app.move([0, 0], [1, 1])
  nodes.font.value = '24'; emit(nodes.font, 'input')
  shortcut('z')
  assert.notEqual(nodes.font.value, '24')
  assertEditorSource(app.input, 'A=(1,1)\nB=(3,0)\ng=Line(A,B)')
  shortcut('z')
  assertEditorSource(app.input, 'A=(0,0)\nB=(3,0)\ng=Line(A,B)')
  assert.equal(nodes['stroke-scale'].value, '250')
  shortcut('z')
  assert.equal(nodes['stroke-scale'].value, initial)
  shortcut('y')
  assert.equal(nodes['stroke-scale'].value, '250')
  nodes['stroke-unit'].value = 'pt'; emit(nodes['stroke-unit'], 'change')
  shortcut('z')
  assert.equal(nodes['stroke-unit'].value, '%')
  shortcut('y')
  assert.equal(nodes['stroke-unit'].value, 'pt')
  shortcut('y')
  assertEditorSource(app.input, 'A=(0,0)\nB=(3,0)\ng=Line(A,B)')
})

test('undo restores temporary appearance without changing export label sizes', async t => {
  const app = previewApp(t, 'A=(0,0)')
  const nodes = app.asymptoteNodes
  const label = nodes.labels.children[0].children[1]
  label.value = '22'; emit(label, 'input')
  const individual = await app.copySource()
  nodes.preset.value = 'builtin:Geogebra preset'; emit(nodes.preset, 'change')
  const presetFont = nodes.font.value
  assert.equal(presetFont, '10.5')
  assert.equal(nodes.labels.children[0].children[1].value, '22')
  app.undo()
  assert.equal(nodes.preset.value, '')
  assert.equal(nodes.labels.children[0].children[1].value, '22')
  assert.equal(await app.copySource(), individual)
  app.undo(true)
  assert.equal(nodes.font.value, presetFont)
  nodes.font.value = ''; emit(nodes.font, 'input')
  assert.equal(nodes.copy.disabled, true)
  app.undo()
  assert.equal(nodes.copy.disabled, false)
  app.undo(true)
  nodes.preset.value = ''; emit(nodes.preset, 'change')
  assert.equal(nodes.labels.children[0].children[1].value, '22')
  assert.equal(await app.copySource(), individual)
})

test('wizard style history starts fresh on reopening and adds no construction undo step', t => {
  const app = previewApp(t, 'A=(0,0)')
  app.close(); app.edit('A=(1,1)'); app.reopen()
  app.asymptoteNodes['stroke-scale'].value = '250'; emit(app.asymptoteNodes['stroke-scale'], 'input')
  app.close(); app.undo()
  assertEditorSource(app.input, 'A=(0,0)')
  app.reopen(); app.undo()
  assert.equal(app.asymptoteNodes['stroke-scale'].value, '250')
  app.undo(true)
  assert.equal(app.asymptoteNodes['stroke-scale'].value, '250')
})

test('appearance dropdown changes immediately affect export and preview without changing project appearance',async t=>{
 t.after(()=>updateSettings(classicSettings()))
 const settings=classicSettings()
 settings.customPresets=[{id:'custom:export',name:'Export red',appearance:{...appearancePresets.Sketch,pointColor:'#ff0000',curveColor:'#00ff00',pointSize:20,thickness:4}}]
 updateSettings(settings)
 const app=previewApp(t,'A=(0,0)\nB=(3,0)\ng=Line(A,B)')
 const before=await app.copySource(),profile=app.getAppearance()
 const nodes=app.asymptoteNodes
 assert.ok(nodes.preset.children.some(option=>option.textContent==='Export red'))
 nodes.preset.value='custom:export';emit(nodes.preset,'change')
  assert.equal(nodes.status.textContent,'','changing appearance clears the previous copy confirmation')
 let exported=await app.copySource()
 assert.match(exported,/dotfilltype=Fill\(white1\)/)
 assert.match(exported,/rgb\(1, 0, 0\)/);assert.match(exported,/linewidth\(4\*px\)/)
 nodes['point-scale'].value='150';emit(nodes['point-scale'],'input')
 nodes['stroke-scale'].value='50';emit(nodes['stroke-scale'],'input')
 exported=await app.copySource()
 assert.match(exported,/linewidth\(6.6\*px\)/);assert.match(exported,/linewidth\(2\*px\)/)
 nodes['point-scale'].value='0';emit(nodes['point-scale'],'input')
 assert.equal(nodes.copy.disabled,true)
 app.close();assert.deepEqual(app.getAppearance(),profile)
 assert.deepEqual(app.dots(),[[400,300],[580,300]])
 app.reopen()
 assert.equal(nodes.preset.value,'custom:export');assert.equal(nodes['point-scale'].value,'150')
 assert.equal(nodes['stroke-scale'].value,'50');assert.equal(nodes['point-scale'].attributes['aria-invalid'],'false')
 assert.equal(await app.copySource(),exported)
})

test('temporary Canvas appearances leave export typography and label overrides independent', () => {
  const f = fixture()
  emit(f.toggle, 'click')
  f.set('font', 18)
  const individual = f.nodes.labels.children[0].children[1]
  individual.value = '24'; emit(individual, 'input')
  f.nodes.outline.checked = false; emit(f.nodes.outline, 'change')
  const before = f.previews.at(-1)
  for (const name of ['Sketch', 'Olympiad']) {
    f.nodes.preset.value = `builtin:${name}`; emit(f.nodes.preset, 'change')
    assert.deepEqual(f.previews.at(-1).appearance, appearancePresets[name])
    assert.equal(f.previews.at(-1).fontSizePt, 18)
    assert.deepEqual(f.previews.at(-1).labelSizes, { '1:': 24 })
  }
  f.nodes.preset.value = ''; emit(f.nodes.preset, 'change')
  const { appearance, ...restored } = f.previews.at(-1)
  assert.equal(appearance, undefined)
  const { appearance: _beforeAppearance, ...beforeStyle } = before
  assert.deepEqual(restored, { ...beforeStyle, presetId: '' })
  assert.equal(f.nodes.font.value, '18')
  assert.equal(f.nodes.labels.children[0].children[1].value, '24')
  assert.equal(f.nodes.outline.checked, false)
  f.wizard.dispose()
})

test('saving during a wizard session stores one project undo step and excludes temporary styling',t=>{
 const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)}
 const app=previewApp(t,'A=(0,0)\nB=(3,0)',storage)
 app.move([0,0],[1,1]);app.move([3,0],[2,2])
 app.asymptoteNodes.preset.value='builtin:Sketch';emit(app.asymptoteNodes.preset,'change')
 app.flush()
 const saved=decodeWorkspace(storage.getItem('geometryapp.workspace'))
 assert.equal(saved.history.entries.length,2)
 assert.equal(saved.history.index,1)
 assert.equal(saved.history.entries[0].document.source.trimEnd(),'A=(0,0)\nB=(3,0)')
 assert.deepEqual(saved.appearance,appearancePresets.Classic)
 assert.equal(saved.attributes.named.get('point:A').pointStyle,'dot')
 app.dispose()
 const restored=pointApp(t,'',storage)
 restored.undo();assertEditorSource(restored.input,'A=(0,0)\nB=(3,0)')
 restored.undo(true);assertEditorSource(restored.input,'A=(1,1)\nB=(2,2)')
 restored.dispose()
})

test('a temporary preset replaces individual distance-caption visibility and restores it on close',t=>{
 const app=previewApp(t,'A=(0,0)\nB=(3,0)\nd=Distance(A,B)')
 app.close()
 emit(app.elements['.editor-visibility-lines'].children[2].children[0],'contextmenu')
 const visible=app.popupElements['.attributes-label-visible']
 visible.checked=false;emit(visible,'change')
 app.reopen()
 assert.ok(!app.previewLabels().some(label=>/^3(?:\.0*)?$/.test(label.text)))
 app.asymptoteNodes.preset.value='builtin:Sketch';emit(app.asymptoteNodes.preset,'change')
 assert.ok(app.previewLabels().some(label=>/^3(?:\.0*)?$/.test(label.text)))
 app.close();app.calls.length=0;app.browser.flush()
 assert.ok(!app.calls.some(call=>call[0]==='fillText'&&/^3(?:\.0*)?$/.test(call[1])))
})

test('preview aliases drag stored points in construction units, refresh export, and persist with one undo step', async t => {
  const original = 'A=Point()\nB=(2,0)\nQ=A\nM=Midpoint(A,B)'
  const app = previewApp(t, original)
  assert.match(await app.copySource(), /pair A = \(0, 0\);/)
  app.previewPointer('pointerdown', 0, 0)
  app.previewPointer('pointermove', 1, 1)
  app.previewPointer('pointermove', 2, 1)
  app.previewPointer('pointerup', 2, 1)
  assert.equal(app.asymptoteNodes.status.textContent, '', 'a drag clears the previous copy confirmation')
  assertEditorSource(app.input, original, 'Point() keeps its source while its stored input changes')
  assert.match(await app.copySource(), /pair A = \(2, 1\);/)
  app.close()
  assert.deepEqual(app.dots(), [[520, 240], [520, 300], [520, 240], [520, 270]])
  app.undo()
  assert.deepEqual(app.dots(), [[400, 300], [520, 300], [400, 300], [460, 300]])
  app.undo(true)
  assert.deepEqual(app.dots(), [[520, 240], [520, 300], [520, 240], [520, 270]])
})

test('preview keeps curve-constrained points on their curve and leaves fixed points immovable', t => {
  const source = 'A=(0,0)\nB=(3,0)\ns=Segment(A,B)\nP=Point(s)\nQ=P\nF=(1+1,2)'
  const app = previewApp(t, source)
  app.move([0, 0], [1, 2]) // Q projects onto the segment.
  app.move([2, 2], [3, 3]) // Fixed F does not pan the preview or change the construction.
  app.close()
  assertEditorSource(app.input, source)
  assert.deepEqual(app.dots(), [[400, 300], [580, 300], [460, 300], [460, 300], [520, 180]])
  app.undo()
  assert.deepEqual(app.dots(), [[400, 300], [580, 300], [400, 300], [400, 300], [520, 180]])
})

test('selected shapes retain group dragging through preview point handles and shared aliases move once', t => {
  const source = 'A=Point()\nB=(2,0)\nC=(0,2)\nQ=A\nr=Region(A,B,C)'
  const app = previewApp(t, source)
  emit(app.elements['.editor-line-numbers'].children[4], 'click')
  app.move([0, 0], [1, 1])
  app.close()
  assertEditorSource(app.input, source.replace('B=(2,0)', 'B=(3,1)').replace('C=(0,2)', 'C=(1,3)'))
  assert.deepEqual(app.dots(), [[460, 240], [580, 240], [460, 120], [460, 240]])
  app.undo()
  assertEditorSource(app.input, source)
  assert.deepEqual(app.dots(), [[400, 300], [520, 300], [400, 180], [400, 300]])
})

for (const finish of ['pointercancel', 'lostpointercapture', 'close', 'dispose']) {
  test(`unfinished preview point moves roll back and release capture on ${finish}`, t => {
    const source = 'A=(0,0)\nB=(2,0)'
    const app = previewApp(t, source)
    app.previewPointer('pointerdown', 0, 0)
    app.previewPointer('pointermove', 1, 1)
    assertEditorSource(app.input, source.replace('A=(0,0)', 'A=(1,1)'))
    if (finish === 'close') app.close()
    else if (finish === 'dispose') app.dispose()
    else { app.previewPointer(finish, 1, 1); app.close() }
    assertEditorSource(app.input, source)
    assert.equal(app.captured.size, 0)
    if (finish !== 'dispose') assert.deepEqual(app.dots(), [[400, 300], [520, 300]])
    else assert.equal(app.browser.frames.size, 0)
  })
}

test('crop controls validate all four sides and stay synchronized with canvas gestures', () => {
  const f = fixture()
  emit(f.toggle, 'click')
  f.wizard.setClipBounds({ left: -8, right: 8, bottom: -6, top: 6 })
  assert.equal(f.nodes['crop-left'].value, '-8')
  f.set('crop-right', 3)
  f.set('crop-top', 4)
  assert.deepEqual(f.previews.at(-1).clipBounds, { left: -8, right: 3, bottom: -6, top: 4 })
  f.set('crop-left', 4)
  assert.equal(f.nodes.copy.disabled, true)
  f.set('font', 16)
  assert.equal(f.nodes.copy.disabled, true, 'unrelated controls cannot bypass invalid bounds')
  f.set('crop-left', -2)
  assert.equal(f.nodes.copy.disabled, false)
  f.set('crop-top', 7)
  assert.equal(f.nodes.copy.disabled, false, 'coordinate bounds can extend beyond the current view')
  f.wizard.setClipBounds({ left: -3, right: 2, bottom: -4, top: 3 })
  assert.equal(f.nodes.copy.disabled, false)
  assert.equal(f.nodes['crop-top'].value, '3')
  f.wizard.dispose()
})

test('dragging a crop side and corner updates exported clipping without changing geometry or view history', async t => {
  const source = 'A=(0,0)\nB=(2,0)\ng=Line(A,B)'
  const app = previewApp(t, source)
  const before = await app.copySource()
  assert.match(before, /clip\(currentpicture, box\(/)
  const readBounds = () => Object.fromEntries(['left', 'right', 'bottom', 'top'].map(side => [side, Number(app.asymptoteNodes[`crop-${side}`].value)]))
  const initial = readBounds(), cx = (initial.left + initial.right) / 2, cy = (initial.bottom + initial.top) / 2
  app.resizeFrame(1, 0.5, -2, 0)
  const thinner = readBounds()
  assert.ok(thinner.left > initial.left && thinner.right < initial.right)
  assert.ok(Math.abs((thinner.left + thinner.right) / 2 - cx) < 0.001)
  assert.equal(app.asymptoteNodes.status.textContent, '')
  app.resizeFrame(0, 0, 1, -1)
  const final = readBounds()
  assert.ok(final.left > thinner.left && final.right < thinner.right)
  assert.ok(final.bottom > thinner.bottom && final.top < thinner.top)
  assert.ok(Math.abs((final.left + final.right) / 2 - cx) < 0.001)
  assert.ok(Math.abs((final.bottom + final.top) / 2 - cy) < 0.001)
  const exported = await app.copySource()
  const bounds = [...exported.match(/clip\(currentpicture, box\(\(([^,]+), ([^)]+)\), \(([^,]+), ([^)]+)\)\)/).slice(1)].map(Number)
  for (const [index, side] of ['left', 'bottom', 'right', 'top'].entries()) assert.ok(Math.abs(bounds[index] - final[side]) < 0.001)
  app.close()
  assertEditorSource(app.input, source)
  assert.deepEqual(app.dots(), [[400, 300], [520, 300]])
  app.undo()
  assertEditorSource(app.input, source, 'crop edits do not add construction undo steps')
})

for (const finish of ['pointercancel', 'lostpointercapture', 'close']) {
  test(`crop gestures restore their previous bounds on ${finish}`, async t => {
    const app = previewApp(t, 'A=(0,0)')
    const before = await app.copySource()
    app.previewPointer('pointerdown', 800 / 120, 0)
    app.previewPointer('pointermove', 3, 0)
    if (finish === 'close') { app.close(); app.reopen() }
    else app.previewPointer(finish, 3, 0)
    assert.equal(app.captured.size, 0)
    assert.equal(await app.copySource(), before)
  })
}

test('unselected preview labels drag independently, export their positions, and return only inside the wizard', async t => {
  const source = 'A=(0,0)\nB=(2,0)'
  const app = previewApp(t, source)
  const initial = app.previewLabels().find(label => label.text === 'A')
  const before = await app.copySource()
  app.labelGesture(initial, -36, 24)
  const moved = app.previewLabels().find(label => label.text === 'A')
  assert.ok(Math.abs(moved.x - initial.x + 36) < 1e-10)
  assert.ok(Math.abs(moved.y - initial.y - 24) < 1e-10)
  assertEditorSource(app.input, source, 'dragging the label does not move its point')
  assert.equal(app.asymptoteNodes.status.textContent, '')
  const exported = await app.copySource()
  assert.notEqual(exported, before)
  app.close()
  app.calls.length = 0; app.browser.flush()
  const mainLabel = app.calls.find(call => call[0] === 'fillText' && call[1] === 'A')
  assert.ok(Math.abs(mainLabel[2] - initial.x) < 1e-10 && Math.abs(mainLabel[3] - initial.y) < 1e-10)
  app.reopen()
  assert.deepEqual(app.previewLabels().find(label => label.text === 'A'), moved)
  assert.equal(await app.copySource(), exported)
  app.close(); app.undo()
  assertEditorSource(app.input, source, 'label drags do not enter the construction undo history')
})

test('wizard label memory follows surviving points through row insertions, renaming, and moving geometry', t => {
  const app = previewApp(t, 'A=(0,0)\nB=(2,0)')
  const initial = app.previewLabels().find(label => label.text === 'A')
  app.labelGesture(initial, -30, 20)
  app.close()
  app.edit('n=2\nA=(1,1)\nB=(2,0)')
  app.reopen()
  let moved = app.previewLabels().find(label => label.text === 'A')
  assert.ok(Math.abs(moved.x - (initial.x + 60 - 30)) < 1e-10, JSON.stringify({initial,moved}))
  assert.ok(Math.abs(moved.y - (initial.y - 60 + 20)) < 1e-10)
  app.close()
  app.edit('n=2\nC=(1,1)\nB=(2,0)')
  app.reopen()
  assert.deepEqual(app.previewLabels().find(label => label.text === 'C'), { ...moved, text: 'C' })
  app.close()
  app.edit('n=2\nB=(2,0)')
  app.edit('n=2\nC=(1,1)\nB=(2,0)')
  app.reopen()
  moved = app.previewLabels().find(label => label.text === 'C')
  assert.ok(Math.abs(moved.x - (initial.x + 60)) < 1e-10, 'deleting a point forgets its wizard label placement')
})

test('manual preview label placement overrides automatic placement without moving other geometry', t => {
  const app = previewApp(t, 'A=(0,0)\nB=(2,0)\ns=Segment(A,B)')
  app.asymptoteNodes.automatic.checked = true; emit(app.asymptoteNodes.automatic, 'change')
  const initial = app.previewLabels().find(label => label.text === 'A')
  app.labelGesture(initial, -30, 20)
  const moved = app.previewLabels().find(label => label.text === 'A')
  assert.ok(Math.abs(moved.x - initial.x + 30) < 1e-10)
  assert.ok(Math.abs(moved.y - initial.y - 20) < 1e-10)
  app.close(); app.reopen()
  assert.deepEqual(app.previewLabels().find(label => label.text === 'A'), moved)
})

for (const finish of ['pointercancel', 'lostpointercapture', 'close', 'dispose']) {
  test(`unfinished preview label moves roll back on ${finish}`, async t => {
    const app = previewApp(t, 'A=(0,0)')
    const initial = app.previewLabels().find(label => label.text === 'A')
    const before = await app.copySource()
    app.labelGesture(initial, -30, 20, finish === 'close' || finish === 'dispose' ? 'pointermove' : finish)
    if (finish === 'dispose') { app.dispose(); assert.equal(app.browser.frames.size, 0) }
    else {
      if (finish === 'close') { app.close(); app.reopen() }
      assert.deepEqual(app.previewLabels().find(label => label.text === 'A'), initial)
      assert.equal(await app.copySource(), before)
    }
    assert.equal(app.captured.size, 0)
  })
}

test('infinite-line labels can be dragged along their line directly and retain their export attachment', async t => {
  const source = 'A=(0,0)\nB=(2,0)\ng=Line(A,B)'
  const app = previewApp(t, source)
  app.asymptoteNodes.unitsize.value = '3'; emit(app.asymptoteNodes.unitsize, 'input')
  emit(app.elements['.editor-visibility-lines'].children[2].children[0], 'contextmenu')
  const visible = app.popupElements['.attributes-label-visible']
  visible.checked = true; emit(visible, 'change')
  const initial = app.previewLabels().find(label => label.text === 'g')
  app.labelGesture(initial, -180, 36)
  const moved = app.previewLabels().find(label => label.text === 'g')
  assert.ok(Math.abs(moved.x - initial.x + 180) < 1e-10, JSON.stringify({initial,moved}))
  assert.ok(Math.abs(moved.y - initial.y - 36) < 1e-10)
  const exported = await app.copySource()
  app.close(); app.reopen()
  assert.deepEqual(app.previewLabels().find(label => label.text === 'g'), moved)
  assert.equal(await app.copySource(), exported)
  assertEditorSource(app.input, source)
})

test('preview circle labels slide to a new attachment and export from there', async t => {
  const app = previewApp(t, 'c=Circle((0,0),2)')
  emit(app.elements['.editor-visibility-lines'].children[0].children[0], 'contextmenu')
  const visible = app.popupElements['.attributes-label-visible']
  visible.checked = true; emit(visible, 'change')
  const initial = app.previewLabels().find(label => label.text === 'c')
  const before = await app.copySource()
  app.labelGesture(initial, -225, 100)
  const moved = app.previewLabels().find(label => label.text === 'c')
  assert.ok(Math.hypot(moved.x - initial.x + 225, moved.y - initial.y - 100) < 1e-8)
  const exported = await app.copySource()
  assert.notEqual(exported, before)
  app.close(); app.reopen()
  assert.deepEqual(app.previewLabels().find(label => label.text === 'c'), moved)
  assert.equal(await app.copySource(), exported)
})

test('a full replacement of a definition does not reuse its old wizard placement', t => {
  const source = 'A=(0,0)\nB=(2,0)'
  const app = previewApp(t, source)
  const initial = app.previewLabels().find(label => label.text === 'A')
  app.labelGesture(initial, -30, 20)
  app.close()
  app.edit('A=(1,0)\nB=(2,0)', { start: 0, end: 'A=(0,0)'.length })
  app.reopen()
  const label = app.previewLabels().find(label => label.text === 'A')
  assert.ok(Math.abs(label.x - initial.x - 60) < 1e-10)
  assert.equal(label.y, initial.y)
})

test('moving a group retains the wizard placement of a surviving point between edited source rows', t => {
  const app = previewApp(t, 'A=(-2,0)\nB=(0,2)\nC=(2,0)')
  const initial = app.previewLabels().find(label => label.text === 'B')
  app.labelGesture(initial, -30, 20)
  const moved = app.previewLabels().find(label => label.text === 'B')
  for (const [index, row] of [1, 3].entries()) emit(app.elements['.editor-line-numbers'].children[row - 1], 'click', { metaKey: index > 0 })
  app.move([-2, 0], [-1, 1])
  assert.deepEqual(app.previewLabels().find(label => label.text === 'B'), moved)
  assertEditorSource(app.input, 'A=(-1,1)\nB=(0,2)\nC=(3,1)')
  app.undo()
  assert.deepEqual(app.previewLabels().find(label => label.text === 'B'), moved)
  app.undo(true)
  assert.deepEqual(app.previewLabels().find(label => label.text === 'B'), moved)
})

test('disposing a viewport during a crop gesture rolls back bounds and releases capture', t => {
  const browser = browserFixture(t), main = canvasFixture()
  main.canvas.ownerDocument = editorFixture().panel.ownerDocument
  const changed = []
  const viewport = createViewport(main.canvas, () => [], undefined, undefined, undefined, undefined, undefined, undefined,
    { onAsymptoteLayoutChange: layout => changed.push(layout.frame) })
  const settings = { unitSizeCm: 1.5875, fontSizePt: 10.5, labelSizes: {}, automatic: false }
  const worldBounds = viewport.beginAsymptote(settings).clipBounds
  const original = structuredClone(settings.layout.frame)
  viewport.previewAsymptote({ ...settings, fontSizePt: 18 })
  const from = viewport.screenPoint({ x: worldBounds.right, y: 0 }), to = viewport.screenPoint({ x: 3, y: 0 })
  for (const [type, point] of [['pointerdown', from], ['pointermove', to]]) emit(main.canvas, type,
    { button: 0, pointerId: 1, clientX: point.x, clientY: point.y })
  assert.notDeepEqual(changed.at(-1), original)
  viewport.dispose()
  assert.deepEqual(changed.at(-1), original)
  assert.equal(main.captured.size, 0)
  assert.equal(browser.frames.size, 0)
})

test('a narrow numerically specified crop stays inside the frame when its sides are dragged', t => {
  const app = previewApp(t, 'A=(0,0)')
  const right = Number(app.asymptoteNodes['crop-right'].value)
  const input = app.asymptoteNodes['crop-left']
  input.value = String(right - 0.01); emit(input, 'input')
  app.move([right, 0], [right + 1, 0])
  assert.equal(Number(app.asymptoteNodes['crop-right'].value), right)
  app.move([right - 0.01, 0], [right + 1, 0])
  assert.ok(Number(app.asymptoteNodes['crop-left'].value) < right)
})

test('default paper zoom fits the pane width after the sidebar opens and preserves manual zoom', t => {
  const app = previewApp(t, 'A=(0,0)')
  app.canvas.rect.height = 400; app.browser.observers[0].callback()
  const paper = app.previewMetrics().paper
  assert.ok(Math.abs(paper[0] - 24) < 1e-10)
  assert.ok(Math.abs(paper[2] - (app.canvas.rect.width - 48)) < 1e-10)
  assert.ok(paper[3] > app.canvas.rect.height, 'paper height may extend beyond the pane')
  emit(app.canvas, 'wheel', { clientX: 110, clientY: 30, deltaY: -200, deltaMode: 0 })
  const zoomed = app.previewMetrics().paper
  assert.ok(zoomed[2] > paper[2])
  app.canvas.rect.width = 450; app.browser.observers[0].callback()
  assert.equal(app.previewMetrics().paper[2], zoomed[2])
  app.close(); app.reopen()
  assert.equal(app.previewMetrics().paper[2], zoomed[2])
})

test('diagram zoom changes unitsize while paper and printed ink sizes stay fixed', async t => {
  const app = previewApp(t, 'A=(0,0)\nB=(2,1)\ns=Segment(A,B)')
  const before = app.previewMetrics()
  const unit = Number(app.asymptoteNodes.unitsize.value)
  app.wheel(0, 0, -200)
  const zoomed = app.previewMetrics()
  assert.ok(Number(app.asymptoteNodes.unitsize.value) > unit)
  assert.ok(Math.abs(zoomed.diagramWidth - before.diagramWidth) < 1e-10, 'diagram zoom keeps the printed frame fixed')
  assert.deepEqual(zoomed.paper, before.paper)
  assert.ok(Math.abs(zoomed.dot - before.dot) < 1e-10)
  assert.ok(Math.abs(zoomed.stroke - before.stroke) < 1e-10)
  assert.ok(Math.abs(zoomed.font - before.font) < 1e-10)
  app.asymptoteNodes.unitsize.value = '0.8'; emit(app.asymptoteNodes.unitsize, 'input')
  const typed = app.previewMetrics()
  assert.deepEqual(typed.paper, before.paper)
  assert.ok(Math.abs(typed.dot - before.dot) < 1e-10)
  assert.ok(Math.abs(typed.stroke - before.stroke) < 1e-10)
  assert.ok(Math.abs(typed.font - before.font) < 1e-10)
  assert.match(await app.copySource(), /unitsize\(0.8cm\)/)
})

test('outside gestures pan and zoom the paper without changing unitsize or export', async t => {
  const app = previewApp(t, 'A=(0,0)')
  const source = await app.copySource(), before = app.previewMetrics(), unit = app.asymptoteNodes.unitsize.value
  // A screen corner is outside both the clipping box and paper.
  app.pointer('pointerdown', 110, 30); app.pointer('pointermove', 150, 60); app.pointer('pointerup', 150, 60)
  const panned = app.previewMetrics()
  assert.equal(panned.paper[0] - before.paper[0], 40)
  assert.equal(panned.paper[1] - before.paper[1], 30)
  emit(app.canvas, 'wheel', { clientX: 110, clientY: 30, deltaY: -200, deltaMode: 0 })
  const zoomed = app.previewMetrics()
  assert.ok(zoomed.paper[2] > panned.paper[2])
  assert.equal(app.asymptoteNodes.unitsize.value, unit)
  assert.equal(await app.copySource(), source)
})

test('dragging a frame edge leaves the preview centered on paper', async t => {
  const app = previewApp(t, 'A=(0,0)\nB=(2,1)')
  const before = app.previewMetrics(), source = await app.copySource()
  const [x, y] = app.previewScreen(800 / 120, 2)
  app.pointer('pointerdown', x, y); app.pointer('pointermove', x - 40, y + 30); app.pointer('pointerup', x - 40, y + 30)
  const after = app.previewMetrics()
  assert.deepEqual(after, before)
  assert.equal(app.classes.has('move-handle'), false)
  assert.equal(await app.copySource(), source)
  assertEditorSource(app.input, 'A=(0,0)\nB=(2,1)')
})

test('resizing, typed dimensions, and reopening keep the preview centered on paper', t => {
  const app = previewApp(t, 'A=(0,0)')
  const assertCentered = () => {
    const { diagram, diagramWidth, diagramHeight, paper } = app.previewMetrics()
    assert.ok(Math.abs(diagram[0] + diagramWidth / 2 - paper[0] - paper[2] / 2) < 1e-10)
    assert.ok(Math.abs(diagram[1] + diagramHeight / 2 - paper[1] - paper[3] / 2) < 1e-10)
  }
  assertCentered()
  app.resizeFrame(1, 0.5, -2, 0)
  assertCentered()
  app.resizeFrame(0, 0, 1, -1)
  assertCentered()
  app.asymptoteNodes['image-width'].value = '8'; emit(app.asymptoteNodes['image-width'], 'input')
  assertCentered()
  app.close(); app.reopen()
  assertCentered()
})

test('axes controls and canvas button synchronize; axes drag separately and together with rollback', async t => {
  const app = previewApp(t, 'A=(3,3)')
  assert.equal(app.asymptoteNodes.axes.checked, false)
  assert.doesNotMatch(await app.copySource(), /Coordinate axes/)
  emit(app.axesToggle, 'click')
  assert.equal(app.asymptoteNodes.axes.checked, true)
  assert.equal(app.asymptoteNodes['axes-options'].hidden, false)
  app.move([2, 0], [2, 1])
  assert.equal(app.asymptoteNodes['origin-y'].value, '1')
  assert.equal(app.asymptoteNodes['origin-x'].value, '0')
  app.move([0, -2], [1, -2])
  assert.equal(app.asymptoteNodes['origin-x'].value, '1')
  app.move([1, 1], [2, 2])
  assert.equal(app.asymptoteNodes['origin-x'].value, '2')
  assert.equal(app.asymptoteNodes['origin-y'].value, '2')
  const before = await app.copySource()
  app.move([2, 2], [1, 1], 'pointercancel')
  assert.equal(await app.copySource(), before)
  assert.match(before, /draw\(\(-6.6667, 2\)--\(6.6667, 2\)/)
  app.move([3, 3], [4, 4]); app.undo()
  assert.equal(app.axesToggle.attributes['aria-pressed'], 'true', 'document undo preserves export axes synchronization')
  assert.equal(app.asymptoteNodes.axes.checked, true)
  assert.equal(await app.copySource(), before)
  app.asymptoteNodes.axes.checked = false; emit(app.asymptoteNodes.axes, 'change')
  assert.equal(app.axesToggle.attributes['aria-pressed'], 'false')
  assert.doesNotMatch(await app.copySource(), /Coordinate axes/)
  app.close()
  assert.equal(app.axesToggle.attributes['aria-pressed'], 'false')
})

test('an arrow drag cancels a pending copy and fresh exports follow the edited extent and undo', async t => {
  const text = 'A=(-2,0)\nB=(2,0)\ng=Line(A,B)'
  const app = previewApp(t, text, undefined, { ...appearancePresets.Classic, lineExtent: 'outermost' })
  const initial = await app.copySource()
  assert.match(initial, /1\.0583\*/)
  let fontsReady
  app.panel.ownerDocument.fonts = { ready: new Promise(resolve => { fontsReady = resolve }) }
  const nodes = app.asymptoteNodes, x = 2 + 14 / 60
  emit(nodes.copy, 'click')
  assert.equal(nodes.copy.disabled, true)
  app.previewPointer('pointerdown', x, 0)
  app.previewPointer('pointermove', 3.5, 0)
  assert.equal(nodes.copy.disabled, false, 'editing the shaft cancels preparation before the gesture ends')
  fontsReady()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(app.clipboard.text, initial)
  app.previewPointer('pointerup', 3.5, 0)
  assert.match(await app.copySource(), /1\.375\*/)
  assertEditorSource(app.input, text)
  app.undo()
  assert.equal(await app.copySource(), initial)
})

test('arrow size updates the preview and both source modes, with validation and undo', async t => {
  const app = previewApp(t, 'A=(0,0)')
  const nodes = app.asymptoteNodes, input = nodes['arrow-scale']
  emit(app.axesToggle, 'click')
  assert.equal(input.value, '100')
  assert.match(await app.copySource(), /Arrow\(size=5\)/)
  assert.equal(nodes.status.textContent, 'Source copied.')
  const original = app.axisArrowLengths()
  assert.equal(original.length, 2)

  input.value = '0'; emit(input, 'input')
  assert.equal(nodes.copy.disabled, true)
  assert.match(nodes.status.textContent, /Enter a value/)
  assert.equal(input.getAttribute('aria-invalid'), 'true')
  assert.deepEqual(app.axisArrowLengths(), original)

  input.value = '200'; emit(input, 'input')
  assert.equal(nodes.copy.disabled, false)
  assert.equal(input.getAttribute('aria-invalid'), 'false')
  assert.equal(nodes.status.textContent, '')
  app.axisArrowLengths().forEach((length, i) => assert.ok(Math.abs(length / original[i] - 2) < 1e-10))
  assert.match(await app.copySource(), /Arrow\(size=10\)/)
  app.undo()
  assert.equal(input.value, '100')
  assert.deepEqual(app.axisArrowLengths(), original)
  app.undo(true)
  assert.equal(input.value, '200')
  nodes.symbolic.checked = true; emit(nodes.symbolic, 'change')
  const symbolic = await app.copySource()
  assert.match(symbolic, /void drawCoordinateAxes\(/)
  assert.match(symbolic, /Arrow\(size=10\)/)
  const sizeBeforeSwitch = app.axisArrowLengths()
  nodes['arrow-unit'].value = 'bp'; emit(nodes['arrow-unit'], 'change')
  assert.equal(input.value, '10')
  assert.deepEqual(app.axisArrowLengths(), sizeBeforeSwitch)
  app.wheel(0, 0, -120)
  assert.match(await app.copySource(), /Arrow\(size=10\)/)
  nodes['style-preset'].value = 'builtin:Default'; emit(nodes['style-preset'], 'change')
  assert.equal(input.value, '100')
})

test('symbolic output is opt-in, undoable, and independent of the selected print style', async t => {
  const app = previewApp(t, 'A=(0,0)\nB=(2,0)\nM=Midpoint(A,B)')
  const nodes = app.asymptoteNodes
  nodes['style-preset'].value = 'builtin:Default'; emit(nodes['style-preset'], 'change')
  const numeric = await app.copySource()
  assert.equal(nodes.symbolic.checked, false)
  assert.ok(!numeric.includes('// Editable construction inputs'))
  const preview = app.previewMetrics()
  nodes.symbolic.checked = true; emit(nodes.symbolic, 'change')
  assert.equal(nodes.status.textContent, '')
  assert.equal(nodes.download.disabled, false)
  assert.equal(nodes['style-preset'].value, 'builtin:Default')
  assert.deepEqual(app.previewMetrics(), preview)
  const symbolic = await app.copySource()
  assert.match(symbolic, /\/\/ Editable construction inputs/)
  assert.match(symbolic, /clip\(currentpicture, box\(clipMin, clipMax\)\)/)
  app.undo()
  assert.equal(nodes.symbolic.checked, false)
  assert.equal(await app.copySource(), numeric)
  app.undo(true)
  assert.equal(nodes.symbolic.checked, true)
  app.close(); app.reopen()
  assert.equal(nodes.symbolic.checked, true)
  assert.equal(await app.copySource(), symbolic)
})

test('AoPS compatibility switches the math preamble and respects the white label outline setting', async t => {
  const app = previewApp(t, 'A=(0,0)')
  const { aops, outline } = app.asymptoteNodes
  assert.equal(aops.checked, false)
  assert.equal(outline.checked, true)
  assert.match(await app.copySource(), /ifpackageloaded\{unicode-math\}/)

  aops.checked = true; emit(aops, 'change')
  assert.ok(!outline.disabled)
  assert.equal(outline.checked, true)
  const source = await app.copySource()
  assert.doesNotMatch(source, /usepackage\("amsmath"\)|ifpackageloaded\{unicode-math\}/)
  assert.match(source, /usepackage\("contour"\)/)
  assert.match(source, /dotLabel\("\$A\$"/)

  app.undo()
  assert.equal(aops.checked, false)
  assert.equal(outline.checked, true)
  app.undo(true)
  app.asymptoteNodes['style-preset'].value = 'builtin:Default'; emit(app.asymptoteNodes['style-preset'], 'change')
  app.close(); app.reopen()
  assert.equal(aops.checked, true)
  outline.checked = false; emit(outline, 'change')
  const withoutOutline = await app.copySource()
  assert.doesNotMatch(withoutOutline, /texpreamble\(|usepackage\(/)
  assert.match(withoutOutline, /dot\("\$A\$"/)
  aops.checked = false; emit(aops, 'change')
  assert.equal(outline.checked, false)
  assert.match(await app.copySource(), /ifpackageloaded\{unicode-math\}/)
})

test('the toolbar hides in the Asymptote wizard and returns on close and disposal', t => {
  const app = pointApp(t, 'A=(0,0)')
  emit(app.asymptoteToggle, 'click')
  assert.equal(app.toolbar.hidden, true)
  emit(app.asymptoteNodes.close, 'click')
  assert.equal(app.toolbar.hidden, false)
  emit(app.asymptoteToggle, 'click')
  assert.equal(app.toolbar.hidden, true)
  app.dispose()
  assert.equal(app.toolbar.hidden, false)
})

test('export axes start off independently of project axes and restore the project button on close', t => {
  const app = pointApp(t, 'A=(0,0)')
  emit(app.axesToggle, 'click')
  assert.equal(app.axesToggle.attributes['aria-pressed'], 'true')
  emit(app.asymptoteToggle, 'click')
  assert.equal(app.axesToggle.attributes['aria-pressed'], 'false')
  emit(app.asymptoteNodes.close, 'click')
  assert.equal(app.axesToggle.attributes['aria-pressed'], 'true')
})

test('rounded crop fields preserve the precision of unchanged sides', () => {
  const f = fixture()
  emit(f.toggle, 'click')
  f.wizard.setClipBounds({ left: -1.23456789, right: 2.34567891, bottom: -3.45678912, top: 4.56789123 })
  assert.equal(f.nodes['crop-right'].value, '2.346')
  f.set('crop-left', -1)
  assert.deepEqual(f.previews.at(-1).clipBounds, { left: -1, right: 2.34567891, bottom: -3.45678912, top: 4.56789123 })
  f.wizard.dispose()
})

test('large unitsizes bound the preview bitmap without changing the exported size', async t => {
  const app = previewApp(t, 'A=(0,0)')
  app.asymptoteNodes.unitsize.value = '10000'; emit(app.asymptoteNodes.unitsize, 'input')
  app.browser.flush()
  const image = app.calls.findLast(call => call[0] === 'drawImage')
  assert.ok(image[1].width <= 4096 && image[1].height <= 4096)
  assert.match(await app.copySource(), /unitsize\(10000cm\)/)
})

test('dimension unit selectors preserve physical sizes, presets, and concise values across closing', () => {
  const f = fixture()
  emit(f.toggle, 'click')
  f.set('point-scale', 150)
  f.nodes['point-unit'].value = 'mm'; emit(f.nodes['point-unit'], 'change')
  assert.equal(f.nodes['point-scale'].value, '3.175')
  assert.ok(Math.abs(f.previews.at(-1).pointSize.value - 3.175) < 1e-12)
  f.nodes['stroke-unit'].value = 'pt'; emit(f.nodes['stroke-unit'], 'change')
  assert.equal(f.nodes['stroke-scale'].value, '1.506')
  f.set('axis-scale', 175)
  emit(f.nodes.close, 'click'); emit(f.toggle, 'click')
  assert.equal(f.nodes['point-unit'].value, 'mm')
  assert.equal(f.nodes['stroke-unit'].value, 'pt')
  assert.equal(f.nodes['axis-scale'].value, '175')
  f.wizard.dispose()
})

test('empty-space dragging pans the diagram inside a fixed frame and resizing keeps its world center', t => {
  const browser = browserFixture(t), main = canvasFixture()
  main.canvas.ownerDocument = editorFixture().panel.ownerDocument
  const create = main.canvas.ownerDocument.createElement
  main.canvas.ownerDocument.createElement = tag => {
    if (tag !== 'canvas') return create(tag)
    const preview = canvasFixture(); preview.canvas.ownerDocument = main.canvas.ownerDocument; return preview.canvas
  }
  const viewport = createViewport(main.canvas, () => [{ row: 1, equation: { kind: 'point', point: { x: 0, y: 0 } } }])
  const settings = { unitSizeCm: 1, fontSizePt: 10, labelSizes: {}, automatic: false,
    layout: { frame: { left: -3, right: 11, bottom: -7, top: 3 }, center: { x: 0, y: 0 } } }
  viewport.beginAsymptote(settings); browser.flush()
  assert.deepEqual(viewport.asymptoteSettings().layout.frame, { left: -7, right: 7, bottom: -5, top: 5 })
  const frame = structuredClone(viewport.asymptoteSettings().layout.frame)
  const before = viewport.screenPoint({ x: 0, y: 0 }), empty = viewport.screenPoint({ x: 2, y: 2 })
  const pointer = (type, p) => emit(main.canvas, type, { button: 0, pointerId: 1, clientX: p.x, clientY: p.y })
  pointer('pointerdown', empty); pointer('pointermove', { x: empty.x + 25, y: empty.y + 15 }); pointer('pointerup', { x: empty.x + 25, y: empty.y + 15 })
  const after = viewport.screenPoint({ x: 0, y: 0 })
  assert.ok(Math.abs(after.x - before.x - 25) < 1e-10 && Math.abs(after.y - before.y - 15) < 1e-10)
  assert.deepEqual(viewport.asymptoteSettings().layout.frame, frame)
  const center = structuredClone(viewport.asymptoteSettings().layout.center), crop = viewport.asymptoteSettings().clipBounds
  const right = viewport.screenPoint({ x: crop.right, y: center.y })
  pointer('pointerdown', right); pointer('pointermove', { x: right.x + 40, y: right.y }); pointer('pointerup', { x: right.x + 40, y: right.y })
  assert.deepEqual(viewport.asymptoteSettings().layout.center, center)
  assert.ok(Math.abs(viewport.screenPoint({ x: 0, y: 0 }).x - after.x) < 1e-10, 'resizing keeps the diagram centered on paper')
  const beforeCancel = viewport.asymptoteSettings()
  const spot = viewport.screenPoint({ x: center.x + 1, y: center.y + 1 })
  pointer('pointerdown', spot); pointer('pointermove', { x: spot.x + 20, y: spot.y }); pointer('pointercancel', spot)
  assert.deepEqual(viewport.asymptoteSettings(), beforeCancel)
  viewport.dispose()
})

test('wizard preferences and label positions persist after closing, app disposal, and workspace restoration', async t => {
  const values = new Map(), storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }
  const app = previewApp(t, 'A=(0,0)\nB=(2,0)', storage), n = app.asymptoteNodes
  app.labelGesture(app.previewLabels().find(label => label.text === 'A'), -25, 20)
  n.preset.value = 'builtin:Sketch'; emit(n.preset, 'change')
  n['point-unit'].value = 'mm'; emit(n['point-unit'], 'change')
  n['stroke-unit'].value = 'pt'; emit(n['stroke-unit'], 'change')
  n.unitsize.value = '1.25'; emit(n.unitsize, 'input')
  n.axes.checked = true; emit(n.axes, 'change')
  n['axis-scale'].value = '125'; emit(n['axis-scale'], 'input')
  n['arrow-scale'].value = '150'; emit(n['arrow-scale'], 'input')
  n['angle-unit'].value = 'mm'; emit(n['angle-unit'], 'change')
  n['angle-scale'].value = '3'; emit(n['angle-scale'], 'input')
  n['marker-unit'].value = 'bp'; emit(n['marker-unit'], 'change')
  n['marker-scale'].value = '4'; emit(n['marker-scale'], 'input')
  n.grid.checked = true; emit(n.grid, 'change')
  const source = await app.copySource()
  app.close(); app.flush(); app.dispose()
  const saved = decodeWorkspace(storage.getItem('geometryapp.workspace'))
  assert.equal(saved.asymptote.settings.presetId, 'builtin:Sketch')
  assert.ok(saved.asymptote.attributes.byLine.get(1).labelPlacements)
  const restored = pointApp(t, '', storage)
  emit(restored.asymptoteToggle, 'click')
  assert.equal(restored.asymptoteNodes.preset.value, 'builtin:Sketch')
  assert.equal(restored.asymptoteNodes['point-unit'].value, 'mm')
  assert.equal(restored.asymptoteNodes['stroke-unit'].value, 'pt')
  assert.equal(restored.asymptoteNodes['axis-scale'].value, '125')
  assert.equal(restored.asymptoteNodes['arrow-scale'].value, '150')
  assert.equal(restored.asymptoteNodes['angle-scale'].value, '3')
  assert.equal(restored.asymptoteNodes['angle-unit'].value, 'mm')
  assert.equal(restored.asymptoteNodes['marker-scale'].value, '4')
  assert.equal(restored.asymptoteNodes['marker-unit'].value, 'bp')
  app.clipboard.text = ''
  emit(restored.asymptoteNodes.copy, 'click'); await new Promise(resolve => setImmediate(resolve))
  assert.equal(app.clipboard.text, source)
  restored.dispose()
})

test('coordinate clipping and physical image dimensions stay linked while retaining the geometry center', () => {
  const f = fixture()
  emit(f.toggle, 'click'); f.set('unitsize', 1.5)
  f.wizard.setLayout({ frame: { left: -6, right: 6, bottom: -3, top: 3 }, center: { x: 10, y: -4 } },
    { left: 6, right: 14, bottom: -6, top: -2 })
  assert.equal(f.nodes['crop-left'].value, '6')
  assert.equal(f.nodes['crop-right'].value, '14')
  assert.equal(f.nodes['image-width'].value, '12')
  f.set('crop-left', 8)
  assert.equal(f.nodes['image-width'].value, '9')
  assert.deepEqual(f.previews.at(-1).layout.center, { x: 11, y: -4 })
  f.nodes['image-width-unit'].value = 'in'; emit(f.nodes['image-width-unit'], 'change')
  f.set('image-width', 2)
  let current = f.previews.at(-1)
  assert.ok(Math.abs((current.clipBounds.right - current.clipBounds.left) * current.unitSizeCm - 5.08) < 1e-12)
  assert.equal((current.clipBounds.left + current.clipBounds.right) / 2, 11)
  assert.deepEqual(current.layout.center, { x: 11, y: -4 })
  assert.equal(current.layout.frame.left + current.layout.frame.right, 0)
  f.nodes['image-height-unit'].value = 'mm'; emit(f.nodes['image-height-unit'], 'change')
  f.set('image-height', 30)
  current = f.previews.at(-1)
  assert.equal(current.unitSizeCm, 1.5)
  assert.equal(current.clipBounds.bottom, -5); assert.equal(current.clipBounds.top, -3)
  f.nodes['image-height-unit'].value = 'coordinate'; emit(f.nodes['image-height-unit'], 'change')
  assert.equal(f.nodes['image-height'].value, '2')
  f.set('image-height', 4)
  assert.equal(f.previews.at(-1).clipBounds.bottom, -6); assert.equal(f.previews.at(-1).clipBounds.top, -2)
  f.set('image-width', '')
  assert.equal(f.nodes.copy.disabled, true)
  f.set('font', 12); assert.equal(f.nodes.copy.disabled, true)
  f.set('image-width', 3); assert.equal(f.nodes.copy.disabled, false)
  f.wizard.dispose()
})

test('Asymptote presets apply output dimensions and typography while preserving wizard scale and Canvas appearance', t => {
  updateSettings(defaultSettings()); t.after(() => updateSettings(defaultSettings()))
  const settings = defaultSettings()
  const defaults = structuredClone(settings.asymptote)
  Object.assign(defaults, { width: { value: 120, unit: 'mm' }, height: { value: 3, unit: 'in' } })
  defaults.style.fontSizePt = 7
  settings.customAsymptotePresets.push({ id: 'custom:print', name: 'Print', defaults })
  assert.ok(updateSettings(settings))
  const f = fixture(); emit(f.toggle, 'click')
  assert.equal(f.nodes['style-preset'].value, 'builtin:Default')
  assert.deepEqual(f.nodes['style-preset'].children.map(entry => entry.textContent), ['Custom', 'Default', 'Print'])
  const initial = f.wizard.snapshot()
  f.set('font', 19); f.set('unitsize', 2)
  f.nodes.preset.value = 'builtin:Classic'; emit(f.nodes.preset, 'change')
  const clip = structuredClone(f.previews.at(-1).clipBounds)
  f.nodes['style-preset'].value = 'custom:print'; emit(f.nodes['style-preset'], 'change')
  const printed = f.previews.at(-1)
  assert.equal(printed.fontSizePt, 7)
  assert.equal(printed.unitSizeCm, 2)
  assert.ok(Math.abs((printed.clipBounds.right - printed.clipBounds.left) * 2 - 12) < 1e-10)
  assert.ok(Math.abs((printed.clipBounds.top - printed.clipBounds.bottom) * 2 - 7.62) < 1e-10)
  assert.equal(printed.clipBounds.left + printed.clipBounds.right, clip.left + clip.right)
  assert.deepEqual(printed.appearance, appearancePresets.Classic)
  assert.equal(f.nodes.preset.value, 'builtin:Classic')
  assert.equal(f.nodes['style-preset'].value, 'custom:print')
  assert.deepEqual(settings.appearance, defaultSettings().appearance)
  f.nodes.preset.value = 'builtin:Olympiad'; emit(f.nodes.preset, 'change')
  assert.equal(f.nodes['style-preset'].value, 'custom:print')
  f.set('unitsize', 3)
  assert.equal(f.nodes['style-preset'].value, 'custom:print')
  assert.equal(f.nodes.font.value, '7')
  f.wizard.restore(initial)
  assert.equal(f.nodes['style-preset'].value, 'builtin:Default')
  assert.equal(f.nodes.font.value, '8')
  f.wizard.dispose()
})

test('preset selection is one undo step and restores invalid fields and label overrides', async t => {
  const app = previewApp(t, 'A=(0,0)')
  const nodes = app.asymptoteNodes
  nodes.labels.children[0].children[1].value = '22'; emit(nodes.labels.children[0].children[1], 'input')
  const before = await app.copySource()
  nodes.font.value = ''; emit(nodes.font, 'input')
  nodes['style-preset'].value = 'builtin:Default'; emit(nodes['style-preset'], 'change')
  assert.equal(nodes.font.value, '8'); assert.equal(nodes.copy.disabled, false)
  assert.equal(nodes.labels.children[0].children[1].value, '8')
  app.undo()
  assert.equal(await app.copySource(), before)
  assert.equal(nodes.labels.children[0].children[1].value, '22')
  app.undo(true)
  assert.equal(nodes['style-preset'].value, 'builtin:Default')
  assert.equal(nodes.font.value, '8')
})

test('deleted library presets leave saved wizard styling intact and reopen as custom or saved appearance', t => {
  updateSettings(defaultSettings()); t.after(() => updateSettings(defaultSettings()))
  const settings = defaultSettings(), defaults = structuredClone(settings.asymptote)
  defaults.style.fontSizePt = 7
  settings.customAsymptotePresets.push({ id: 'custom:print', name: 'Print', defaults })
  settings.customPresets.push({ id: 'custom:canvas', name: 'Export colors', appearance: { ...appearancePresets.Color } })
  assert.ok(updateSettings(settings))
  const f = fixture(); emit(f.toggle, 'click')
  f.nodes['style-preset'].value = 'custom:print'; emit(f.nodes['style-preset'], 'change')
  f.nodes.preset.value = 'custom:canvas'; emit(f.nodes.preset, 'change')
  f.wizard.setLayout({ frame: { left: -7, right: 7, bottom: -5, top: 5 }, center: { x: 0, y: 0 } }, f.previews.at(-1).clipBounds)
  const before = f.wizard.snapshot().settings
  assert.ok(updateSettings(defaultSettings()))
  emit(f.nodes.close, 'click'); emit(f.toggle, 'click')
  const restored = f.wizard.snapshot().settings
  assert.equal(f.nodes['style-preset'].value, '')
  assert.equal(f.nodes.preset.value, 'saved:appearance')
  assert.equal(restored.fontSizePt, 7)
  assert.deepEqual(restored.appearance, before.appearance)
  assert.deepEqual(restored.clipBounds, before.clipBounds)
  assert.equal(restored.unitSizeCm, before.unitSizeCm)
  f.wizard.dispose()
})

test('wizard font changes scale dragged offsets and preserve placement through undo and reopening', t => {
  const app = previewApp(t, 'A=(0,0)')
  const label = () => app.previewLabels().find(label => label.text === 'A')
  const initial = label()
  app.asymptoteNodes.font.value = '21'; emit(app.asymptoteNodes.font, 'input')
  const large = label()
  // This fixture uses a 14px font at 10.5pt and a frame centered at (400,300).
  assert.ok(Math.abs(large.x - 400 - 2 * (initial.x - 400)) < 1e-10)
  assert.ok(Math.abs(large.y - 300 - 2 * (initial.y - 300)) < 1e-10)
  app.labelGesture(large, -30, 20)
  const dragged = label()
  assert.ok(Math.abs(dragged.x - large.x + 30) < 1e-10)
  assert.ok(Math.abs(dragged.y - large.y - 20) < 1e-10)
  app.asymptoteNodes.font.value = '10.5'; emit(app.asymptoteNodes.font, 'input')
  const small = label()
  assert.ok(Math.abs(small.x - 400 - (dragged.x - 400) / 2) < 1e-10)
  assert.ok(Math.abs(small.y - 300 - (dragged.y - 300) / 2) < 1e-10)
  app.undo()
  assert.deepEqual(label(), dragged)
  app.close(); app.reopen()
  assert.deepEqual(label(), dragged)
})

for (const [horizontal, vertical] of [[0, 0], [0.5, 0], [1, 0], [0, 0.5], [1, 0.5], [0, 1], [0.5, 1], [1, 1]]) {
  test(`crop handle (${horizontal}, ${vertical}) follows pointer movement at full speed while staying centered`, t => {
    const app = previewApp(t, 'A=(0,0)')
    const before = app.previewMetrics(), scale = before.paper[2] / 21.59
    const dx = horizontal === 0.5 ? 0 : horizontal === 0 ? 0.5 : -0.5
    const dy = vertical === 0.5 ? 0 : vertical === 0 ? -0.5 : 0.5
    app.resizeFrame(horizontal, vertical, dx, dy)
    const after = app.previewMetrics()
    const handle = metrics => [metrics.diagram[0] + metrics.diagramWidth * horizontal,
      metrics.diagram[1] + metrics.diagramHeight * vertical]
    const first = handle(before), last = handle(after)
    assert.ok(Math.abs(last[0] - first[0] - dx * scale) < 1e-8)
    assert.ok(Math.abs(last[1] - first[1] + dy * scale) < 1e-8)
    assert.ok(Math.abs(after.diagram[0] + after.diagramWidth / 2 - before.diagram[0] - before.diagramWidth / 2) < 1e-8)
    assert.ok(Math.abs(after.diagram[1] + after.diagramHeight / 2 - before.diagram[1] - before.diagramHeight / 2) < 1e-8)
  })
}
