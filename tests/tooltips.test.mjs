/* Tooltips preserve descriptions, modal ownership, dynamic content, and cleanup. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
import { editorFixture } from './helpers/editor-fixture.mjs'
import { browserFixture, emit } from './helpers/app-fixture.mjs'
const { bindTooltips } = await import(moduleUrl('src/ui/tooltip.ts'))

function fixture(t) {
  browserFixture(t)
  const doc=editorFixture().panel.ownerDocument,root=doc.createElement('div'),tip=doc.createElement('div')
  tip.id='ui-tooltip'; tip.hidden=true; root.append(tip)
  doc.querySelector=()=>tip
  const timers=new Map();let id=0
  const before={setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout}
  globalThis.setTimeout=fn=>{timers.set(++id,fn);return id};globalThis.clearTimeout=id=>timers.delete(id)
  t.after(()=>Object.assign(globalThis,before))
  const controller=bindTooltips(root);t.after(()=>controller.dispose())
  function control(parent=root){
    const el=doc.createElement('button');el.dataset.tooltip='Help';el.isConnected=true;parent.append(el)
    el.closest=selector=>selector==='[data-tooltip]'?el:selector==='dialog[open]'&&parent.open?parent:null
    return el
  }
  const hover=(el,type='pointerover')=>{const e=new Event(type);Object.defineProperty(e,'target',{value:el});root.dispatchEvent(e)}
  const flush=()=>{const callbacks=[...timers.values()];timers.clear();callbacks.forEach(fn=>fn())}
  return {doc,root,tip,control,hover,flush,controller,timers}
}

test('show/hide adds only its own ARIA description and reads the latest tooltip text',t=>{
  const f=fixture(t),button=f.control();button.setAttribute('aria-describedby','existing')
  f.hover(button);button.dataset.tooltip='Updated before display';f.flush()
  assert.equal(f.tip.textContent,'Updated before display');assert.equal(button.getAttribute('aria-describedby'),'existing ui-tooltip')
  button.setAttribute('aria-describedby','existing ui-tooltip added')
  emit(f.root,'pointerdown');assert.equal(button.getAttribute('aria-describedby'),'existing added');assert.equal(f.tip.hidden,true)
  button.dataset.tooltip='';f.hover(button,'focusin');f.flush();assert.equal(f.tip.hidden,true)
})

test('modal close returns the shared tooltip to its owner and cancelled delays cannot show detached controls',t=>{
  const f=fixture(t),dialog=f.doc.createElement('dialog');dialog.tagName='DIALOG';dialog.open=true;f.root.append(dialog)
  const button=f.control(dialog);f.hover(button,'focusin');f.flush()
  assert.equal(f.tip.parentElement,dialog)
  emit(f.root,'close');assert.equal(f.tip.parentElement,f.root);assert.equal(f.tip.hidden,true)
  f.hover(button);button.isConnected=false;f.flush();assert.equal(f.tip.hidden,true)
  button.isConnected=true;dialog.open=false;f.hover(button);f.flush();assert.equal(f.tip.hidden,true)
  dialog.open=true;f.hover(button);f.controller.dispose();f.flush();assert.equal(f.tip.hidden,true);assert.equal(f.timers.size,0)
})
