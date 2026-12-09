/* Shared numerical foundations retain each constraint entry point's behavior. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'

const { dampedLeastSquaresStep } = await import(moduleUrl('src/geometry/damped-system.ts'))
const { conditionsHold } = await import(moduleUrl('src/geometry/conditions.ts'))
const { jointProjection } = await import(moduleUrl('src/geometry/joint-projection.ts'))
const { idleProjection } = await import(moduleUrl('src/geometry/idle-projection.ts'))
const { locusProjection } = await import(moduleUrl('src/geometry/locus-projection.ts'))
const { restrictionSearch } = await import(moduleUrl('src/geometry/restriction-search.ts'))
const { configurationSearch } = await import(moduleUrl('src/geometry/configuration-search.ts'))
const { createDocument } = await import(moduleUrl('src/document/model.ts'))
const { restrictionPlans, restrictionArguments } = await import(moduleUrl('src/restriction-tools.ts'))

function near(actual, expected, epsilon = 1e-9) {
  assert.equal(actual.length, expected.length)
  actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) <= epsilon, `${actual} != ${expected}`))
}

test('damped corrections solve overdetermined and underdetermined systems with the same minimum-norm convention', () => {
  near(dampedLeastSquaresStep([[1, 0, 1], [0, 1, 1]], [-2, -3, -5], 0), [2, 3])
  near(dampedLeastSquaresStep([[1], [2], [0]], [-5], 0), [1, 2, 0])
  near(dampedLeastSquaresStep([[1], [1]], [-1], 2), [0.25, 0.25])
  assert.equal(dampedLeastSquaresStep([], [-1], 1), undefined)
  assert.equal(dampedLeastSquaresStep([[0]], [-1], 0), undefined)
})

test('sensitivity normalization preserves useful corrections for very small geometric derivatives', () => {
  const ordinary = dampedLeastSquaresStep([[1]], [-3], 1e-4)
  const tiny = dampedLeastSquaresStep([[1e-12]], [-3e-12], 1e-4, 1e-24)
  near(tiny, ordinary)
  assert.ok(tiny[0] > 2.99)
})

async function solve(kind, residuals) {
  const evaluate = x => ({ residuals: residuals(x), value: x })
  if (kind === 'joint') return jointProjection(2, evaluate, [0, 0])
  if (kind === 'idle') {
    const search = idleProjection(2, evaluate, [])
    let step
    do { step = search.next() } while (!step.done)
    return step.value
  }
  if (kind === 'configuration') {
    let found
    await configurationSearch(2, x => residuals(x), x => { found = x; return true }, { limit: 1, restarts: 1 })
    return found
  }
  const origin = { x: 0, y: 0 }
  const testPoint = point => residuals([point.x, point.y])
  if (kind === 'locus') {
    const found = locusProjection(testPoint).nearest(origin, origin)
    return found && [found.x, found.y]
  }
  const curve = { equation: { kind: 'line', line: { a: 1, b: -1, c: 0 } },
    parameterization: { kind: 'line', origin, direction: { x: 16, y: 16 } } }
  const input = { ...origin, parameters: [{ kind: 'line', value: 0 }] }
  const found = restrictionSearch(curve, testPoint, input).nearest(input, input, input, false, true)
  return found && [found.x, found.y]
}

test('live corrections, idle recovery, curve restrictions, and discovery treat Boolean gates as filters without derivative walls', async () => {
  const residuals = ([x, y], allowed = true) => [
    { value: (x - 2) ** 2, relation: 'equal' },
    { value: y - x, relation: 'equal' },
    { value: allowed && x > 1.9 ? 0 : 1e100, relation: 'equal', discrete: true },
  ]
  for (const kind of ['joint', 'idle', 'configuration', 'locus', 'curve']) {
    const found = await solve(kind, residuals)
    assert.ok(found, `${kind} did not correct the smooth equations`)
    assert.ok(conditionsHold(residuals(found)), `${kind} accepted an invalid candidate`)
    assert.equal(await solve(kind, x => residuals(x, false)), undefined, `${kind} bypassed the Boolean gate`)
  }
})

test('restriction tool source and configuration conditions retain the same numeric and predicate semantics', async () => {
  const condition = 'P.x==sqrt(2) && IsCoincident(P,(sqrt(2),sqrt(3)))'
  const plans = restrictionPlans(), plan = plans.findIndex(plan => plan.restriction.kind === 'custom')
  const args = restrictionArguments({ plans, plan, values: [['P'], [condition]],
    restriction: { choosing: false, comparison: '==', negated: false } })
  const live = createDocument(`P=(4,5)\nRestrict(${args.join(', ')})`)
  assert.deepEqual(live.result.errors, [])
  const search = createDocument('P=(4,5)'), before = search.snapshot()
  const [candidate] = await search.configurations(condition, { limit: 1 })
  assert.ok(candidate)
  assert.deepEqual(search.snapshot(), before, 'discovery changed the live document')
  search.restore(candidate)
  const point = doc => doc.result.variables.get('P').point
  near([point(search).x, point(search).y], [point(live).x, point(live).y], 1e-7)
})
