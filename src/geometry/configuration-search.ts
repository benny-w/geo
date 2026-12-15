/* Bounded multi-start Levenberg–Marquardt search over dimensionless inputs.
 * Finite differences, damping, and step limits handle singular/underdetermined
 * systems; deterministic dispersed restarts escape local minima and singular seeds.
 */
import { dampedLeastSquaresStep } from './damped-system'
import { conditionsHold, restrictionPrecision } from './conditions'
import { projectionImproves, projectionResidual, projectionValue, projectionWeights } from './projection-metric'
import type { ConditionResidual } from './types'
import type { ConfigurationSymmetries } from './configuration-equivalence'
import { configurationTangent, continuationStep, type ConfigurationTangent } from './configuration-continuation'

export const configurationLimit = 20

interface FeasibleSeed {
  coordinates: number[]
  residuals: readonly ConditionResidual[]
  restart: number
  tangent?: ConfigurationTangent | null
}

export interface ConfigurationSearchOptions extends ConfigurationSymmetries {
  limit?: number
  restarts?: number
  maxEvaluations?: number
  cancelled?: () => boolean
  yieldControl?: () => Promise<void>
  onProgress?: (fraction: number) => void
}

interface ConfigurationStarts {
  preferred?: readonly number[][]
  center?: readonly number[]
  spread?: readonly number[]
  takeAlternative?: (restart: number) => readonly number[] | undefined
}

const primes = [2]

// Halton samples spread restarts across all coordinates without random global state.
function dispersed(start: number, dimension: number): number {
  while (primes.length <= dimension) {
    let candidate = primes.at(-1)! + 1
    while (primes.some(p => p * p <= candidate && candidate % p === 0)) candidate++
    primes.push(candidate)
  }
  const base = primes[dimension]
  let fraction = 0, weight = 1, index = start + 1
  while (index) { weight /= base; fraction += (index % base) * weight; index = Math.floor(index / base) }
  return 2 * fraction - 1
}

export async function configurationSearch(
  dimensions: number,
  test: (coordinates: readonly number[], restart: number, starting: boolean) => readonly ConditionResidual[] | undefined,
  accept: (coordinates: readonly number[], restart: number) => boolean,
  options: ConfigurationSearchOptions = {},
  starts: ConfigurationStarts = {},
): Promise<void> {
  const limit = Math.max(1, Math.min(configurationLimit, options.limit ?? configurationLimit))
  const budget = options.maxEvaluations ?? 48000
  const restarts = options.restarts ?? 256
  let evaluations = 0, found = 0
  let restartProgress = 0, reportedPercent = -1
  function report(fraction: number) {
    const percent = Math.floor(Math.max(0, Math.min(1, fraction)) * 100)
    if (percent <= reportedPercent || options.cancelled?.()) return
    reportedPercent = percent
    options.onProgress?.(percent / 100)
  }
  const reportWork = () => report(Math.min(0.99, Math.max(evaluations / Math.max(1, budget), restartProgress)))
  const stopped = () => !!options.cancelled?.() || evaluations >= budget || found >= limit
  const sample = (x: readonly number[], restart: number, starting = false) => {
    if (stopped()) return undefined
    evaluations++
    const residuals = test(x, restart, starting)
    reportWork()
    return residuals?.length && residuals.every(r => Number.isFinite(r.value)) ? residuals : undefined
  }
  const seeds: FeasibleSeed[] = []

  async function differences(x: readonly number[], raw: readonly ConditionResidual[], restart: number,
    vector: (values: readonly ConditionResidual[]) => number[], central = false): Promise<number[][] | undefined> {
    const base = vector(raw), columns: number[][] = []
    for (let j = 0; j < dimensions && !stopped(); j++) {
      if (j % 8 === 0) await options.yieldControl?.()
      if (stopped()) return undefined
      // Forward differences need smaller probes near coincident points and sharp
      // angle changes. Central differences cancel their leading truncation error.
      const h = (central ? 1e-5 : 1e-7) * Math.max(1, Math.abs(x[j]))
      const next = [...x]; next[j] += h
      const plus = sample(next, restart)
      next[j] = x[j] - h
      const minus = central || plus?.length !== raw.length ? sample(next, restart) : undefined
      const a = plus?.length === raw.length ? vector(plus) : undefined
      const b = minus?.length === raw.length ? vector(minus) : undefined
      columns.push(a && b ? a.map((v, i) => (v - b[i]) / (2 * h)) :
        a ? a.map((v, i) => (v - base[i]) / h) : b ? b.map((v, i) => (base[i] - v) / h) : base.map(() => 0))
    }
    return stopped() ? undefined : columns
  }

  async function continueFromSolution(attempt: number): Promise<FeasibleSeed | undefined> {
    const available = seeds.filter(seed => seed.tangent !== null)
    if (!available.length || !dimensions) return undefined
    const seed = available[attempt % available.length]
    if (seed.tangent === undefined) {
      const signed = (values: readonly ConditionResidual[]) => values.map((r, i) =>
        projectionValue(r) * (r.normalization ?? 1) / (seed.residuals[i].normalization ?? 1))
      const columns = await differences(seed.coordinates, seed.residuals, seed.restart, signed, true)
      if (!columns) return undefined
      seed.tangent = configurationTangent(seed.residuals, columns) ?? null
    }
    if (!seed.tangent) return undefined
    for (let direction = 0; direction < 4 && !stopped(); direction++) {
      const desired = Array.from({ length: dimensions }, (_, j) => dispersed(attempt * 4 + direction + 1, j))
      const step = continuationStep(seed.tangent, desired, [0.15, 0.35, 0.75, 1.5][attempt % 4])
      if (!step) continue
      // Vary the stride as well as direction; fixed steps can cycle on 1D families.
      const stride = 0.75 + 0.25 * dispersed(attempt * 4 + direction + 1, dimensions)
      for (let backtrack = 0; backtrack < 12 && !stopped(); backtrack++) {
        if (backtrack % 4 === 0) await options.yieldControl?.()
        const coordinates = seed.coordinates.map((v, j) => v + step[j] * stride * 2 ** -backtrack)
        const residuals = sample(coordinates, seed.restart)
        if (residuals) return { coordinates, residuals, restart: seed.restart }
      }
    }
    return undefined
  }

  const preferred = [Array<number>(dimensions).fill(0), ...(starts.preferred ?? [])]
  const radii = [0.5, 1, 0.25, 2, 0.125, 4, 8, 16]
  let globalRestart = 0, continuationAttempt = 0, alternativeId = -1, retryInitial = false
  report(0)
  for (let restart = 0; restart < restarts && !stopped(); restart++) {
    restartProgress = restart / Math.max(1, restarts)
    reportWork()
    await options.yieldControl?.()
    // Discrete alternatives reuse the start coordinates and get a separate
    // identity for their local solve. Leave regular attempts for global seeds.
    const alternative = restart > 0 && (!dimensions || restart % 4 === 1 || restart % 4 === 2)
      ? starts.takeAlternative?.(alternativeId) : undefined
    if (!dimensions && restart > 0 && !alternative) break
    // Reserve global starts even when a known family can supply many tangents.
    const nearby = !alternative && globalRestart >= preferred.length && restart % 2 === 1
      ? await continueFromSolution(continuationAttempt++) : undefined
    const retry = retryInitial && !found && !nearby && !alternative
    if (!alternative) retryInitial = false
    const branch = alternative ? alternativeId-- : nearby?.restart ?? (retry ? 0 : globalRestart++)
    const dispersedIndex = branch - preferred.length
    let x = alternative ?? nearby?.coordinates ?? preferred[branch] ??
      Array.from({ length: dimensions }, (_, j) => {
        const centered = dispersedIndex % 3 !== 2
        const radius = radii[dispersedIndex % radii.length]
        return (centered ? starts.center?.[j] ?? 0 : 0) +
          radius * (centered ? starts.spread?.[j] ?? 1 : 1) * dispersed(dispersedIndex, j)
      })
    let raw = nearby?.residuals ?? sample(x, branch, !retry)
    if (!raw) continue
    // Freeze normalization within a solve: varying scales must not create descent
    // merely by inflating the denominator of an unsatisfied comparison.
    const scales = raw.map(r => r.normalization ?? 1)
    const hasInequality = raw.some(r => r.relation === 'lessEqual' && !r.discrete)
    if (!restart && hasInequality) retryInitial = true
    // A violated inequality can dominate the correction at one scale and barely
    // affect it at another. Try locally balanced corrections as well as fixed scales.
    const balance = !nearby && (retry || Math.abs(branch) % 3 === 1)
    let weights = scales.map(() => 1)
    const vector = (values: readonly ConditionResidual[]) => values.map((r, i) =>
      projectionResidual(r) * (r.normalization ?? 1) / scales[i])
    let r = vector(raw), damping = 1e-3
    let columns: number[][] | undefined
    // Give shallow starts a chance across the whole domain before spending
    // longer on any one basin. Keep extra correction time for the live diagram,
    // continuation, and periodic deeper starts.
    const iterations = nearby || !alternative && branch < preferred.length || branch % 5 === 0 ? 90 : 28
    for (let iteration = 0; iteration < iterations && !stopped(); iteration++) {
      restartProgress = (restart + iteration / iterations) / Math.max(1, restarts)
      reportWork()
      if (iteration % 3 === 0) await options.yieldControl?.()
      if (stopped()) break
      if (conditionsHold(raw, restrictionPrecision)) {
        if (accept(x, branch)) {
          found++
          seeds.push({ coordinates: [...x], residuals: raw, restart: branch })
        }
        break
      }
      if (!dimensions) break
      // Rejected steps only change damping. Reuse their Jacobian until x moves.
      if (!columns) {
        columns = await differences(x, raw, branch, vector)
        if (columns && balance) {
          weights = projectionWeights(columns)
          columns = columns.map(column => column.map((v, i) => v * weights[i]))
        }
      }
      if (!columns || stopped()) break
      const delta = dampedLeastSquaresStep(columns, balance ? r.map((v, i) => v * weights[i]) : r, damping)
      if (!delta) break
      const length = Math.hypot(...delta), factor = Math.min(1, 8 / (length || 1))
      const trial = x.map((v, j) => v + delta[j] * factor)
      const values = sample(trial, branch)
      const next = values?.length === r.length ? vector(values) : undefined
      if (values && next && projectionImproves(r, next, weights)) {
        x = trial; raw = values; r = next
        columns = undefined
        damping = Math.max(1e-12, damping / 3)
      } else {
        damping *= 10
        if (damping > 1e10) break
      }
    }
  }
  report(1)
}
