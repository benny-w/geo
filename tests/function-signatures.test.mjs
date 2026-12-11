/* Function argument hints follow supported overloads, aliases, and nested call context. */
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {moduleUrl} from './helpers/load-source.mjs'
const {functionSignatures,functionSignatureHelp}=await import(moduleUrl('src/language/signatures.ts'))
const {functionNames,canonicalFunctionNames}=await import(moduleUrl('src/language/builtins.ts'))
const {builtinFunctionAliases}=await import(moduleUrl('src/language/function-aliases.ts'))
const {functionSuggestions}=await import(moduleUrl('src/language/suggestions.ts'))
const {defaultSettings,updateSettings}=await import(moduleUrl('src/settings/model.ts'))

test('every built-in has argument hints, including all triangle-center overloads',()=>{
 for(const name of functionNames)assert.ok(functionSignatures(name).length>0,name)
 assert.deepEqual(functionSignatures('Orthocenter'),[
  'Orthocenter(<Point>, <Point>, <Point>)','Orthocenter(<Region>)','Orthocenter(<Polygon>)'])
 assert.deepEqual(functionSignatures('Point'),['Point()','Point(<Curve>)'])
 assert.deepEqual(functionSignatures('Foot'),[
  'Foot(<Point>, <Line | Ray | Segment>)','Foot(<Point>, <Point>, <Point>)'])
 assert.deepEqual(functionSignatures('IsDistinct'),[
  'IsDistinct(<Point>, <Point>, [<Point>, …])',
  'IsDistinct(<Point>, <Point>, [<Point>, …], <Number>)'])
 assert.equal(functionSignatures('Circle').length,3)
 assert.equal(functionSignatures('Tangent').length,4)
 assert.deepEqual(functionSignatures('constructor'),[])
 assert.deepEqual(functionSignatures('unknown'),[])
})

test('hints recognize exact names, the innermost open call, and row-local syntax',()=>{
 const help=source=>functionSignatureHelp(source,source.length)
 assert.equal(help('A=Orthocenter').name,'Orthocenter')
 assert.equal(help('Orthocenter(A, Circle(').name,'Circle')
 assert.equal(help('Orthocenter(A, Circle(B,2),').name,'Orthocenter')
 assert.equal(help('Orthocenter([A,B][1],').name,'Orthocenter')
 assert.equal(help('Graph("x=y")'),undefined)
 assert.equal(help('Graph("Orthocenter('),undefined)
 assert.equal(help('Orthocenter(A,B,C)'),undefined)
 assert.equal(help('Orthocenter(A,B,C)\nCir'),undefined)
 assert.equal(help('bad@\nOrthocenter(').name,'Orthocenter')
 assert.ok(functionSuggestions('bad@\nCir',8).names.includes('Circle'))
 assert.equal(functionSignatureHelp('Orthocenter',11,4),undefined)
 assert.equal(help("P'Orthocenter"),undefined)
 assert.equal(help('P.Orthocenter'),undefined)
 assert.equal(functionSignatureHelp('Orthocenter=1',11),undefined)
})

test('function aliases show the same overloads under the name the user typed',t=>{
 t.after(()=>updateSettings(defaultSettings()))
 const settings=defaultSettings();settings.aliases={Ortho:'Orthocenter'};updateSettings(settings)
 assert.deepEqual(functionSignatures('Ortho'),[
  'Ortho(<Point>, <Point>, <Point>)','Ortho(<Region>)','Ortho(<Polygon>)'])
 assert.equal(functionSignatureHelp('Ortho(',6).name,'Ortho')
})

test('built-in and custom aliases inherit canonical signatures without separate function entries',t=>{
 t.after(()=>updateSettings(defaultSettings()))
 for(const [alias,canonical] of Object.entries(builtinFunctionAliases)) {
  assert.ok(functionNames.includes(alias))
  assert.ok(!canonicalFunctionNames.includes(alias))
  assert.ok(canonicalFunctionNames.includes(canonical))
  assert.deepEqual(functionSignatures(alias),functionSignatures(canonical).map(text=>text.replace(canonical,alias)))
 }
 const settings=defaultSettings();settings.aliases={D:'Dist',DA:'MeasuredAngle'};updateSettings(settings)
 assert.deepEqual(functionSignatures('D'),functionSignatures('Distance').map(text=>text.replace('Distance','D')))
 assert.deepEqual(functionSignatures('DA'),functionSignatures('DirectedAngle').map(text=>text.replace('DirectedAngle','DA')))
})

test('triangle center tips follow the index argument through overloads, nesting, aliases, and closed calls', t => {
 const tip=source=>functionSignatureHelp(source,source.length)?.tip
 for(const source of ['TriangleCenter(A,B,C,3','TriangleCenter(t,3','TriangleCenter(Region(A,B,C),3)', 'P=TriangleCenter(t,3)']) {
  assert.equal(tip(source),'X(3): Circumcenter',source)
 }
 assert.equal(tip('TriangleCenter(A,B,C,30'),'X(30): Euler infinity point (at infinity; use CP vertices)')
 for(const source of ['TriangleCenter(3','TriangleCenter(A,3,','TriangleCenter(t,3+1','TriangleCenter(t,n','TriangleCenter(t,201','TriangleCenter(t,3.5','// TriangleCenter(t,3','Graph("TriangleCenter(t,3']) assert.equal(tip(source),undefined,source)
 t.after(()=>updateSettings(defaultSettings()))
 const settings=defaultSettings();settings.aliases={TC:'TriangleCenter'};updateSettings(settings)
 assert.equal(tip('TC(t,1'),'X(1): Incenter')
})
