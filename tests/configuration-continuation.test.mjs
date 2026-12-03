/* Feasible-family exploration preserves equality loci, tight domains and budgets. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { configurationSearch } = await import(moduleUrl('src/geometry/configuration-search.ts'))
const { configurationTangent, continuationStep } = await import(moduleUrl('src/geometry/configuration-continuation.ts'))

test('continuation discovers twenty points on a curved locus with a narrow valid evaluation domain', async () => {
  const solutions = []
  let calls = 0
  const residual = ([x, y]) => x * x + (y - 1) ** 2 - 1
  await configurationSearch(2, x => {
    calls++
    const value = residual(x)
    return Math.abs(value) <= 1e-4 ? [{ value, relation: 'equal' }] : undefined
  }, x => {
    assert.ok(Math.abs(residual(x)) < 1e-8)
    if (solutions.some(p => Math.hypot(p[0] - x[0], p[1] - x[1]) < 1e-4)) return false
    solutions.push([...x])
    return true
  }, { maxEvaluations: 3000 })
  assert.equal(solutions.length, 20)
  assert.ok(calls <= 3000)
})

test('redundant equalities leave a tangent and tight inequality slacks bound its step', () => {
  const residuals = [{ value: 0, relation: 'equal' }, { value: 0, relation: 'equal' },
    { value: 0, relation: 'lessEqual' }, { value: -1e-4, relation: 'lessEqual' }]
  // x=0, 2x=0, y>=0, y<=0.0001.
  const frame = configurationTangent(residuals, [[1, 2, 0, 0], [0, 0, -1, 1]])
  assert.ok(frame)
  const step = continuationStep(frame, [1, -1], 1)
  assert.ok(step)
  assert.ok(Math.abs(step[0]) < 1e-12)
  assert.ok(step[1] > 0 && step[1] < 1e-4)
  assert.equal(configurationTangent([{ value: 0, relation: 'equal' }, { value: 0, relation: 'equal' }], [[1, 0], [0, 1]]), undefined)
})

test('the cap is twenty even when a caller requests more', async () => {
  let found = 0
  await configurationSearch(1, () => [{ value: 0, relation: 'equal' }], () => { found++; return true }, { limit: 100 })
  assert.equal(found, 20)
})

test('cancellation during continuation stops samples and leaves progress incomplete', async () => {
  let found = 0, calls = 0, yields = 0, cancelled = false
  const progress = []
  await configurationSearch(2, () => { calls++; return [{ value: 0, relation: 'equal' }] }, () => { found++; return true }, {
    maxEvaluations: 500, cancelled: () => cancelled, onProgress: value => progress.push(value),
    async yieldControl() { if (found && ++yields >= 3) cancelled = true },
  })
  assert.ok(cancelled)
  assert.equal(found, 1)
  assert.ok(calls < 500)
  assert.ok(progress.at(-1) < 1)
})
