/* Hollow/adaptive point drawing, visible incidence, attributes, export, and persistence. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { canvasFixture, attributeApp, emit } from './helpers/app-fixture.mjs'
const { defaultAttributes } = await import(moduleUrl('src/presentation/attributes.ts'))
const { incidentThickness } = await import(moduleUrl('src/presentation/point-style.ts'))
const { drawGeometry } = await import(moduleUrl('src/canvas/rendering/renderer.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { appearanceAttributes } = await import(moduleUrl('src/settings/appearance.ts'))
const { appearancePresets } = await import(moduleUrl('src/settings/model.ts'))
const { createAttributeStore } = await import(moduleUrl('src/presentation/attribute-store.ts'))
const { emptyWorkspace } = await import(moduleUrl('src/project-storage.ts'))
const { encodeWorkspace, decodeWorkspace } = await import(moduleUrl('src/workspace-storage.ts'))
const { asymptoteSource } = await import(moduleUrl('src/canvas/asymptote/source.ts'))
const view = { center: {x:0,y:0},scale:60,width:800,height:600 }
const graph = (equation, patch = {}) => ({ equation, attributes: {...defaultAttributes,...patch} })
function objects(source) { return createDocument(source).result.graphs }

test('adaptive points use the thickest visible incident stroke, respecting segments, arcs, and hidden curves', () => {
 const curves = objects('Line((-2,0),(2,0))\nSegment((1,0),(2,0))\nCircle((0,0),2)')
 const scene = curves.map((object,index) => ({...object,attributes:{...defaultAttributes,thickness:[2,9,5][index]}}))
 assert.equal(incidentThickness({x:0,y:0},scene),2)
 assert.equal(incidentThickness({x:2,y:0},scene),9)
 scene[1].attributes.hidden = true
 assert.equal(incidentThickness({x:2,y:0},scene),5)
 assert.equal(incidentThickness({x:0,y:1},scene),0)
 assert.equal(incidentThickness({x:2,y:1e-3},[scene[0]]),0)
 const arc = objects('Arc((1,0),(0,1),(-1,0))')
 assert.equal(incidentThickness({x:0,y:-1},arc),0)
 assert.ok(incidentThickness({x:0,y:1},arc)>0)
})

test('hollow points have white centers; blending never paints their own color over a curve', () => {
 const {canvas,calls} = canvasFixture(); const ctx=canvas.getContext()
 const point = {kind:'point',point:{x:0,y:0}}
 drawGeometry(ctx,view,[graph(point,{pointStyle:'ring'})])
 assert.equal(calls.filter(([method])=>method==='fill').length,2)
 assert.equal(ctx.fillStyle,'#ffffff')
 calls.length=0
 const line=objects('Line((-1,0),(1,0))')[0]
 drawGeometry(ctx,view,[line,graph(point,{pointStyle:'adaptive',color:'#ff0000'})])
 assert.equal(calls.filter(([method])=>method==='fill').length,0)
 calls.length=0
 drawGeometry(ctx,view,[graph(point,{pointStyle:'adaptive',color:'#ff0000'})])
 assert.equal(calls.filter(([method])=>method==='fill').length,1)
 assert.equal(ctx.fillStyle,'#ff0000')
})

test('style presets refresh automatic colors and keep explicit point styles', () => {
 let preset=appearancePresets.Sketch
 const store=createAttributeStore(target=>appearanceAttributes(preset,target))
 const targets=[{row:1,name:'A',kind:'point'},{row:2,name:'g',kind:'curve'}]
 store.resolve(targets)
 assert.equal(store.rows.get(1).pointStyle,'ring'); assert.equal(store.rows.get(2).color,'#999999')
 store.update(1,{...store.rows.get(1),pointStyle:'adaptive'})
 preset=appearancePresets.Olympiad
 store.resolve([...targets,{row:3,name:'c',kind:'curve',conic:true}])
 assert.equal(store.rows.get(1).pointStyle,'adaptive'); assert.equal(store.rows.get(2).color,appearancePresets.Olympiad.curveColor)
 assert.equal(store.rows.get(3).color,'#8475ff'); assert.equal(store.rows.get(3).fillColor,'boundary')
 const saved=emptyWorkspace(); saved.attributes=store.snapshot()
 const restored=decodeWorkspace(encodeWorkspace(saved))
 assert.equal(restored.attributes.named.get('point:A').pointStyle,'adaptive')
})

test('native Asymptote output preserves hollow and blended points and their labels', () => {
 const {canvas}=canvasFixture()
 const scene={view,objects:objects('A=(0,0)\ng=Line((-1,0),(1,0))').map(object=>({...object,attributes:{...defaultAttributes,pointStyle:'adaptive'}}))}
 const settings={unitSizeCm:1,fontSizePt:10.5,labelSizes:{},automatic:false}
 const blended=asymptoteSource(canvas.getContext(),scene,settings)
 assert.match(blended,/dotLabel\([^\n]+, A, [^\n]+linewidth\(0\*px\)\)/)
 scene.objects[0].attributes.pointStyle='ring'
 assert.match(blended,/dotfilltype=NoFill;/)
 const hollow=asymptoteSource(canvas.getContext(),scene,settings)
 assert.match(hollow,/dotfilltype=Fill\(white1\);/)
 assert.match(hollow,/dotLabel\([^\n]+, A, [^\n]+linewidth\(1.76\*px\)/)
})


test('point styles remain editable in mixed selections with sliders sharing the size control', t => {
 const app=attributeApp(t,'A=(0,0)\ns=Slider(0,1)')
 app.canvas.focus()
 emit(app.input.ownerDocument,'keydown',{key:'a',ctrlKey:true})
 app.open(1)
 const style=app.field('point-style','Point')
 assert.ok(style)
 assert.equal(style.disabled,false)
 assert.equal(app.field('point-style-row','Point').hidden,false)
 app.set('point-style','ring','change','Point')
 app.calls.length=0;app.browser.flush()
 assert.ok(app.calls.some(([method,,,radius])=>method==='arc'&&radius===8*.28))
})
