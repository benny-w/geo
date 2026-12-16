/* Refresh restores source, internal inputs, appearance, branch history, and view. */
import assert from 'node:assert/strict'
import { assertEditorSource } from './helpers/editor-fixture.mjs'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { attributeApp, pointApp, emit, browserFixture } from './helpers/app-fixture.mjs'

const { createWorkspaceStorage } = await import(moduleUrl('src/workspace-storage.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { createAttributeStore } = await import(moduleUrl('src/presentation/attribute-store.ts'))
const { emptyWorkspace } = await import(moduleUrl('src/project-storage.ts'))
const { encodeWorkspace, decodeWorkspace } = await import(moduleUrl('src/workspace-storage.ts'))

test('project renaming filters preserve an empty selection and fall back when missing or invalid', () => {
  const state = emptyWorkspace()
  assert.deepEqual(decodeWorkspace(encodeWorkspace({ ...state, renamingFilters: [] })).renamingFilters, [])
  assert.equal(decodeWorkspace(encodeWorkspace(state)).renamingFilters, undefined)
  assert.equal(decodeWorkspace(encodeWorkspace({ ...state, renamingFilters: ['invalid'] })).renamingFilters, undefined)
})

test('workspace equality marks round-trip all styles and reject invalid counts and sizes', () => {
  const state = emptyWorkspace()
  for (const markerStyle of ['none', 'ticks', 'slashes', 'crosses', 'arcs']) {
    const saved = { hidden: false, color: '#333333', markerStyle, markerCount: 4, markerSize: 24 }
    state.attributes.byLine = new Map([[1, saved]])
    assert.deepEqual(decodeWorkspace(encodeWorkspace(state)).attributes.byLine.get(1), saved)
  }
  const encoded = encodeWorkspace(state)
  for (const [key, value] of [['markerStyle', 'invalid'], ['markerStyle', null], ['markerCount', 0],
    ['markerCount', 5], ['markerCount', 1.5], ['markerCount', '2'], ['markerSize', 3], ['markerSize', 25], ['markerSize', null]]) {
    const invalid = JSON.parse(encoded)
    invalid.attributes.byLine[0][1][key] = value
    assert.throws(() => decodeWorkspace(JSON.stringify(invalid)))
  }
})

test('workspace texture validation rejects malformed styles and filters invalid recent colors', () => {
  const state = emptyWorkspace()
  const attributes = { hidden: false, color: '#333333', lineStyle: 'dashed', fillStyle: 'striped', opacity: 0.4 }
  state.attributes.byLine = new Map([[1, attributes]])
  const encoded = encodeWorkspace({ ...state, recentColors: ['#123abc', 'bad', '#abcdef'] })
  assert.deepEqual(decodeWorkspace(encoded).recentColors, ['#123abc', '#abcdef'])
  assert.equal(decodeWorkspace(encoded).attributes.byLine.get(1).lineStyle, 'dashed')
  for (const fillStyle of ['none', 'solid', 'striped', 'dotted', 'crosshatched']) {
    const valid = JSON.parse(encoded)
    Object.assign(valid.attributes.byLine[0][1], { fillStyle, fillColor: '#ff8800' })
    assert.equal(decodeWorkspace(JSON.stringify(valid)).attributes.byLine.get(1).fillStyle, fillStyle)
    assert.equal(decodeWorkspace(JSON.stringify(valid)).attributes.byLine.get(1).fillColor, '#ff8800')
  }
  for (const fillColor of ['none', 'boundary', '#3565b0']) {
    const valid = JSON.parse(encoded)
    Object.assign(valid.attributes.byLine[0][1], { fillStyle: 'dotted', fillColor })
    assert.equal(decodeWorkspace(JSON.stringify(valid)).attributes.byLine.get(1).fillColor, fillColor)
  }
  for (const [property, value] of [['lineStyle', 'dots'], ['lineStyle', null], ['fillStyle', 'gradient'], ['fillStyle', false],
    ['fillColor', '#fff'], ['fillColor', 'invalid'], ['fillColor', null]]) {
    const invalid = JSON.parse(encoded)
    invalid.attributes.byLine[0][1][property] = value
    assert.throws(() => decodeWorkspace(JSON.stringify(invalid)))
  }
})

test('saved label positioning accepts automatic and fixed modes and rejects unknown modes', () => {
  for (const labelPosition of [undefined, 'automatic', 'fixed', 'elsewhere', null, 1]) {
    const state = emptyWorkspace()
    state.attributes.byLine = new Map([[1, { hidden: false, color: '#333333', labelPosition }]])
    const encoded = encodeWorkspace(state)
    if (labelPosition === undefined || labelPosition === 'automatic' || labelPosition === 'fixed') {
      assert.equal(decodeWorkspace(encoded).attributes.byLine.get(1).labelPosition, labelPosition)
    } else assert.throws(() => decodeWorkspace(encoded))
  }
})

test('project sessions save and restore independent inputs and history without overwriting legacy storage', t => {
  const legacy = memoryStorage()
  legacy.setItem('geometryapp.workspace', 'untouched')
  let saved
  let app = pointApp(t, 'ignored', legacy, {
    initial: emptyWorkspace(), save(state) { saved = state },
  })
  assertEditorSource(app.input, '')
  app.edit('A=Point()')
  app.drag(500, 620, 260)
  app.flush()
  assert.equal(saved.document.named.get('A').x, 2)
  assert.equal(legacy.getItem('geometryapp.workspace'), 'untouched')
  app.dispose()
  const initial = saved
  app = pointApp(t, '', legacy, { initial, save(state) { saved = state } })
  assertEditorSource(app.input, 'A=Point()')
  assert.deepEqual(app.dots(), [[520, 240]])
  app.undo()
  assert.deepEqual(app.dots(), [[400, 300]])
  app.dispose()
  app = pointApp(t, '', legacy, { initial: emptyWorkspace(), save() {} })
  assertEditorSource(app.input, '')
  assert.deepEqual(app.dots(), [])
  app.dispose()
})

function memoryStorage() {
  const entries = new Map()
  return {
    entries,
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
  }
}

test('saved label placements require finite offsets and valid curve parameters', t => {
  const browser = browserFixture(t)
  browser.window.localStorage = memoryStorage()
  const document = createDocument('c=Circle((0,0),2)')
  const attributes = createAttributeStore()
  attributes.resolve([{ row: 1, name: 'c', kind: 'curve' }])
  const placement = { offset: { x: 30, y: -40 }, parameter: { kind: 'conic', value: Math.PI / 4 } }
  attributes.update(1, { ...attributes.rows.get(1), labelPlacements: { '': placement } })
  const state = { document: document.snapshot(), attributes: attributes.snapshot(),
    view: { center: { x: 0, y: 0 }, scale: 60 }, sliderPositions: new Map(), axesVisible: true }
  const storage = createWorkspaceStorage(() => state)
  emit(browser.window, 'pagehide')
  const raw = browser.window.localStorage.getItem('geometryapp.workspace')
  assert.deepEqual(storage.load().attributes, state.attributes)
  for (const placements of [null, [], { '': null }, { '': { offset: { x: null, y: 3 } } },
    { '': { ...placement, parameter: { kind: 'bad', value: 0 } } },
    { '': { ...placement, parameter: { kind: 'crossing', value: 0 } } }]) {
    const invalid = JSON.parse(raw)
    invalid.attributes.named[0][1].labelPlacements = placements
    browser.window.localStorage.setItem('geometryapp.workspace', JSON.stringify(invalid))
    assert.equal(storage.load(), undefined)
  }
  storage.dispose()
})

test('saved angle display accepts both modes and rejects malformed values', t => {
  const browser = browserFixture(t)
  browser.window.localStorage = memoryStorage()
  const document = createDocument('a=Angle((1,0),(0,0),(0,-1))')
  const attributes = createAttributeStore()
  attributes.resolve([{ row: 1, name: 'a', kind: 'angle' }])
  attributes.update(1, { ...attributes.rows.get(1), angleDisplay: 'directional' })
  const state = { document: document.snapshot(), attributes: attributes.snapshot(),
    view: { center: { x: 0, y: 0 }, scale: 60 }, sliderPositions: new Map() }
  const storage = createWorkspaceStorage(() => state)
  emit(browser.window, 'pagehide')
  const raw = browser.window.localStorage.getItem('geometryapp.workspace')
  assert.deepEqual(storage.load().attributes, state.attributes)
  for (const mode of ['smaller', 'directional', null, false, 'invalid', 360]) {
    const saved = JSON.parse(raw)
    saved.attributes.named[0][1].angleDisplay = mode
    browser.window.localStorage.setItem('geometryapp.workspace', JSON.stringify(saved))
    assert.equal(!!storage.load(), mode === 'smaller' || mode === 'directional')
  }
  storage.dispose()
})

test('saved line extents reject malformed modes, arrows, and extensions without blocking startup', t => {
  const browser = browserFixture(t)
  browser.window.localStorage = memoryStorage()
  const document = createDocument('g=Graph("y=0")')
  const attributes = createAttributeStore()
  attributes.resolve([{ row: 1, name: 'g', kind: 'curve', line: true }])
  attributes.update(1, { ...attributes.rows.get(1), lineExtent: { mode: 'outermost', arrows: false, endExtension: 4 } })
  const state = { document: document.snapshot(), attributes: attributes.snapshot(),
    view: { center: { x: 0, y: 0 }, scale: 60 }, sliderPositions: new Map() }
  const storage = createWorkspaceStorage(() => state)
  emit(browser.window, 'pagehide')
  const raw = browser.window.localStorage.getItem('geometryapp.workspace')
  assert.deepEqual(storage.load().attributes, state.attributes)
  for (const extent of [null, { mode: 'bad' }, { mode: 'outermost', arrows: 'false' },
    { mode: 'outermost', startExtension: -1 }, { mode: 'outermost', endExtension: '4' }]) {
    const invalid = JSON.parse(raw)
    invalid.attributes.named[0][1].lineExtent = extent
    browser.window.localStorage.setItem('geometryapp.workspace', JSON.stringify(invalid))
    assert.equal(storage.load(), undefined)
  }
  storage.dispose()
})

test('legacy line extents migrate in project attributes, undo history, and export preferences', () => {
  const state = emptyWorkspace()
  const style = { hidden: false, color: '#333333', overrides: ['lineExtent'] }
  const before = { ...style, lineExtent: { mode: 'screen', from: 'name:A', to: 'name:B' } }
  const after = { ...style, lineExtent: { mode: 'points', from: 'row:2', to: 'name:B', arrows: false, endExtension: 3 } }
  const attributes = (value) => ({ named: new Map([['line:g', value]]), byLine: new Map([[1, value]]) })
  const current = { ...state, attributes: attributes(after) }
  const restored = decodeWorkspace(encodeWorkspace({ ...current,
    history: { entries: [{ ...state, attributes: attributes(before) }, current], index: 1 },
    asymptote: { settings: { unitSizeCm: 1, fontSizePt: 12, automatic: false, labelSizes: {} }, attributes: attributes(after) },
  }))
  const migrated = { mode: 'outermost', arrows: false, endExtension: 3 }
  for (const snapshot of [restored, restored.history.entries[1], restored.asymptote]) {
    assert.deepEqual(snapshot.attributes.byLine.get(1).lineExtent, migrated)
    assert.deepEqual(snapshot.attributes.named.get('line:g').lineExtent, migrated)
  }
  assert.deepEqual(restored.history.entries[0].attributes.byLine.get(1).lineExtent, { mode: 'screen' })
  assert.equal(encodeWorkspace(restored).includes('"mode":"points"'), false)
})

test('refresh restores exact code, full-precision points, constrained parameters, sliders, appearance, and view', t => {
  const storage = memoryStorage()
  const source = 'A=Point()\nc=Circle((0,0),1)\nP=Point(c)\nt=Slider(0,5,0.1)\nB=(t+3,A.y)\nGraph("x+y=2")\nmissing(\n'
  const app = attributeApp(t, source, storage)
  app.drag(500, 627, 253)
  app.drag(560, 500, 260)
  const thumb = app.sliderLayer.children[0].children[1]
  emit(thumb, 'keydown', { key: 'ArrowRight' })
  app.open(1)
  app.color(3)
  app.set('label', 'Saved point', 'input')
  app.open(2)
  app.set('visible', false)
  const widget = app.sliderLayer.children[0]
  emit(widget, 'pointerdown', { button: 0, pointerId: 2, clientX: 140, clientY: 45 })
  emit(widget, 'pointermove', { pointerId: 2, clientX: 270, clientY: 135 })
  emit(widget, 'pointerup', { pointerId: 2 })
  const position = [widget.style.left, widget.style.top]
  app.drag(800, 850, 340)
  emit(app.canvas, 'wheel', { clientX: 610, clientY: 240, deltaY: -220, deltaMode: 0 })
  const dots = app.dots()
  const errors = app.errors.textContent
  const labels = app.elements['.editor-result-lines'].children.map(row => row.textContent)
  // pagehide flushes the debounce even when refresh immediately follows an edit.
  emit(app.browser.window, 'pagehide')
  assert.equal(storage.entries.size, 1)
  app.dispose()

  const restored = attributeApp(t, '', storage)
  assertEditorSource(restored.input, source)
  assert.deepEqual(restored.dots(), dots)
  assert.equal(restored.errors.textContent, errors)
  assert.deepEqual(restored.elements['.editor-result-lines'].children.map(row => row.textContent), labels)
  assert.equal(restored.button(2).attributes['aria-pressed'], 'false')
  assert.equal(restored.sliderLayer.children[0].children[1].attributes['aria-valuenow'], '0.1')
  assert.deepEqual([restored.sliderLayer.children[0].style.left, restored.sliderLayer.children[0].style.top], position)
  restored.open(1)
  assert.equal(restored.field('label').value, 'Saved point')
  assert.equal(restored.field('colors').children[3].attributes['aria-pressed'], 'true')
  // Subsequent curve edits still use the restored angle rather than reprojecting.
  restored.edit(source.replace('Circle((0,0),1)', 'Circle((0,0),2)'))
  restored.undo()
  assert.deepEqual(restored.dots(), dots)
  restored.dispose()
})

test('autosave follows edits, undo/redo, canceled drags, and an intentionally empty editor', t => {
  const storage = memoryStorage()
  let app = pointApp(t, 'A=Point()', storage)
  app.drag(500, 560)
  app.drag(560, 620, 320, 'pointercancel')
  app.edit('A=Point()\nB=A')
  app.undo()
  emit(app.browser.window, 'pagehide')
  app.dispose()
  app = pointApp(t, '', storage)
  assertEditorSource(app.input, 'A=Point()')
  assert.deepEqual(app.dots(), [[460, 300]])
  app.edit('A=Point()\nB=A')
  app.undo()
  app.undo(true)
  app.dispose()
  app = pointApp(t, '', storage)
  assertEditorSource(app.input, 'A=Point()\nB=A')
  assert.deepEqual(app.dots(), [[460, 300], [460, 300]])
  app.edit('')
  app.dispose()
  app = pointApp(t, 'A=(9,9)', storage)
  assertEditorSource(app.input, '')
  assert.deepEqual(app.dots(), [])
})

test('saved snapshots preserve dormant input caches and intersection/tangent branch history', t => {
  const browser = browserFixture(t)
  browser.window.localStorage = memoryStorage()
  const document = createDocument('A=Point()\nPoint()\ns=Slider(0,5)\nc=Circle((0,0),2)\ng=Line((-3,1),(3,1))\nX=Intersect(g,c)\nT=Tangent((4,0),c)')
  document.beginPointMove(1).move({ x: 1 / 7, y: -Math.PI })
  document.beginPointMove(2).move({ x: 2 / 7, y: Math.E })
  document.beginSliderMove(3).move(3)
  document.updateSource(document.source.replace('A=Point()', 'A=bad('))
  const state = { document: document.snapshot(), attributes: createAttributeStore().snapshot(),
    view: { center: { x: 2, y: 3 }, scale: 75 }, axesVisible: true, sliderPositions: new Map() }
  const storage = createWorkspaceStorage(() => state)
  storage.schedule()
  emit(browser.window, 'pagehide')
  assert.deepEqual(storage.load(), state)
  const restored = createDocument()
  restored.restore(storage.load().document)
  restored.updateSource(restored.source.replace('A=bad(', 'A=Point()') + '\nu=Slider(0,5)')
  assert.deepEqual(restored.result.variables.get('A').point, { x: 1 / 7, y: -Math.PI })
  assert.equal(restored.result.variables.get('s').value, 3)
  assert.equal(new Set(restored.sliders.map(slider => slider.id)).size, 2)
  storage.dispose()
})

test('malformed or unsupported saved workspaces and blocked storage do not prevent editing', t => {
  for (const raw of ['{', 'null', '{"version":2}', '{"version":1,"document":{}}']) {
    const storage = memoryStorage()
    storage.setItem('geometryapp.workspace', raw)
    const app = pointApp(t, 'A=(1,0)', storage)
    assert.deepEqual(app.dots(), [[460, 300]])
    app.edit('A=(2,0)')
    app.dispose()
  }
  const storage = { getItem() { throw new Error('Blocked') }, setItem() { throw new Error('Full') } }
  const app = pointApp(t, 'A=(1,0)', storage)
  app.edit('A=(2,0)')
  emit(app.browser.window, 'pagehide')
  assert.deepEqual(app.dots(), [[520, 300]])
  app.dispose()
})

test('autosave writes after the debounce and detaches its pagehide handler on disposal', async t => {
  const app = pointApp(t, '', memoryStorage())
  const storage = app.browser.window.localStorage
  app.edit('A=(2,3)')
  await new Promise(resolve => setTimeout(resolve, 250))
  assert.equal(JSON.parse(storage.getItem('geometryapp.workspace')).document.source, 'A=(2,3)\n')
  app.edit('A=(4,5)')
  app.dispose()
  const saved = storage.getItem('geometryapp.workspace')
  app.edit('A=(8,9)')
  emit(app.browser.window, 'pagehide')
  await new Promise(resolve => setTimeout(resolve, 250))
  assert.equal(storage.getItem('geometryapp.workspace'), saved)
})

test('version 1 workspaces remain readable with axes visible and fresh history', t => {
  const browser=browserFixture(t)
  browser.window.localStorage=memoryStorage()
  const doc=createDocument('A=(1,2)')
  const state={document:doc.snapshot(),attributes:createAttributeStore().snapshot(),
    view:{center:{x:2,y:3},scale:75},axesVisible:false,sliderPositions:new Map()}
  const storage=createWorkspaceStorage(()=>state)
  emit(browser.window,'pagehide')
  const raw=JSON.parse(browser.window.localStorage.getItem('geometryapp.workspace'))
  raw.version=1
  delete raw.axesVisible
  delete raw.history
  browser.window.localStorage.setItem('geometryapp.workspace',JSON.stringify(raw))
  const restored=storage.load()
  assert.equal(restored.document.source,'A=(1,2)')
  assert.deepEqual(restored.view,state.view)
  assert.equal(restored.axesVisible,true)
  assert.equal(restored.history,undefined)
  storage.dispose()
})

test('malformed saved history is ignored while current geometry, view, and axes still restore', t => {
  const browser=browserFixture(t)
  browser.window.localStorage=memoryStorage()
  const doc=createDocument('A=(1,2)')
  const current={document:doc.snapshot(),attributes:createAttributeStore().snapshot(),
    view:{center:{x:2,y:3},scale:75},axesVisible:false}
  const storage=createWorkspaceStorage(()=>({...current,sliderPositions:new Map(),history:{entries:[current],index:0}}))
  emit(browser.window,'pagehide')
  const valid=JSON.parse(browser.window.localStorage.getItem('geometryapp.workspace'))
  for(const bad of [null,{entries:[],index:0},{entries:valid.history.entries,index:-1},
    {entries:valid.history.entries,index:99},{entries:[{}],index:0},
    {entries:[{...valid.history.entries[0],view:{center:{x:0,y:0},scale:100}}],index:0},
    {entries:Array(22).fill(valid.history.entries[0]),index:0}]) {
    browser.window.localStorage.setItem('geometryapp.workspace',JSON.stringify({...valid,history:bad}))
    const restored=storage.load()
    assert.equal(restored.document.source,'A=(1,2)')
    assert.deepEqual(restored.view,current.view)
    assert.equal(restored.axesVisible,false)
    assert.equal(restored.history,undefined)
  }
  storage.dispose()
})

test('storage quota fallback reduces recent history before discarding it', t => {
  const browser=browserFixture(t)
  const doc=createDocument('A=(1,2)')
  const current={document:doc.snapshot(),attributes:createAttributeStore().snapshot(),
    view:{center:{x:0,y:0},scale:60},axesVisible:true}
  const attempts=[], stored=new Map()
  browser.window.localStorage={getItem:key=>stored.get(key)??null,setItem(key,value){
    const state=JSON.parse(value)
    attempts.push(state.history?.entries.length??0)
    if((state.history?.entries.length??0)>5)throw new Error('Quota exceeded')
    stored.set(key,value)
  }}
  const entries=Array.from({length:21},(_,i)=>({...current,view:{center:{x:i,y:0},scale:60}}))
  entries[20]=current
  const storage=createWorkspaceStorage(()=>({...current,sliderPositions:new Map(),history:{entries,index:20}}))
  emit(browser.window,'pagehide')
  assert.deepEqual(attempts,[21,5])
  assert.equal(storage.load().history.entries.length,5)
  assert.equal(storage.load().document.source,'A=(1,2)')
  storage.dispose()
})

test('line label position modes validate in saved workspaces', () => {
  for (const lineLabelPosition of [undefined, 'screen', 'parameter', 'fixed', null, 1]) {
    const state = emptyWorkspace()
    state.attributes.byLine = new Map([[1, { hidden: false, color: '#333333', lineLabelPosition }]])
    const encoded = encodeWorkspace(state)
    if (lineLabelPosition === undefined || lineLabelPosition === 'screen' || lineLabelPosition === 'parameter') {
      assert.equal(decodeWorkspace(encoded).attributes.byLine.get(1).lineLabelPosition, lineLabelPosition)
    } else assert.throws(() => decodeWorkspace(encoded))
  }
})

test('background saves preserve unfinished tools while storing only the committed construction state', t => {
 let saved
 const app=pointApp(t,'',undefined,{initial:emptyWorkspace(),save(state){saved=state}})
 emit(app.tools.line,'click')
 app.pointer('pointerdown',500);app.pointer('pointerup',500)
 assert.match(app.input.value,/A =/)
 app.flush()
 assert.equal(saved.document.source,'')
 assert.equal(saved.history.entries[saved.history.index].document.source,'')
 assert.equal(app.commandFields.step.textContent,'Step 2')
 app.pointer('pointerdown',620);app.pointer('pointerup',620)
 app.flush()
 assert.match(saved.document.source,/Line\(A, B\)/)
 app.undo();assertEditorSource(app.input,'')
})

test('view rotation round-trips and rejects invalid saved angles', () => {
  const state = emptyWorkspace()
  state.view.rotation = Math.PI / 3
  const encoded = encodeWorkspace(state)
  assert.equal(decodeWorkspace(encoded).view.rotation, Math.PI / 3)
  for (const rotation of ['90', null, {}]) {
    const invalid = JSON.parse(encoded)
    invalid.view.rotation = rotation
    assert.throws(() => decodeWorkspace(JSON.stringify(invalid)))
  }
})
