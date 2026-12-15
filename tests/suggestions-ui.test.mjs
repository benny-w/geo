/* Explicit completion keys/clicks, composition, dismissal, and lifecycle cleanup. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'
import { browserFixture, emit } from './helpers/app-fixture.mjs'
const { bindSuggestions } = await import(moduleUrl('src/ui/editor/suggestions.ts'))
const { defaultSettings, updateSettings } = await import(moduleUrl('src/settings/model.ts'))

function fixture(t) {
 browserFixture(t)
 const { input, panel } = editorFixture()
 const doc = panel.ownerDocument
 const popup = doc.createElement('div'); popup.id = 'functions'; popup.offsetHeight = 100
 doc.body = doc.createElement('body'); doc.activeElement = input
 input.removeAttribute = key => { delete input.attributes[key] }
 input.setSelectionRange = (start,end) => { input.selectionStart = start; input.selectionEnd = end }
 const globals = {
  getComputedStyle: () => ({ font: '14px monospace',lineHeight:'20px',padding:'0',border:'0',boxSizing:'border-box' }),
  InputEvent: class extends Event { constructor(type,options) { super(type,options); this.inputType=options.inputType; this.data=options.data } },
 }
 for(const [key,value] of Object.entries(globals)) {
  const previous = Object.getOwnPropertyDescriptor(globalThis,key)
  Object.defineProperty(globalThis,key,{configurable:true,value})
  t.after(()=>{if(previous)Object.defineProperty(globalThis,key,previous);else delete globalThis[key]})
 }
 let enabled=true
 const suggestions=bindSuggestions(input,popup,()=>enabled)
 t.after(()=>suggestions.dispose())
 const type = text => {input.value=text;input.setSelectionRange(text.length,text.length);emit(input,'input')}
 return {input,popup,suggestions,type,disable(){enabled=false;suggestions.refresh()}}
}

test('Tab accepts the selected match with a precise edit range and no source mutation beforehand', t => {
 const {input,popup,type}=fixture(t)
 type('A=Cir')
 assert.equal(input.value,'A=Cir'); assert.equal(popup.hidden,false)
 const candidates=popup.children.map(item=>item.textContent)
 emit(input,'keydown',{key:'ArrowDown'})
 let replaced
 input.addEventListener('beforeinput',()=>{replaced=[input.selectionStart,input.selectionEnd]})
 emit(input,'keydown',{key:'Tab'})
 assert.equal(input.value,`A=${candidates[1]}`);assert.deepEqual(replaced,[2,5]);assert.equal(popup.hidden,false);assert.equal(popup.attributes.role,'note')
})

test('click completion, Escape, disabled settings, composition, and disposal keep text untouched until acceptance', t => {
 const {input,popup,suggestions,type,disable}=fixture(t)
 type('IsColl'); const name=popup.children[0].textContent
 emit(popup.children[0],'pointerdown');assert.equal(input.value,name)
 type('Perp');emit(input,'keydown',{key:'Escape'});assert.equal(popup.hidden,true);assert.equal(input.value,'Perp')
 type('Circ');emit(input,'compositionstart');assert.equal(popup.hidden,true)
 emit(input,'input');assert.equal(popup.hidden,true)
 emit(input,'compositionend');assert.equal(popup.hidden,false)
 disable();assert.equal(popup.hidden,true)
 suggestions.dispose();type('IsColl');assert.equal(popup.hidden,true);assert.equal(input.value,'IsColl')
})


test('signature hints list overloads without intercepting Tab or changing source', t => {
 const {input,popup,type}=fixture(t)
 type('Orthocenter(')
 assert.deepEqual(popup.children.map(item=>item.textContent),[
  'Orthocenter(<Point>, <Point>, <Point>)','Orthocenter(<Region>)','Orthocenter(<Polygon>)'])
 const tab=Object.assign(new Event('keydown',{cancelable:true}),{key:'Tab'})
 input.dispatchEvent(tab);assert.equal(tab.defaultPrevented,false);assert.equal(input.value,'Orthocenter(')
 type('Orthocenter(Cir')
 assert.equal(popup.hidden,false);assert.equal(popup.attributes.role,'listbox')
 emit(popup.children[0],'pointerdown')
 assert.equal(input.value,'Orthocenter(Circle');assert.equal(popup.attributes.role,'note')
 assert.ok(popup.children[0].textContent.startsWith('Circle('))
 type('Orthocenter(A,B,C)');assert.equal(popup.hidden,true)
})

test('clicking or navigating existing text keeps tips hidden until typing at a line end', t => {
 const { input, popup, type, suggestions } = fixture(t)
 type('Circle('); assert.equal(popup.hidden,false)
 emit(input,'click'); assert.equal(popup.hidden,true)
 suggestions.refresh(); assert.equal(popup.hidden,true)
 input.value='Circle(A,2)';input.setSelectionRange(6,6)
 emit(input,'click');assert.equal(popup.hidden,true)
 emit(input,'input');assert.equal(popup.hidden,true)
 input.setSelectionRange(input.value.length,input.value.length);emit(input,'keyup',{key:'End'})
 assert.equal(popup.hidden,true)
 type('Circle(A,');assert.equal(popup.hidden,false)
 input.setSelectionRange(3,3);emit(input,'keyup',{key:'ArrowLeft'})
 assert.equal(popup.hidden,true)
 input.setSelectionRange(input.value.length,input.value.length);emit(input,'keyup',{key:'End'})
 assert.equal(popup.hidden,true)
 type('Orthocenter(');input.setSelectionRange(0,5);emit(input,'keyup',{key:'a',ctrlKey:true})
 assert.equal(popup.hidden,true)
})

test('typing at any logical line end shows tips, while edits before existing text stay quiet', t => {
 const { input, popup } = fixture(t)
 input.value='A=Cir\nB=(1,2)';input.setSelectionRange(5,5);emit(input,'input')
 assert.equal(popup.hidden,false);assert.equal(popup.attributes.role,'listbox')
 const circle=popup.children.find(item=>item.textContent==='Circle')
 emit(circle,'pointerdown')
 assert.equal(input.value,'A=Circle\nB=(1,2)')
 assert.equal(popup.hidden,false);assert.equal(popup.attributes.role,'note')
 input.value='Circle(A,\nPoint()';input.setSelectionRange(9,9);emit(input,'input')
 assert.equal(popup.hidden,false);assert.ok(popup.children[0].textContent.startsWith('Circle('))
 input.value='Circle(A,B)';input.setSelectionRange(9,9);emit(input,'input')
 assert.equal(popup.hidden,true)
 input.value='Cir   ';input.setSelectionRange(3,3);emit(input,'input')
 assert.equal(popup.hidden,true)
})

test('completion and signature help use plain callable names without alias annotations', t => {
 t.after(() => updateSettings(defaultSettings()))
 const next = defaultSettings(); next.aliases = { MeasureDistance: 'Dist' }; updateSettings(next)
 const { input, popup, type } = fixture(t)
 type('Measu')
 const measured = popup.children.find(item => item.textContent === 'MeasuredAngle')
 assert.ok(measured)
 emit(measured, 'pointerdown')
 assert.equal(input.value, 'MeasuredAngle')
 assert.ok(popup.children.every(item => !item.textContent.includes('alias')))
 type('MeasureDist')
 assert.equal(popup.children[0].textContent, 'MeasureDistance')
 emit(popup.children[0], 'pointerdown')
 assert.equal(input.value, 'MeasureDistance')
 type('Dist(')
 assert.ok(popup.children.every(item => !item.textContent.includes('alias')))
 assert.ok(popup.children[0].textContent.startsWith('Dist('))
})


test('scrolling long signature lists keeps them open, while scrolling the editor dismisses them', t => {
 const {input,popup,type}=fixture(t)
 type('Reflect(')
 assert.ok(popup.children.length>5)
 const scroll=new Event('scroll')
 Object.defineProperty(scroll,'target',{value:popup})
 input.ownerDocument.dispatchEvent(scroll)
 assert.equal(popup.hidden,false)
 input.ownerDocument.dispatchEvent(new Event('scroll'))
 assert.equal(popup.hidden,true)
})

test('suggestions clamp to the screen even when the caret mirror lies far outside it', t => {
 const {input,popup,type}=fixture(t)
 input.scrollLeft=0
 const doc=input.ownerDocument, create=doc.createElement
 let caret={left:1200,bottom:2000}
 doc.createElement=tag=>{
  const element=create(tag)
  if(tag==='span') element.getBoundingClientRect=()=>caret
  return element
 }
 popup.offsetWidth=200
 type('Reflect(')
 assert.equal(popup.style.left,'816px')
 assert.equal(popup.style.top,'660px')
 caret={left:-500,bottom:-500}
 type('Circle(')
 assert.equal(popup.style.left,'8px')
 assert.equal(popup.style.top,'8px')
})

test('signature hints appear after earlier parentheses on the same row', t => {
 const {input,popup,type}=fixture(t)
 type('P=(0,0)+Foot(A,')
 assert.equal(popup.hidden,false)
 assert.deepEqual(popup.children.map(item=>item.textContent),[
  'Foot(<Point>, <Line | Ray | Segment>)','Foot(<Point>, <Point>, <Point>)'])
 assert.equal(input.value,'P=(0,0)+Foot(A,')
})

test('typing triangle center indices displays names and updates or clears them as the index changes', t => {
 const {input,popup,type}=fixture(t)
 type('TriangleCenter(A,B,C,3')
 assert.equal(popup.hidden,false)
 assert.equal(popup.children[0].textContent,'X(3): Circumcenter')
 type('TriangleCenter(A,B,C,4)')
 assert.equal(popup.hidden,false)
 assert.equal(popup.children[0].textContent,'X(4): Orthocenter')
 assert.equal(input.value,'TriangleCenter(A,B,C,4)')
 type('TriangleCenter(A,B,C,400')
 assert.equal(popup.hidden,false)
 assert.ok(popup.children.every(item=>!item.textContent.startsWith('X(')))
})

test('identification annotations display the ETC name and center results retain accessible tooltips', async t => {
 const {pointApp}=await import('./helpers/app-fixture.mjs')
 const app=pointApp(t,'A=(0,0)\nB=(4,0)\nC=(1,3)\nO=TriangleCenter(A,B,C,3)\ni=IdentifyCenter(O,A,B,C)\nj=3')
 const rows=app.elements['.editor-result-lines'].children
 for(const index of [3,4]) {
  const tag=rows[index].firstElementChild
  assert.match(tag.dataset.tooltip,/X\(3\): Circumcenter/)
  assert.match(tag.attributes['aria-label'],/X\(3\): Circumcenter/)
 }
 assert.equal(rows[4].firstElementChild.querySelector('.editor-result-text').textContent,'X(3): Circumcenter')
 assert.equal(rows[5].firstElementChild.querySelector('.editor-result-text').textContent,'≈ 3')
 assert.equal(rows[5].firstElementChild.dataset.tooltip,'3')
 app.edit('A=(0,0)\nB=(4,0)\nC=(1,3)\nO=TriangleCenter(A,B,C,4)\ni=IdentifyCenter(O,A,B,C)')
 assert.match(app.elements['.editor-result-lines'].children[4].firstElementChild.dataset.tooltip,/X\(4\): Orthocenter/)
 assert.equal(app.elements['.editor-result-lines'].children[4].firstElementChild.querySelector('.editor-result-text').textContent,'X(4): Orthocenter')
 assert.equal(app.errors.textContent,'')
})

test('construction expression inputs share completion, signature help, preferences, and cleanup', async t => {
 const { bindCodeInput }=await import(moduleUrl('src/ui/code-input.ts'))
 const f=fixture(t), {input}=f, doc=input.ownerDocument
 f.suggestions.dispose()
 input.tag='input';input.type='text'
 const label=doc.createElement('label');label.append(input)
 const events=new AbortController()
 bindCodeInput(input,events.signal)
 t.after(()=>events.abort())
 const popup=doc.body.querySelector('.function-suggestions')
 assert.ok(input.classList.contains('code-input'))
 f.type('IsSep')
 assert.equal(popup.hidden,false)
 assert.equal(popup.children[0].textContent,'IsSeparated')
 emit(input,'keydown',{key:'Tab'})
 assert.equal(input.value,'IsSeparated')
 assert.equal(popup.children[0].textContent,'IsSeparated(<Point>, <Point>, <Curve>)')
 f.type('Distance(')
 assert.ok(popup.children.some(item=>item.textContent==='Distance(<Point>, <Curve>)'))
 f.type('Distance(A,')
 assert.equal(popup.hidden,false)
 assert.ok(popup.children.some(item=>item.textContent==='Distance(<Point>, <Curve>)'))
 const settings=defaultSettings();settings.editor.suggestions=false;updateSettings(settings)
 t.after(()=>updateSettings(defaultSettings()))
 assert.equal(popup.hidden,true)
 events.abort()
 assert.equal(doc.body.querySelector('.function-suggestions'),null)
})
