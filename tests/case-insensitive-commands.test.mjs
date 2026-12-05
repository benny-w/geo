/* Command casing is normalized before syntax-specific preparation and evaluation. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { parseStatement } = await import(moduleUrl('src/language/parser.ts'))
const { runProgram } = await import(moduleUrl('src/language/program.ts'))
const { functionNames, canonicalFunctionNames } = await import(moduleUrl('src/language/builtins.ts'))
const { functionCatalog } = await import(moduleUrl('src/language/function-catalog.ts'))
const { functionSignatures, functionSignatureHelp } = await import(moduleUrl('src/language/signatures.ts'))
const { defaultSettings, getSettings, updateSettings, aliasError, validateSettings } = await import(moduleUrl('src/settings/model.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const mixed = name => [...name].map((letter, i) => i % 2 ? letter.toUpperCase() : letter.toLowerCase()).join('')
function preferences(t) {
 updateSettings(defaultSettings())
 t.after(() => updateSettings(defaultSettings()))
}

test('every registered built-in and default alias accepts all capitalization styles and retains hints', t => {
 preferences(t)
 assert.deepEqual(Object.keys(functionCatalog).sort(), [...canonicalFunctionNames].sort())
 for (const name of functionNames) {
  const canonical = parseStatement(`${name}()`).expression.name
  for (const spelling of [name.toLowerCase(), name.toUpperCase(), mixed(name)]) {
   assert.equal(parseStatement(`${spelling}()`).expression.name, canonical, spelling)
   assert.deepEqual(functionSignatures(spelling), functionSignatures(name).map(text => spelling + text.slice(name.length)), spelling)
  }
 }
})

test('mixed-case built-ins evaluate nested calls, graph numeric functions, lists, and default aliases', t => {
 preferences(t)
 const source = 'A=(0,0)\nB=(3,4)\nc=cIrClE(A,5)\np=pOiNt(c)\ng=gRaPh("y=SQRT(4)*x+AbS(-2)")\nd=dIsT(A,B)\ne=DiStAnCe(A,B)\na=mEaSuReDaNgLe(B,A,(1,0))\nb=lIeSoN(B,c)\nv=[sIn(30),CoS(60),aBs(-3),SqRt(9)]\nw=tAnGeNtLiSt(B,c)'
 const result = runProgram(source)
 assert.deepEqual(result.errors, [])
 assert.equal(result.variables.get('d').value, 5)
 assert.deepEqual(result.variables.get('d'), result.variables.get('e'))
 assert.equal(result.variables.get('g').equation.kind, 'line')
 assert.equal(result.editablePoints.get(4), 4)
 assert.equal(result.variables.get('w').items.length, 1)
 assert.equal(result.variables.get('v').items[2].value, 3)
 // Identifiers retain their original, case-sensitive meaning.
 assert.equal(runProgram('A=2\na=3\nA+a').lineValues.get(3).value, 5)
})

test('custom aliases normalize Point, Slider, Graph, and quoted Restrict calls before preparation', t => {
 preferences(t)
 const settings = defaultSettings()
 settings.aliases = { Pt: 'pOiNt', G: 'gRaPh', Adjust: 'rEsTrIcT', Slide: 'sLiDeR', Metric: 'dIsT' }
 assert.equal(updateSettings(settings), true)
 assert.equal(getSettings().aliases.Metric, 'Distance')
 const document = createDocument('A=pT()\ns=SLIDE(0,5,1)\nc=g("x^2+y^2=4")\nB=pt(c)\nADJUST(A,"MeTrIc(A,(0,0))==2")\ng=LiNe(A,(0,0))')
 assert.deepEqual(document.result.errors, [])
 assert.ok(Math.abs(Math.hypot(...Object.values(document.getPoint('A'))) - 2) < 1e-7)
 assert.equal(document.result.sliders.length, 1)
 assert.equal(document.result.restrictedPoints.has(1), true)
 const move = document.beginPointMove(4)
 assert.equal(move.constrained, true)
 const source = document.source
 move.move({ x: 0, y: 3 })
 assert.ok(Math.hypot(document.getPoint('B').x, document.getPoint('B').y - 2) < 1e-12)
 assert.equal(document.source, source)
 move.cancel()
 const hint = 'mEtRiC('
 assert.equal(functionSignatureHelp(hint, hint.length).name, 'mEtRiC')
})

test('disabled default aliases stay disabled in every case and can be reassigned', t => {
 preferences(t)
 const settings = defaultSettings(); settings.disabledBuiltinAliases = ['Dist']
 updateSettings(settings)
 for (const spelling of ['Dist', 'dist', 'DIST', 'dIsT']) {
  assert.equal(runProgram(`${spelling}((0,0),(3,4))`).errors.length, 1)
  assert.deepEqual(functionSignatures(spelling), [])
 }
 settings.aliases = { DIST: 'Circle' }; updateSettings(settings)
 assert.deepEqual(runProgram('c=dist((0,0),2)').errors, [])
 assert.equal(runProgram('c=dIsT((0,0),2)').variables.get('c').kind, 'curve')
 assert.equal(runProgram('distance((0,0),(3,4))').lineValues.get(1).value, 5)
})

test('case-insensitive alias collisions are rejected without changing active settings', t => {
 preferences(t)
 for (const aliases of [{ Pt: 'Point', pT: 'Circle' }, { LINE: 'Point' }, { sQrT: 'Circle' }]) {
  assert.ok(aliasError(aliases))
  assert.equal(validateSettings({ ...defaultSettings(), aliases }), undefined)
  assert.equal(updateSettings({ ...defaultSettings(), aliases }), false)
  assert.deepEqual(getSettings().aliases, {})
 }
 assert.equal(runProgram('madeUpCommand()\n(3,4)').graphs.length, 1)
})


test('recased default aliases remain usable, with one spelling in the configured library', async t => {
 preferences(t)
 const { configuredFunctionAliases } = await import(moduleUrl('src/language/function-aliases.ts'))
 const settings = defaultSettings(); settings.disabledBuiltinAliases = ['Dist']; settings.aliases = { dIsT: 'Distance' }
 assert.equal(updateSettings(settings), true)
 assert.equal(runProgram('DIST((0,0),(3,4))').lineValues.get(1).value, 5)
 assert.ok(functionSignatures('dist').length)
 const configured = configuredFunctionAliases({ DIST: 'Circle' }, [])
 assert.deepEqual(Object.keys(configured).filter(name => name.toLowerCase() === 'dist'), ['DIST'])
})


test('renaming and copying preserve references inside recased and aliased graph/restriction strings', async t => {
 preferences(t)
 const { copyDocument, preparePaste } = await import(moduleUrl('src/document/clipboard.ts'))
 const { renameReferences } = await import(moduleUrl('src/language/rename.ts'))
 const settings = defaultSettings(); settings.aliases = { Plot: 'Graph', Hold: 'Restrict' }; updateSettings(settings)
 for (const [graph, restrict] of [['gRaPh', 'rEsTrIcT'], ['pLoT', 'hOlD']]) {
  const source = `A=(2,3)\ng=${graph}("y=A.x")\n${restrict}(A,"A.y==3")`
  const document = createDocument(source)
  assert.deepEqual(document.result.errors, [])
  const copied = copyDocument(document.snapshot(), document.result, new Set([1, 2]))
  document.restore(preparePaste(document.snapshot(), copied.fragment).document)
  assert.deepEqual(document.result.errors, [])
  assert.ok(document.source.includes(`${graph}("y=A_{1}.x")`))
  assert.ok(document.source.includes(`${restrict}(A_{1},"A_{1}.y==3")`))
  assert.equal(typeof document.renameObject(1, 'B'), 'object')
  assert.deepEqual(document.result.errors, [])
  assert.ok(document.source.includes(`${graph}("y=B.x")`))
  assert.ok(document.source.includes(`${restrict}(B,"B.y==3")`))
 }
 assert.equal(renameReferences('Other("A")', 'A', 'B'), 'Other("A")')
})
