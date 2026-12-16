/* Extra deterministic starts for failed restrictions. Each trial yields first,
 * so cancellation never leaves a long numerical solve running on the UI thread.
 */
import { conditionsHold, restrictionPrecision } from './conditions'
import { dampedLeastSquaresStep } from './damped-system'
import { jointDimensionLimit, jointResidualLimit, type ProjectionBounds } from './joint-projection'
import type { ConditionResidual } from './types'
import { projectionImproves, projectionResidual, projectionWeights } from './projection-metric'
import { alternateRoots } from './alternate-roots'

interface Trial<T> { residuals: readonly ConditionResidual[]; value: T }
interface Sample<T> extends Trial<T> { x: number[]; signed: number[]; loss: number }
export const idleEvaluationLimit = 512
const dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, v, i) => sum + v * b[i], 0)

export function* idleProjection<T>(dimensions: number, test: (x: readonly number[]) => Trial<T> | undefined,
  bounds: readonly ProjectionBounds[], allowance = idleEvaluationLimit, starts?: () => readonly (readonly number[])[]): Generator<void, T | undefined> {
  if (!dimensions || dimensions > jointDimensionLimit) return
  let remaining = Math.min(idleEvaluationLimit, allowance)
  let references: number[] | undefined
  const samples = new Map<string, Sample<T> | undefined>()
  function* sample(coordinates: readonly number[]): Generator<void, Sample<T> | undefined> {
    if (!remaining) return
    const x = coordinates.map((v, j) => Math.max(bounds[j]?.min ?? -Infinity, Math.min(bounds[j]?.max ?? Infinity, v)))
    if (!x.every(Number.isFinite)) return
    const key = x.join(',')
    if (samples.has(key)) return samples.get(key)
    samples.set(key, undefined)
    yield
    remaining--
    const trial = test(x)
    if (!trial?.residuals.length || trial.residuals.length > jointResidualLimit ||
      trial.residuals.some(r => !Number.isFinite(r.value))) return
    references ??= trial.residuals.map(r => r.normalization || 1)
    if (references.length !== trial.residuals.length) return
    const signed = trial.residuals.map((r, i) =>
      projectionResidual(r) * (r.normalization || 1) / references![i])
    const loss = dot(signed, signed)
    const found = Number.isFinite(loss) ? { ...trial, x, signed, loss } : undefined
    samples.set(key, found)
    return found
  }
  let acceptable: T | undefined
  const seeds = (starts?.() ?? []).slice(0, Math.min(8, Math.floor(remaining / 4)))
  const reserved = Math.floor(remaining / 2)
  let rootBase: Sample<T> | undefined
  for (let seed = -seeds.length; seed < 24 && remaining > dimensions + 2; seed++) {
    const radius = seed > 0 ? [0.25, 1, 0.05, 4, 16, 64, 256, 1024][Math.floor((seed - 1) / 3)] : 0
    const start = seeds[seed + seeds.length] ?? Array.from({ length: dimensions }, (_, j) => {
      const spread = Math.sin((seed + 1) * (j + 1) * 2.399963229728653)
      const domain = bounds[j]
      return seed && Number.isFinite(domain?.min) && Number.isFinite(domain?.max)
        ? domain.min + (0.5 + 0.49 * spread) * (domain.max - domain.min) : radius * spread
    })
    const initial = yield* sample(start)
    if (!initial) continue
    if (seed === 0) rootBase = initial
    let current: Sample<T> = initial
    let damping = 1e-4, trust = Math.max(4, seed < 0 ? Math.hypot(...initial.x) / 2 : radius * 2)
    let columns: number[][] | undefined
    const stop = seed < 0 ? Math.max(remaining - Math.max(24, 6 * dimensions), reserved) : 0
    for (let iteration = 0; iteration < 40 && remaining > stop + dimensions + 2; iteration++) {
      if (conditionsHold(current.residuals)) acceptable = current.value
      if (conditionsHold(current.residuals, restrictionPrecision)) return current.value
      if (current.residuals.some(row => row.discrete && row.satisfied === undefined) &&
        conditionsHold(current.residuals.filter(row => !row.discrete), restrictionPrecision)) break
      if (!columns) {
        columns = []
        for (let j = 0; j < dimensions; j++) {
          const h = Math.max(1e-6, 32 * Number.EPSILON * Math.abs(current.x[j]))
          const x = [...current.x]; x[j] += h
          let next = yield* sample(x)
          if (!next || next.x[j] === current.x[j]) { x[j] = current.x[j] - h; next = yield* sample(x) }
          const dx = next ? next.x[j] - current.x[j] : 0
          columns.push(current.signed.map((v, i) => next && dx ? (next.signed[i] - v) / dx : 0))
        }
      }
      const weights = projectionWeights(columns)
      const active = columns.map(column => column.map((v, i) => v * weights[i]))
      const residual = current.signed.map((v, i) => v * weights[i])
      const magnitude = Math.max(...active.map(c => dot(c, c)))
      if (!magnitude || !Number.isFinite(magnitude)) break
      const step = dampedLeastSquaresStep(active, residual, damping, magnitude)
      if (!step) break
      const factor = Math.min(1, trust / (Math.hypot(...step) || 1))
      const next: Sample<T> | undefined = yield* sample(current.x.map((v, j) => v + factor * step[j]))
      if (next && projectionImproves(current.signed, next.signed, weights)) {
        current = next; columns = undefined; damping = Math.max(1e-12, damping / 5); trust *= 2
      }
      else if ((damping *= 10) > 1e6) break
    }
    if (current && conditionsHold(current.residuals)) return current.value
    if (seed === 0 && rootBase && remaining > 48) {
      const stop = Math.max(24, remaining - 256)
      const scout = alternateRoots(rootBase, function* (x) {
        if (remaining <= stop) return undefined
        const found = yield* sample(x)
        if (found && conditionsHold(found.residuals)) acceptable = found.value
        return found
      }, bounds, rootBase.x, () => remaining > stop && acceptable === undefined)
      yield* scout
      if (acceptable !== undefined) return acceptable
    }
  }
  return acceptable
}
