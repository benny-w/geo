/* Suggestions select function names without changing source until explicitly accepted. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { functionSuggestions } = await import(moduleUrl('src/language/suggestions.ts'))
const { defaultSettings, updateSettings } = await import(moduleUrl('src/settings/model.ts'))

test('suggestions locate partial function names, replace suffixes, and exclude quoted text and definitions', () => {
 const names = text => functionSuggestions(text, text.length)?.names ?? []
 assert.ok(names('Perp').includes('PerpendicularLine'))
 assert.ok(names('A=Cir').includes('Circle'))
 assert.ok(names('Restrict(P,IsCol').includes('IsCollinear'))
 assert.ok(!names('Angle(A,B,C)==sin').includes('Sinh'))
 const completion = functionSuggestions('A=Circl(A,2)', 5)
 assert.equal(completion.start, 2); assert.equal(completion.end, 7); assert.ok(completion.names.includes('Circle'))
 for (const text of ['Graph("Cir', 'Restrict(P,"IsCol', "A'Cir", 'A.Cir']) assert.deepEqual(names(text), [])
 assert.equal(functionSuggestions('Cir = 4', 3), undefined)
 assert.equal(functionSuggestions('Circle', 6, 3), undefined)
 assert.equal(names('Circle').includes('Circle'), false)
 assert.ok(names('c').length <= 5)
})

test('custom aliases appear in suggestions and removing them removes completion candidates', t => {
 t.after(() => updateSettings(defaultSettings()))
 const next = defaultSettings(); next.aliases = { Circ: 'Circle' }; updateSettings(next)
 assert.ok(functionSuggestions('Cir',3).names.includes('Circ'))
 updateSettings(defaultSettings())
 assert.equal(functionSuggestions('Cir',3).names.includes('Circ'), false)
})
