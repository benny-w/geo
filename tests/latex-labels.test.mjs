/* Canvas math uses the same glyph/rule bounds for drawing and picking. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const katex = createRequire(import.meta.url)('katex')
import { moduleUrl } from './helpers/load-source.mjs'
const { measureLabelText } = await import(moduleUrl('src/canvas/rendering/label-text.ts'))
const { drawLabelRun } = await import(moduleUrl('src/canvas/rendering/latex-label.ts'))
const { labelLayouts, hitTestLabels } = await import(moduleUrl('src/canvas/rendering/labels.ts'))
const rect = (left,top,right,bottom) => ({left,top,right,bottom,width:right-left,height:bottom-top})
function fixture(t, fail=false) {
  const nodes=[]
  const doc={ fonts:{status:'loaded'}, body:{ append(node) { nodes.push(node) } },
    defaultView:{getComputedStyle:node=>({fontStyle:'normal',fontWeight:'400',fontSize:'14px',fontFamily:'KaTeX_Main',
      borderTopWidth:node.rule?'1px':'0',borderTopStyle:'solid',borderBottomWidth:'0',...node.computed})},
    createRange:()=>({selectNodeContents(node){this.node=node},getBoundingClientRect(){return this.node.rect}}),
    createElement:tag=>({nodeType:1,localName:tag,style:{},childNodes:[],setAttribute(){},
      append(...children){for(const child of children){child.parentElement=this;this.childNodes.push(child)}},
      getBoundingClientRect(){return this.style.height==='0'?rect(0,20,0,20):this.rect??rect(0,0,40,30)},
      closest(){},remove(){const i=nodes.indexOf(this);if(i>=0)nodes.splice(i,1)}}),
    createTextNode:text=>({nodeType:3,textContent:text}),
  }
  let calls=0
  t.mock.method(katex,'render',(source,element,options)=>{
    calls++
    assert.equal(options.trust,false)
    assert.equal(options.maxExpand,1000)
    if(fail)throw new Error('bad math')
    const numerator=doc.createElement('span'), denominator=doc.createElement('span'),rule=doc.createElement('span')
    const a=doc.createTextNode('α'), b=doc.createTextNode('2')
    a.rect=rect(2,0,14,14);b.rect=rect(8,18,16,30)
    numerator.append(a);denominator.append(b);rule.rule=true;rule.rect=rect(0,16,40,17)
    element.append(numerator,denominator,rule)
  })
  const ctx={canvas:{ownerDocument:doc},font:'14px serif',textBaseline:'alphabetic',
    save(){},restore(){},measureText:text=>({width:text.length*7,fontBoundingBoxDescent:3})}
  return {ctx,nodes,get calls(){return calls}}
}
test('fractions use KaTeX glyphs and rules with matching drawing and hit bounds, and cache measurements', t=>{
  const f=fixture(t),view={center:{x:0,y:0},scale:60,width:800,height:600}
  const label={text:'$\\frac{\\alpha}{2}$',anchor:{x:100,y:100},row:1}
  const [layout]=labelLayouts(f.ctx,view,[],[label])
  assert.deepEqual(layout.runs.map(r=>r.text),['α','2',''])
  assert.ok(layout.bounds.bottom>layout.bounds.top)
  assert.equal(hitTestLabels([layout],{x:(layout.bounds.left+layout.bounds.right)/2,y:(layout.bounds.top+layout.bounds.bottom)/2}),layout)
  const drawn=[]
  Object.assign(f.ctx,{fillText:(...args)=>drawn.push(['text',...args]),fillRect:(...args)=>drawn.push(['rule',...args])})
  layout.runs.forEach(run=>drawLabelRun(f.ctx,run,layout.origin.x,layout.origin.y,false))
  assert.deepEqual(drawn.map(a=>a[0]),['text','text','rule'])
  assert.ok(drawn.every(a=>{const x=a[a[0]==='text'?2:1];return x>=layout.bounds.left && x<=layout.bounds.right}))
  labelLayouts(f.ctx,view,[],[label]);assert.equal(f.calls,1)
  assert.deepEqual(f.nodes,[],'temporary measurement elements are removed')
})
test('invalid TeX falls back to visible literal text and removes temporary elements',t=>{
  const f=fixture(t,true),text='$\\badcommand$'
  const measured=measureLabelText(f.ctx,text)
  assert.equal(measured.runs.map(r=>r.text).join(''),text)
  assert.deepEqual(f.nodes,[])
})
test('plain names and existing prime/script labels avoid DOM math layout',t=>{
  const f=fixture(t)
  const measured=measureLabelText(f.ctx,"A_1'")
  assert.equal(f.calls,0)
  assert.ok(measured.runs.some(r=>r.text==='1'))
})
