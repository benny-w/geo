/* Regression for dependency-graph duplication in the test loader. */
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

test('test modules share compact file URLs rather than recursively embedded dependency sources', async () => {
  const url = moduleUrl('src/language/program.ts')
  assert.equal(moduleUrl('src/language/program.ts'), url)
  assert.ok(url.startsWith('file:'))
  assert.ok(statSync(new URL(url)).size < 30000)
  assert.equal(readFileSync(new URL(url), 'utf8').includes('data:text/javascript'), false)
  const program = await import(url)
  const result = program.runProgram('P=(1,2)\nQ=P')
  assert.deepEqual(result.errors, [])
  assert.equal(result.variables.get('P'), result.variables.get('Q'))
})
