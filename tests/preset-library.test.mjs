/* Preset families share identity/collision rules while retaining payload-specific validators. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { validateCustomPresets } = await import(moduleUrl('src/settings/presets.ts'))
const { validateAsymptotePresets, defaultAsymptoteDefaults } = await import(moduleUrl('src/settings/asymptote.ts'))
const { appearancePresets } = await import(moduleUrl('src/presentation/appearance-defaults.ts'))
const { uniquePresetName } = await import(moduleUrl('src/settings/preset-library.ts'))

for(const [family,validate,data,builtin] of [
  ['Canvas',validateCustomPresets,{appearance:appearancePresets.Classic},'Classic'],
  ['Asymptote',validateAsymptotePresets,{defaults:defaultAsymptoteDefaults()},'Default'],
]) test(`${family} presets enforce the same naming, limits, immutable output, and uniqueness rules`,()=>{
  const entry={id:'custom:a',name:'  Mine  ',...data}
  assert.equal(validate([entry])[0].name,'Mine')
  assert.equal(entry.name,'  Mine  ')
  for(const changes of [{name:''},{name:'x'.repeat(81)},{name:builtin.toUpperCase()},{id:'builtin:other'},{id:'custom:'+ 'x'.repeat(128)}]) {
    assert.equal(validate([{...entry,...changes}]),undefined)
  }
  assert.equal(validate([entry,{...entry,id:'custom:b',name:'MINE'}]),undefined)
  assert.equal(validate([entry,{...entry,name:'Other'}]),undefined)
  assert.equal(validate(Array.from({length:101},(_,i)=>({...entry,id:`custom:${i}`,name:`Preset ${i}`}))),undefined)
})

test('collision suffixes retain the name limit and ignore case in both libraries',()=>{
  const name='x'.repeat(80),second='x'.repeat(78)+' 2'
  assert.equal(uniquePresetName(name,[{name:name.toUpperCase()},{name:second}]),'x'.repeat(78)+' 3')
})
