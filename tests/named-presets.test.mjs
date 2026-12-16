/* Named templates stay independent from saved project defaults, which support undo and refresh. */
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {moduleUrl} from './helpers/load-source.mjs'
import {attributeApp,browserFixture,canvasFixture,emit} from './helpers/app-fixture.mjs'
import {editorFixture} from './helpers/editor-fixture.mjs'
const {defaultSettings,validateSettings,updateSettings,getSettings,saveSettings,loadSettings}=await import(moduleUrl('src/settings/model.ts'))
const {listPresets}=await import(moduleUrl('src/settings/presets.ts'))
const {appearancePresets}=await import(moduleUrl('src/presentation/appearance-defaults.ts'))
const {emptyWorkspace}=await import(moduleUrl('src/project-storage.ts'))
const {encodeWorkspace,decodeWorkspace}=await import(moduleUrl('src/workspace-storage.ts'))
const {previewObjects,createStylePreview}=await import(moduleUrl('src/ui/settings/preview.ts'))
const {createAppearanceSettings}=await import(moduleUrl('src/ui/settings/appearance.ts'))
const {createRecentColors}=await import(moduleUrl('src/presentation/recent-colors.ts'))

function memory(state) {
 const entries=new Map(state?[['geometryapp.workspace',encodeWorkspace(state)]]:[])
 return {getItem:key=>entries.get(key)??null,setItem:(key,value)=>entries.set(key,value)}
}
function named() {
 const settings=defaultSettings()
 settings.customPresets=[{id:'custom:mine',name:'My diagram',appearance:{...appearancePresets.Sketch,pointColor:'#123456'}}]
 settings.defaultPresetId='custom:mine';settings.appearance={...settings.customPresets[0].appearance}
 return settings
}

test('named presets and the chosen new-project default survive settings export and restore', t=>{
 t.after(()=>updateSettings(defaultSettings()))
 const settings=named(),storage=memory()
 settings.customPresets[0].appearance.thickness=settings.appearance.thickness=0.25
 assert.equal(updateSettings(settings),true);assert.equal(saveSettings(storage),true)
 updateSettings(defaultSettings());loadSettings(storage)
 assert.deepEqual(getSettings(),settings)
 assert.deepEqual(listPresets(getSettings().customPresets).map(p=>p.name),['Classic','Geogebra preset','Olympiad','Sketch','Color','My diagram'])
 const legacy=defaultSettings();delete legacy.customPresets
 assert.deepEqual(validateSettings(legacy).customPresets,[])
})

test('preset validation rejects duplicate names, bad identities, invalid colors, and missing default bindings',()=>{
 for(const patch of [
  {customPresets:null},
  {customPresets:[{...named().customPresets[0],name:'Classic'}]},
  {customPresets:[{...named().customPresets[0],id:'builtin:Classic'}]},
  {customPresets:[named().customPresets[0],{...named().customPresets[0],name:'Other'}]},
  {customPresets:[named().customPresets[0],{...named().customPresets[0],id:'custom:other',name:'MY DIAGRAM'}]},
  {customPresets:[{...named().customPresets[0],appearance:{...appearancePresets.Sketch,pointColor:'red'}}]},
  {defaultPresetId:'custom:missing'},
 ]) assert.equal(validateSettings({...named(),...patch}),undefined)
})

test('cloning built-in and custom presets preserves their styles without changing project defaults', t=>{
 browserFixture(t)
 t.after(()=>updateSettings(defaultSettings()))
 updateSettings(defaultSettings())
 const doc=editorFixture().panel.ownerDocument,{canvas}=canvasFixture()
 canvas.ownerDocument=doc
 const selectors=['list','new-default','project-default','project-name','name','fields','create','clone','delete','apply-all']
 const elements=Object.fromEntries(selectors.map(key=>[`.settings-style-${key}`,doc.createElement('div')]))
 elements['.settings-style-preview canvas']=canvas
 elements['.settings-style-fields'].querySelectorAll=()=>[]
 const name=elements['.settings-style-name'];name.select=()=>{}
 const project={name:'My project',appearance:{...appearancePresets.Classic}}
 const panel=createAppearanceSettings({ownerDocument:doc,querySelector:selector=>elements[selector]},
  {current:()=>project,colorToolkit:()=>undefined,apply:()=>assert.fail('Cloning must not apply a project default')},updateSettings,()=>{})
 t.after(()=>panel.dispose());panel.render()
 const applyAll=elements['.settings-style-apply-all']
 assert.equal(applyAll.textContent,'Apply to all objects in My project')
 project.name='Renamed <project>';panel.render()
 assert.equal(applyAll.textContent,'Apply to all objects in Renamed <project>')
 const library=elements['.settings-style-list'],clone=elements['.settings-style-clone']
 library.value='builtin:Sketch';emit(library,'change');emit(clone,'click')
 const first=getSettings().customPresets[0]
 assert.equal(first.name,'Sketch (copy)')
 assert.deepEqual(first.appearance,appearancePresets.Sketch)
 assert.equal(library.value,first.id);assert.equal(name.focused,true)
 assert.equal(elements['.settings-style-fields'].disabled,false)
 const next=structuredClone(getSettings())
 next.customPresets[0].name='x'.repeat(80);next.customPresets[0].appearance.pointColor='#123456'
 assert.equal(updateSettings(next),true);panel.render()
 emit(clone,'click')
 let custom=getSettings().customPresets[1]
 assert.equal(custom.name.length,80)
 assert.equal(custom.appearance.pointColor,'#123456')
 assert.notEqual(custom.id,first.id)
 library.value=first.id;emit(library,'change');emit(clone,'click')
 custom=getSettings().customPresets[2]
 assert.ok(custom.name.endsWith(' 2'));assert.equal(custom.name.length,80)
 assert.deepEqual(getSettings().appearance,appearancePresets.Sketch)
 assert.equal(getSettings().defaultPresetId,undefined)
 assert.deepEqual(project.appearance,appearancePresets.Classic)
 doc.activeElement=name
 for(const label of ['Renamed','Renamed ','Renamed preset']) {
  name.value=label;emit(name,'input')
  assert.equal(getSettings().customPresets[2].name,label.trim())
  assert.equal(name.value,label)
 }
 name.value='Classic';emit(name,'input')
 assert.equal(getSettings().customPresets[2].name,'Renamed preset')
 assert.equal(name.value,'Classic')
 name.value='Recovered';emit(name,'input')
 assert.equal(getSettings().customPresets[2].name,'Recovered')
 panel.dispose();emit(clone,'click')
 assert.equal(getSettings().customPresets.length,3)
})

test('applying a project preset updates default-styled objects, preserves custom styling, and is one undo step',t=>{
 const state=emptyWorkspace();state.document.source='A=(0,0)\nB=(2,0)\ng=Line(A,B)\nc=Circle(A,2)'
 const storage=memory(state),app=attributeApp(t,'',storage)
 app.open(1);app.set('custom-color','#ff8800')
 app.open(4);app.set('fill-color','#123abc');app.set('thickness','5')
 assert.equal(app.setAppearance(appearancePresets.Sketch,'builtin:Sketch'),true)
 app.flush()
 let saved=decodeWorkspace(storage.getItem('geometryapp.workspace'))
 assert.equal(saved.appearancePreset,'builtin:Sketch')
 assert.equal(saved.attributes.named.get('point:A').color,'#ff8800')
 assert.equal(saved.attributes.named.get('point:A').pointStyle,'ring')
 assert.equal(saved.attributes.named.get('point:B').color,'#666666')
 assert.equal(saved.attributes.named.get('Line:g').color,'#999999')
 assert.equal(saved.attributes.named.get('Circle:c').fillColor,'#123abc')
 assert.equal(saved.attributes.named.get('Circle:c').thickness,5)
 app.undo();app.flush();saved=decodeWorkspace(storage.getItem('geometryapp.workspace'))
 assert.deepEqual(saved.appearance,appearancePresets.Classic)
 assert.equal(saved.appearancePreset,undefined)
 assert.equal(saved.attributes.named.get('point:A').color,'#ff8800')
 assert.equal(saved.attributes.named.get('point:B').pointStyle,'dot')
 app.undo(true);app.flush();saved=decodeWorkspace(storage.getItem('geometryapp.workspace'))
 assert.deepEqual(saved.appearance,appearancePresets.Sketch)
 assert.equal(saved.appearancePreset,'builtin:Sketch')
 assert.equal(app.setAppearance(appearancePresets.Sketch,'builtin:Sketch'),false)
 app.edit(`${app.input.value}C=(3,1)`);app.flush()
 saved=decodeWorkspace(storage.getItem('geometryapp.workspace'))
 assert.equal(saved.attributes.named.get('point:C').pointStyle,'ring')
})

test('project style history survives refresh without inheriting a later preset identity', t=>{
 const initial=emptyWorkspace();initial.document.source='A=(0,0)'
 const storage=memory(initial)
 const thinStyle={...appearancePresets.Sketch,thickness:0.5}
 let app=attributeApp(t,'',storage)
 app.setAppearance(thinStyle,'custom:thin');app.dispose()
 app=attributeApp(t,'',storage)
 assert.deepEqual(app.getAppearance(),{appearance:thinStyle,presetId:'custom:thin'})
 app.undo()
 assert.deepEqual(app.getAppearance().appearance,appearancePresets.Classic)
 assert.equal(app.getAppearance().presetId,undefined)
 app.undo(true);assert.deepEqual(app.getAppearance(),{appearance:thinStyle,presetId:'custom:thin'})
 app.dispose()
})

test('applying a preset to every object replaces custom styling and can be undone together',t=>{
 const state=emptyWorkspace();state.document.source='A=(0,0)\nB=(2,0)\ng=Line(A,B)\nc=Circle(A,2)'
 const storage=memory(state),app=attributeApp(t,'',storage)
 app.open(1);app.set('custom-color','#ff8800');app.set('label','Start','input');app.set('label-visible',false)
 app.open(3);app.set('line-style','dashed');app.set('thickness','7')
 app.open(4);app.set('fill-color','#123abc');app.set('visible',false)
 app.flush()
 const before=decodeWorkspace(storage.getItem('geometryapp.workspace'))
 assert.equal(app.setAppearance(appearancePresets.Sketch,'builtin:Sketch',true),true);app.flush()
 const after=decodeWorkspace(storage.getItem('geometryapp.workspace'))
 const a=after.attributes.named.get('point:A'),g=after.attributes.named.get('Line:g'),c=after.attributes.named.get('Circle:c')
 assert.equal(a.color,appearancePresets.Sketch.pointColor);assert.equal(a.pointStyle,'ring')
 assert.equal(a.label,'Start');assert.equal(a.labelVisible,true)
 assert.equal(g.lineStyle,'solid');assert.equal(g.thickness,appearancePresets.Sketch.thickness)
 assert.equal(c.fillColor,'none');assert.equal(c.hidden,true)
 app.undo();app.flush()
 const restored=decodeWorkspace(storage.getItem('geometryapp.workspace'))
 assert.deepEqual(restored.attributes,before.attributes)
 assert.deepEqual(restored.appearance,before.appearance)
 app.undo(true);app.flush()
 assert.deepEqual(decodeWorkspace(storage.getItem('geometryapp.workspace')).attributes,after.attributes)
 // Applying an already-selected preset still replaces individual overrides.
 app.open(1);app.set('custom-color','#ff8800')
 app.setAppearance(appearancePresets.Sketch,'builtin:Sketch',true);app.flush()
 assert.equal(decodeWorkspace(storage.getItem('geometryapp.workspace')).attributes.named.get('point:A').color,a.color)
})

test('older project histories inherit the stored appearance when their snapshots lack it',()=>{
 const state=emptyWorkspace(appearancePresets.Sketch,'builtin:Sketch')
 state.history={entries:[{...state}],index:0}
 const raw=JSON.parse(encodeWorkspace(state))
 delete raw.history.entries[0].appearance;delete raw.history.entries[0].appearancePreset
 const restored=decodeWorkspace(JSON.stringify(raw))
 assert.deepEqual(restored.history.entries[0].appearance,appearancePresets.Sketch)
 assert.equal(restored.history.entries[0].appearancePreset,'builtin:Sketch')
})

test('the preview has points on curves, lines, segments, conics, an angle, and a shaded region',()=>{
 const objects=previewObjects({...appearancePresets.Color,curveLabels:true})
 for(const kind of ['point','line','conic','angle','region'])assert.ok(objects.some(object=>object.equation.kind===kind),kind)
 assert.ok(objects.some(object=>object.equation.kind==='line'&&object.equation.inequality))
 assert.ok(objects.some(object=>object.equation.kind==='line'&&!object.equation.inequality))
 assert.ok(objects.filter(object=>object.equation.kind==='conic').length>=2)
 assert.ok(objects.filter(object=>object.equation.kind==='point').every(object=>object.attributes.color===appearancePresets.Color.pointColor))
})


test('the preview renders at device resolution and stops painting after disposal', async t=>{
 const browser=browserFixture(t),{canvas,calls}=canvasFixture()
 let ready
 const fonts=new EventTarget();fonts.ready=new Promise(resolve=>{ready=resolve})
 canvas.ownerDocument={fonts}
 canvas.rect={left:0,top:0,width:420,height:220}
 const preview=createStylePreview(canvas)
 preview.update(appearancePresets.Sketch)
 assert.equal(canvas.width,840);assert.equal(canvas.height,440)
 assert.ok(calls.some(([method])=>method==='stroke'))
 calls.length=0
 preview.dispose()
 assert.equal(browser.observers[0].disconnected,true)
 fonts.dispatchEvent(new Event('loadingdone'));ready();await Promise.resolve()
 preview.update(appearancePresets.Color)
 assert.equal(calls.length,0)
})

test('preset line extent and colors update defaults, and color pickers save to the project toolkit', t => {
 browserFixture(t)
 t.after(() => updateSettings(defaultSettings()))
 updateSettings(named())
 const fixture = editorFixture(), doc = fixture.panel.ownerDocument, { canvas } = canvasFixture()
 canvas.ownerDocument = doc
 const keys = ['pointColor', 'curveColor', 'conicColor']
 const roots = keys.map(key => {
  const root = fixture.popupElements['.attributes-color-controls'].cloneNode(true)
  root.dataset.appearanceColor = key
  return root
 })
 const selectors = ['list', 'new-default', 'project-default', 'project-name', 'name', 'fields', 'create', 'clone', 'delete', 'apply-all']
 const elements = Object.fromEntries(selectors.map(key => [`.settings-style-${key}`, doc.createElement('div')]))
 elements['.settings-style-preview canvas'] = canvas
 const extent = doc.createElement('input')
 extent.type = 'checkbox'
 extent.dataset.appearance = 'lineExtent'
 const fields = elements['.settings-style-fields']
 fields.querySelectorAll = selector => selector === '[data-appearance-color]' ? roots : [extent]
 let toolkit = createRecentColors()
 const firstToolkit = toolkit
 const panel = createAppearanceSettings({ ownerDocument: doc, querySelector: selector => elements[selector] },
  { current: () => undefined, apply: () => false, colorToolkit: () => toolkit }, updateSettings, () => {})
 t.after(() => panel.dispose())
 panel.render()
 assert.equal(extent.checked, false)
 extent.checked = true
 const change = new Event('change')
 Object.defineProperty(change, 'target', { value: extent })
 fields.dispatchEvent(change)
 assert.equal(getSettings().customPresets[0].appearance.lineExtent, 'outermost')
 assert.equal(getSettings().appearance.lineExtent, 'outermost')
 extent.checked = false
 panel.render()
 assert.equal(extent.checked, true)
 for (const [index, root] of roots.entries()) {
  const input = root.querySelector('.attributes-custom-color')
  const color = ['#c0ffee', '#abcdef', '#fedcba'][index]
  input.value = color
  emit(input, 'input')
  emit(input, 'change')
  assert.equal(root.querySelector('.attributes-color-preview').style['--color'], color)
  assert.equal(getSettings().customPresets[0].appearance[keys[index]], color)
  assert.equal(getSettings().appearance[keys[index]], color)
  assert.equal(toolkit.values.includes(color), false)
  emit(root.querySelector('.attributes-color-add'), 'click')
  assert.equal(toolkit.values[0], color)
  for (const other of roots) assert.equal(other.querySelector('.attributes-recent-colors').children[0].dataset.color, color)
 }
 // Reopening settings after switching projects binds each picker to that project's toolkit.
 toolkit = createRecentColors(['#111111'])
 panel.render()
 assert.equal(roots[0].querySelector('.attributes-recent-colors').children.length, 1)
 emit(roots[0].querySelector('.attributes-color-add'), 'click')
 assert.deepEqual(toolkit.values, ['#c0ffee', '#111111'])
 assert.deepEqual(firstToolkit.values, ['#fedcba', '#abcdef', '#c0ffee'])
 panel.dispose()
 firstToolkit.remember('#ffffff')
 toolkit.remember('#000000')
 assert.equal(roots[0].querySelector('.attributes-recent-colors').children.length, 0)
})

test('circle and conic shading is independent of polygon shading in previews and exports', async () => {
 const {hasFill}=await import(moduleUrl('src/presentation/attributes.ts'))
 const {asymptoteObjects}=await import(moduleUrl('src/canvas/asymptote/source.ts'))
 for (const fill of [false,true]) for (const fillConics of [false,true]) {
  const appearance={...appearancePresets.Classic,fill,fillConics}
  const objects=previewObjects(appearance)
  const exported=asymptoteObjects(previewObjects(appearancePresets.Color),{appearance,unitSizeCm:1,fontSizePt:12,labelSizes:{},automatic:false})
  for (const diagram of [objects,exported]) {
   assert.ok(diagram.some(object=>object.equation.kind==='conic'))
   assert.ok(diagram.filter(object=>object.equation.kind==='conic').every(object=>hasFill(object.attributes)===fillConics))
   assert.ok(diagram.filter(object=>object.equation.kind==='region').every(object=>hasFill(object.attributes)===fill))
   assert.ok(diagram.filter(object=>object.equation.kind==='angle').every(object=>hasFill(object.attributes)))
  }
  const legacy={...appearance};delete legacy.fillConics
  assert.equal(validateSettings({...defaultSettings(),appearance:legacy}).appearance.fillConics,fill)
 }
 for (const name of ['Classic','Sketch']) assert.equal(appearancePresets[name].fillConics,false)
 for (const name of ['Olympiad','Color']) assert.equal(appearancePresets[name].fillConics,true)
})

test('Geogebra keeps polygon shading while circle and conic interiors remain transparent with outlined labels', async () => {
 const {hasFill}=await import(moduleUrl('src/presentation/attributes.ts'))
 const {asymptoteObjects}=await import(moduleUrl('src/canvas/asymptote/source.ts'))
 const preset=appearancePresets['Geogebra preset'],objects=previewObjects(preset)
 assert.equal(preset.labelOutline,true)
 assert.ok(objects.some(object=>object.equation.kind==='region'&&hasFill(object.attributes)))
 assert.ok(objects.some(object=>object.equation.kind==='conic'))
 assert.ok(objects.filter(object=>object.equation.kind==='conic').every(object=>!hasFill(object.attributes)))
 const exported=asymptoteObjects(previewObjects(appearancePresets.Color),{appearance:preset,unitSizeCm:1,fontSizePt:12,labelSizes:{},automatic:false})
 assert.ok(exported.filter(object=>object.equation.kind==='conic').every(object=>!hasFill(object.attributes)))
 assert.ok(exported.some(object=>object.equation.kind==='region'&&hasFill(object.attributes)))
 const legacy={...appearancePresets.Color};delete legacy.fillConics
 assert.equal(validateSettings({...defaultSettings(),appearance:legacy}).appearance.fillConics,true,'older styles retain their shading behavior')
})

test('creating a custom style on the first visit selects it as the editable new-project default', t => {
 browserFixture(t); updateSettings(defaultSettings()); t.after(() => updateSettings(defaultSettings()))
 const doc = editorFixture().panel.ownerDocument, { canvas } = canvasFixture()
 canvas.ownerDocument = doc
 const elements = Object.fromEntries(['list','new-default','project-default','project-name','name','fields','create','clone','delete','apply-all'].map(key => [`.settings-style-${key}`, doc.createElement('div')]))
 elements['.settings-style-preview canvas'] = canvas
 elements['.settings-style-fields'].querySelectorAll = () => []
 elements['.settings-style-name'].select = () => {}
 const root = { ownerDocument: doc, querySelector: selector => elements[selector], closest: () => ({}) }
 const panel = createAppearanceSettings(root, { current: () => undefined, colorToolkit: () => undefined, apply: () => false }, updateSettings, () => {})
 panel.render(); emit(elements['.settings-style-create'], 'click')
 const custom = getSettings().customPresets[0]
 assert.equal(getSettings().defaultPresetId, custom.id)
 assert.deepEqual(getSettings().appearance, custom.appearance)
 assert.equal(elements['.settings-style-fields'].disabled, false)
 assert.equal(elements['.settings-style-new-default'].value, custom.id)
 panel.dispose()
})

test('deleting custom Canvas presets protects built-ins and keeps saved project appearance independent', t => {
 browserFixture(t); updateSettings(named()); t.after(() => updateSettings(defaultSettings()))
 const doc = editorFixture().panel.ownerDocument, { canvas } = canvasFixture(); canvas.ownerDocument = doc
 const elements = Object.fromEntries(['list','new-default','project-default','project-name','name','fields','create','clone','delete','apply-all']
  .map(key => [`.settings-style-${key}`, doc.createElement('div')]))
 elements['.settings-style-preview canvas'] = canvas
 elements['.settings-style-fields'].querySelectorAll = () => []
 const project = { name: 'Saved project', appearance: { ...named().appearance }, presetId: 'custom:mine' }
 const before = structuredClone(project)
 const panel = createAppearanceSettings({ ownerDocument: doc, querySelector: selector => elements[selector] },
  { current: () => project, colorToolkit: () => undefined, apply: () => assert.fail('Deleting a library preset must preserve saved projects') }, updateSettings, () => {})
 t.after(() => panel.dispose()); panel.render()
 const remove = elements['.settings-style-delete'], library = elements['.settings-style-list']
 assert.equal(remove.disabled, false)
 emit(remove, 'click')
 assert.deepEqual(getSettings().customPresets, [])
 assert.equal(getSettings().defaultPresetId, 'builtin:Sketch')
 assert.deepEqual(getSettings().appearance, appearancePresets.Sketch)
 assert.deepEqual(project, before)
 assert.equal(remove.disabled, true)
 emit(remove, 'click'); assert.equal(library.children.length, Object.keys(appearancePresets).length)
 emit(elements['.settings-style-clone'], 'click')
 assert.equal(getSettings().customPresets.length, 1)
 assert.equal(remove.disabled, false)
 emit(remove, 'click')
 assert.equal(getSettings().defaultPresetId, 'builtin:Sketch', 'deleting a nondefault preset leaves the default alone')
 assert.deepEqual(getSettings().customPresets, [])
})
