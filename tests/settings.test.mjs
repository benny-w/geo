/* Preference validation, language policies, point memory, and canvas integration. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { browserFixture, emit, pointApp } from './helpers/app-fixture.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'
const { appearancePresets, defaultSettings, updateSettings, getSettings, validateSettings, saveSettings, loadSettings, settingsStorageKey } = await import(moduleUrl('src/settings/model.ts'))
const { normalizeShortcut, shortcutForEvent } = await import(moduleUrl('src/settings/shortcuts.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { createToolbar } = await import(moduleUrl('src/ui/toolbar/index.ts'))
const { pointPlacement } = await import(moduleUrl('src/canvas/point-placement.ts'))
const { toScreen } = await import(moduleUrl('src/canvas/view.ts'))

function preferences(t) { t.after(() => updateSettings(defaultSettings())); return defaultSettings() }

test('settings round-trip and reject corrupt data without changing active preferences', t => {
 const next = preferences(t)
 next.appearance.pointStyle = 'ring'; next.aliases = { Pt: 'Point' }; next.shortcuts.push({ keys: 'Alt+x', tool: 'line' })
 next.canvas.returnToSelect = true
 next.editor.shadeAnnotations = true
 assert.equal(updateSettings(next), true)
 let data
 const storage = { setItem(key, text) { assert.equal(key, settingsStorageKey); data = text }, getItem() { return data } }
 assert.equal(saveSettings(storage), true)
 updateSettings(defaultSettings()); loadSettings(storage)
 assert.deepEqual(getSettings(), next)
 for (const corrupt of [null, {}, { ...next, appearance: { ...next.appearance, thickness: NaN } },
   { ...next, aliases: { Line: 'Point' } }, { ...next, aliases: { hi: 'unknown' } },
   { ...next, editor: { ...next.editor, shadeAnnotations: 'yes' } },
   { ...next, shortcuts: [...next.shortcuts, next.shortcuts[0]] }]) assert.equal(validateSettings(corrupt), undefined)
 data = '{broken'; loadSettings(storage); assert.deepEqual(getSettings(), next)
 assert.equal(saveSettings({ setItem() { throw Error('blocked') } }), false)
})

test('the Enter rename default migrates saved defaults without overriding custom shortcuts', () => {
 const settings = defaultSettings()
 assert.equal(settings.shortcuts.find(item => item.tool === 'action:rename').keys, 'Enter')
 settings.shortcuts.find(item => item.tool === 'action:rename').keys = 'f2'
 assert.equal(validateSettings(settings).shortcuts.find(item => item.tool === 'action:rename').keys, 'Enter')
 settings.shortcuts.push({ keys: 'o', tool: 'point' })
 assert.deepEqual(validateSettings(settings).shortcuts, settings.shortcuts)
 settings.shortcuts.pop()
 settings.shortcuts.find(item => item.tool === 'action:rename').keys = 'Alt+j'
 assert.deepEqual(validateSettings(settings).shortcuts, settings.shortcuts)
})

test('older settings default to persistent construction modes and reject invalid completion preferences', () => {
 const old = defaultSettings()
 delete old.canvas.returnToSelect
 assert.equal(validateSettings(old).canvas.returnToSelect, false)
 old.canvas.returnToSelect = 'yes'
 assert.equal(validateSettings(old), undefined)
})

test('older editor settings keep uniform annotations', () => {
 const old = defaultSettings()
 delete old.editor.shadeAnnotations
 assert.equal(validateSettings(old).editor.shadeAnnotations, false)
})

test('aliases preserve editable constructors, graph parsing, restrictions, and row-local failures', t => {
 const next = preferences(t); next.aliases = { Pt: 'Point', G: 'Graph', R: 'Restrict', S: 'Slider', Ln: 'Line' }; updateSettings(next)
 const document = createDocument('A=Pt()\ns=S(0,5,1)\nc=G("x^2+y^2=1")\nB=Pt(c)\nR(A,A.x==2)\ng=Ln(A,B)\nunknown()\n(9,8)')
 assert.deepEqual(document.result.errors.map(e => e.row), [7])
 assert.equal(document.result.editablePoints.has(1), true)
 assert.equal(document.result.editablePoints.has(4), true)
 assert.equal(document.result.sliders.length, 1)
 assert.equal(document.result.restrictedPoints.has(1), true)
 assert.ok(Math.abs(document.result.variables.get('A').point.x - 2) < 1e-6)
 assert.equal(runProgram('Pt=3\n(1,2)').errors[0].row, 1)
 const move = document.beginPointMove(4); assert.ok(move); assert.equal(move.constrained, true)
})

test('bracket preview and incomplete restriction enforcement can be configured separately', t => {
 const next = preferences(t)
 next.editor.requireClosedRestrict = false; updateSettings(next)
 let document = createDocument('P=(2,0)\nRestrict(P,P.x==0')
 assert.deepEqual(document.result.errors, [])
 assert.ok(Math.abs(document.result.variables.get('P').point.x) < 1e-6)
 next.editor.bracketPreview = false; updateSettings(next)
 document = createDocument('P=(2,0)\nRestrict(P,P.x==0\nQ=(3,4')
 assert.deepEqual(document.result.errors.map(e => e.row), [2,3])
 assert.deepEqual(document.result.variables.get('P').point, { x: 2, y: 0 })
})

test('memory settings discard dormant inputs while retaining active point precision', () => {
 for (const remember of [true, false]) {
  const options = { deletedNames: remember, lineHistory: remember, renameReferences: true }
  const document = createDocument('P=Point()', () => options)
  document.beginPointMove(1).move({ x: 1.234567891, y: 4.56789123 })
  document.updateSource('P=Point()\n4')
  assert.equal(document.result.variables.get('P').point.x, 1.234567891)
  document.updateSource('P=Poi\n4')
  document.updateSource('P=Point()\n4')
  assert.equal(document.result.variables.get('P').point.x, remember ? 1.234567891 : 0)
  document.beginPointMove(1).move({ x: 7, y: 9 })
  document.deleteRows(new Set([1])); document.updateSource('P=Point()')
  assert.equal(document.result.variables.get('P').point.x, remember ? 7 : 0)
 }
})

test('rename preference leaves references literal when disabled', () => {
 const document = createDocument('A=(0,0)\nB=A', () => ({ deletedNames: true, lineHistory: true, renameReferences: false }))
 document.updateSource('C=(0,0)\nB=A', { start: 0, end: 1 }, true)
 assert.equal(document.source, 'C=(0,0)\nB=A')
 assert.deepEqual(document.result.errors.map(e => e.row), [2])
})

test('tool shortcuts use configured bindings, avoid text inputs, refresh tooltips, and clean up', t => {
 browserFixture(t); const next = preferences(t)
 const fixture = editorFixture(); const chosen = []
 const toolbar = createToolbar(fixture.toolbar, mode => chosen.push(mode)); t.after(() => toolbar.dispose())
 const doc = fixture.panel.ownerDocument; doc.activeElement = undefined
 emit(doc, 'keydown', { key: 'n' }); assert.deepEqual(chosen, ['perpendicular'])
 const primary = fixture.toolbar.querySelector('[data-panel="2"]').querySelector('.tool-primary')
 assert.match(primary.dataset.tooltip, /Select a line/); assert.match(primary.dataset.tooltip, /\(n\)/)
 fixture.input.tag = 'textarea'; doc.activeElement = fixture.input
 emit(doc, 'keydown', { key: 'p' }); assert.equal(chosen.length, 1)
 doc.activeElement = undefined
 next.shortcuts = [{ keys: 'Shift+x', tool: 'point' }]; updateSettings(next)
 emit(doc, 'keydown', { key: 'p' }); assert.equal(chosen.length, 1)
 emit(doc, 'keydown', { key: 'X', shiftKey: true }); assert.deepEqual(chosen, ['perpendicular', 'point'])
 toolbar.dispose(); emit(doc, 'keydown', { key: 'X', shiftKey: true }); assert.equal(chosen.length, 2)
 assert.equal(normalizeShortcut('alt+shift+K'), 'Alt+Shift+k')
 for (const key of ['Ctrl+c','Meta+z','Escape','F5','Shift+Shift+a']) assert.equal(normalizeShortcut(key), undefined)
 assert.equal(normalizeShortcut('Ctrl+Alt+p'), 'Mod+Alt+p')
 assert.equal(shortcutForEvent({ key: 'π', code: 'KeyP', altKey: true }), 'Alt+p')
})

test('curve and intersection snapping can be disabled independently', t => {
 const next = preferences(t)
 const document = createDocument('g=Line((0,0),(1,0))\nh=Line((0,0),(0,1))')
 const view = { center: { x: 0,y: 0 }, scale: 60, width: 800,height: 600 }
 const place = () => pointPlacement(toScreen({x: .02,y: .02},view),view,document.placementCurves)
 assert.equal(place().constraint.kind, 'intersection')
 next.canvas.snapIntersections = false; updateSettings(next); assert.equal(place().constraint.kind, 'curve')
 next.canvas.snapCurves = false; updateSettings(next); assert.equal(place().constraint, undefined)
})

test('existing projects use Classic defaults and ignore global appearance changes', async t => {
 const next=preferences(t);next.appearance={...appearancePresets.Sketch};updateSettings(next)
 const {emptyWorkspace}=await import(moduleUrl('src/project-storage.ts'))
 const initial=emptyWorkspace();delete initial.appearance;initial.document.source='A=(0,0)'
 let saved
 const app=pointApp(t,'',undefined,{initial,save(state){saved=state}})
 const outlines=[];const ctx=app.canvas.getContext()
 ctx.strokeText=text=>outlines.push([text,ctx.font])
 app.browser.flush();app.flush()
 assert.equal(saved.attributes.named.get('point:A').pointStyle,'dot')
 assert.deepEqual(saved.appearance,appearancePresets.Classic)
 next.appearance={...appearancePresets.Olympiad,labelSize:30,labelOutline:false,pointLabels:false};updateSettings(next)
 app.edit('A=(0,0)\nB=(2,0)');app.browser.flush();app.flush()
 assert.equal(saved.attributes.named.get('point:B').color,'#333333')
 assert.equal(saved.attributes.named.get('point:B').pointStyle,'dot')
 assert.deepEqual(saved.appearance,appearancePresets.Classic)
 assert.ok(outlines.some(([text,font])=>text==='B'&&font.startsWith('14px')))
})

test('new project appearance stays saved through settings changes, undo, and workspace round-trips', async t => {
 const next=preferences(t);next.appearance={...appearancePresets.Sketch};updateSettings(next)
 const {emptyWorkspace}=await import(moduleUrl('src/project-storage.ts'))
 const {encodeWorkspace,decodeWorkspace}=await import(moduleUrl('src/workspace-storage.ts'))
 const initial=emptyWorkspace(getSettings().appearance);initial.document.source='A=(0,0)'
 let saved
 const app=pointApp(t,'',undefined,{initial,save(state){saved=state}})
 next.appearance={...appearancePresets.Color};updateSettings(next)
 app.edit('A=(0,0)\nB=(2,0)');app.flush()
 assert.equal(saved.attributes.named.get('point:B').pointStyle,'ring')
 assert.deepEqual(saved.appearance,appearancePresets.Sketch)
 assert.equal(saved.appearance.labelOutline,true)
 app.undo();app.flush()
 assert.deepEqual(decodeWorkspace(encodeWorkspace(saved)).appearance,appearancePresets.Sketch)
})

test('wheel settings disable zoom and change its speed while preserving the pointer anchor', async t => {
 const next=preferences(t);browserFixture(t)
 const { canvasFixture }=await import('./helpers/app-fixture.mjs')
 const { bindInteraction }=await import(moduleUrl('src/canvas/interaction.ts'))
 const { toWorld }=await import(moduleUrl('src/canvas/view.ts'))
 const {canvas}=canvasFixture()
 const view={center:{x:0,y:0},scale:60,width:800,height:600}
 const cleanup=bindInteraction(canvas,view,()=>{});t.after(cleanup)
 const wheel=()=>emit(canvas,'wheel',{clientX:650,clientY:250,deltaY:-100,deltaMode:0})
 next.canvas.wheelZoom=false;updateSettings(next);wheel();assert.equal(view.scale,60)
 next.canvas.wheelZoom=true;next.canvas.zoomSpeed=2;updateSettings(next)
 const before=toWorld({x:550,y:230},view);wheel()
 assert.ok(Math.abs(view.scale-60*Math.exp(.2))<1e-10)
 const after=toWorld({x:550,y:230},view)
 assert.ok(Math.hypot(before.x-after.x,before.y-after.y)<1e-12)
})

test('all presets and legacy font preferences keep measured labels in Computer Modern', async t => {
 preferences(t)
 const {canvasFixture}=await import('./helpers/app-fixture.mjs')
 const {labelLayouts}=await import(moduleUrl('src/canvas/rendering/labels.ts'))
 for (const appearance of Object.values(appearancePresets)) {
  const next=defaultSettings()
  next.appearance={...appearance,labelFont:'sans',labelSize:20}
  loadSettings({ getItem() { return JSON.stringify({version:1,settings:next}) } })
  assert.equal(getSettings().appearance.labelSize,20)
  assert.equal(Object.hasOwn(getSettings().appearance,'labelFont'),false)
  const layouts=labelLayouts(canvasFixture().canvas.getContext(),{center:{x:0,y:0},scale:60,width:800,height:600},
   [{row:1,name:"A_1'",equation:{kind:'point',point:{x:0,y:0}}}],[],{fontSize:20})
  assert.match(layouts[0].runs[0].font,/20px "Geometry Labels", serif/)
  assert.ok(layouts[0].runs.every(run=>run.font.includes('"Geometry Labels"')))
 }
})

test('new installations and new projects use Sketch by default', t => {
 const next = preferences(t)
 assert.deepEqual(next.appearance, appearancePresets.Sketch)
 updateSettings(next)
 const app = pointApp(t, 'A=(0,0)')
 assert.deepEqual(app.getAppearance().appearance, appearancePresets.Sketch)
})

test('label visibility and angle sizing preferences save independently and preserve legacy defaults', t => {
 const next = preferences(t)
 assert.equal(next.labels.angle, 'hide')
 assert.equal(next.labels.measurement, 'hide')
 assert.equal(next.canvas.autoAngleSize, true)
 const legacy = structuredClone(next)
 delete legacy.labels
 delete legacy.canvas.autoAngleSize
 delete legacy.appearance.angleLabels
 delete legacy.appearance.distanceLabels
 assert.deepEqual(validateSettings(legacy), next)
 legacy.canvas.measurementLabels = true
 legacy.appearance.measurementLabels = false
 const migrated = validateSettings(legacy)
 assert.equal(migrated.labels.angle, 'style')
 assert.equal(migrated.labels.measurement, 'style')
 assert.equal(migrated.appearance.angleLabels, false)
 assert.equal(migrated.appearance.distanceLabels, false)
 next.labels.angle = 'show'
 next.labels.point = 'hide'
 next.labels.curve = 'show'
 next.canvas.autoAngleSize = false
 assert.equal(updateSettings(next), true)
 let saved
 const storage={setItem(key,value){saved=value},getItem(){return saved}}
 assert.equal(saveSettings(storage),true)
 updateSettings(defaultSettings());loadSettings(storage)
 assert.deepEqual(getSettings().labels, next.labels)
 assert.equal(getSettings().canvas.autoAngleSize, false)
 assert.equal(validateSettings({ ...next, labels: { ...next.labels, angle: 'no' } }), undefined)
 assert.equal(validateSettings({ ...next, canvas: { ...next.canvas, autoAngleSize: 'no' } }), undefined)
})
