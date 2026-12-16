/* Small simultaneous restriction solves. Every finite difference, retry, and seed
 * shares one budget; no global scans or candidate collections survive a solve.
 */
import { conditionTolerance, conditionsHold, restrictionPrecision } from './conditions'
import { dampedLeastSquaresStep } from './damped-system'
import { configurationTangent } from './configuration-continuation'
import type { ConditionResidual } from './types'
import type { JointDerivatives } from './joint-derivatives'
import { projectionImproves, projectionResidual, projectionValue, projectionWeights } from './projection-metric'
import { alternateRoots } from './alternate-roots'

export const jointEvaluationLimit = 256
export const jointContinuationEvaluationLimit = 80
export const jointDimensionLimit = 16
export const jointResidualLimit = 64
const tolerance = conditionTolerance
const dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, v, i) => sum + v * b[i], 0)
const violation = projectionResidual

interface Trial<T> { residuals: readonly ConditionResidual[]; value: T }
interface Sample<T> extends Trial<T> { x: number[]; signed: ConditionResidual[]; cost: number }
export interface ProjectionBounds { min: number; max: number; probes?: readonly number[] }

export function jointProjection<T>(dimensions: number, test: (x: readonly number[]) => Trial<T> | undefined,
  retained: readonly number[], dragged: readonly number[] = [], bounds: readonly ProjectionBounds[] = [],
  derivatives?: JointDerivatives, continuation = false, starts?: () => readonly (readonly number[])[]): T | undefined {
  if (!dimensions || dimensions > jointDimensionLimit) return undefined
  let remaining = continuation ? jointContinuationEvaluationLimit : jointEvaluationLimit
  let references: number[] | undefined
  let rejected: Sample<T> | undefined
  const samples = new Map<string, Sample<T> | undefined>()
  const sample = (coordinates: readonly number[]): Sample<T> | undefined => {
    const x = coordinates.map((v, j) => bounds[j] ? Math.max(bounds[j].min, Math.min(bounds[j].max, v)) : v)
    if (!remaining || !x.every(Number.isFinite)) return undefined
    const key = x.join(',')
    if (samples.has(key)) return samples.get(key)
    samples.set(key, undefined)
    remaining--
    const trial = test(x)
    if (!trial?.residuals.length || trial.residuals.length > jointResidualLimit ||
      trial.residuals.some(r => !Number.isFinite(r.value))) return undefined
    references ??= trial.residuals.map(r => r.normalization || 1)
    if (trial.residuals.length !== references.length) return undefined
    // Freeze scales for this solve so a changing denominator cannot fake progress.
    const signed = trial.residuals.map((r, i) => ({ ...r,
      value: projectionValue(r) * (r.normalization || 1) / references![i] }))
    const cost = signed.reduce((sum, r) => sum + violation(r) ** 2, 0)
    const found = Number.isFinite(cost) ? { ...trial, x: [...x], signed, cost } : undefined
    if (found && trial.residuals.some(row => row.discrete && row.satisfied === false) &&
      conditionsHold(trial.residuals.filter(row => !row.discrete)) && (!rejected || cost < rejected.cost)) rejected = found
    samples.set(key, found)
    return found
  }
  const valid = (s: Sample<T> | undefined, epsilon = tolerance): boolean => !!s &&
    conditionsHold(s.residuals, epsilon) && (epsilon === tolerance || conditionsHold(s.signed, epsilon))
  const mobility = Array.from({ length: dimensions }, (_, j) => dragged.includes(j) ? 1 / 32 : 1)
  const distance = (s: Sample<T>) => s.x.reduce((sum, v, j) => sum + (v / mobility[j]) ** 2, 0)
  let best: Sample<T> | undefined
  const consider = (s: Sample<T> | undefined) => {
    if (s && valid(s) && (!best ||
      valid(s, restrictionPrecision) && !valid(best, restrictionPrecision) ||
      valid(s, restrictionPrecision) === valid(best, restrictionPrecision) && distance(s) < distance(best) - 1e-12)) best = s
  }
  const target = Array<number>(dimensions).fill(0)
  const direct = sample(target)
  if (direct && valid(direct, restrictionPrecision)) return direct.value
  consider(direct)
  const kept = sample(retained)
  consider(kept)

  const differences = (current: Sample<T>, axes: readonly number[], central = false): number[][] => axes.map(j => {
    const h = Math.max(1e-6, 32 * Number.EPSILON * Math.abs(current.x[j]))
    const x = [...current.x]; x[j] += h
    const plus = sample(x)
    x[j] = current.x[j] - h
    const flat = plus?.signed.every((r, i) => r.value === current.signed[i].value)
    const minus = central || !plus || flat ? sample(x) : undefined
    return current.signed.map((r, i) => plus && minus && central && plus.x[j] !== minus.x[j]
      ? (plus.signed[i].value - minus.signed[i].value) / (plus.x[j] - minus.x[j]) :
      plus && !flat && plus.x[j] !== current.x[j] ? (plus.signed[i].value - r.value) / (plus.x[j] - current.x[j]) :
      minus && minus.x[j] !== current.x[j] ? (r.value - minus.signed[i].value) / (current.x[j] - minus.x[j]) : 0)
  })
  const all = target.map((_, j) => j)

  const project = (seed: readonly number[], axes = all, allowance = remaining, radius = 4): Sample<T> | undefined => {
    const stop = Math.max(0, remaining - allowance)
    let current = sample(seed), damping = 1e-4, trust = radius
    if (!current) return undefined
    let columns = seed === target && derivatives?.columns.length === dimensions &&
      derivatives.references.length === references?.length ? axes.map(j =>
        derivatives.columns[j].map((v, i) => v * derivatives.references[i] / references![i])) : undefined
    let borrowed = !!columns
    for (let iteration = 0; iteration < 32 && remaining > stop; iteration++) {
      if (valid(current, restrictionPrecision)) return current
      if (current.residuals.some(row => row.discrete && row.satisfied === undefined) &&
        conditionsHold(current.residuals.filter(row => !row.discrete), restrictionPrecision)) break
      if (remaining - stop < axes.length + 2 || !axes.length) break
      columns ??= differences(current, axes)
      const r = current.signed.map(violation)
      const unscaled = columns.map((column, j) => column.map((v, i) =>
        current!.signed[i].relation === 'equal' || current!.signed[i].value >= 0 ? v * mobility[axes[j]] : 0))
      // At distant starts, a normalized coordinate equation can have a tiny
      // derivative even when it has a well-resolved slope in its native units.
      const units = radius > 64 ? references : undefined
      const weights = units
        ? projectionWeights(unscaled.map(column => column.map((v, i) => v * units[i]))).map((weight, i) => weight * units[i])
        : projectionWeights(unscaled)
      const active = unscaled.map(column => column.map((v, i) => v * weights[i]))
      const residual = r.map((v, i) => v * weights[i])
      const magnitude = Math.max(...active.map(column => dot(column, column)))
      if (!magnitude || !Number.isFinite(magnitude)) {
        if (borrowed) { columns = undefined; borrowed = false; continue }
        break
      }
      const step = dampedLeastSquaresStep(active, residual, damping, magnitude)
      if (!step) {
        if (borrowed) { columns = undefined; borrowed = false; continue }
        break
      }
      const factor = Math.min(1, trust / (Math.hypot(...step) || 1))
      const x = [...current.x]
      axes.forEach((axis, j) => { x[axis] += step[j] * factor * mobility[axis] })
      const next = sample(x)
      if (next && projectionImproves(r, next.signed.map(violation), weights)) {
        current = next; columns = undefined; borrowed = false; damping = Math.max(1e-12, damping / 5); trust *= 2
      } else {
        if (borrowed) { columns = undefined; borrowed = false; continue }
        damping *= 10
        if (damping > 1e8) break
      }
    }
    return valid(current) ? current : undefined
  }

  // Give the mouse priority when the other points can accommodate its position.
  // An impossible pinned target cannot consume the general correction's budget.
  if (dragged.length) {
    const pinned = project(target, all.filter(j => !dragged.includes(j)), continuation ? 32 : 64)
    if (pinned) return pinned.value
  }
  // Reserve trials for genuinely different starts if local continuation stalls.
  const localAllowance = continuation ? remaining : Math.max(96, 8 * dimensions)
  consider(project(target, all, localAllowance))
  if (continuation) return best?.value
  // A saved feasible state is a fallback, not a reason to stop searching. For a
  // large pointer jump, correct intermediate targets before trying distant seeds.
  const advanced = () => !!best && (!kept || !valid(kept) || distance(best) < distance(kept) - 1e-9)
  if (!advanced()) {
    const seeds = (starts?.() ?? []).slice(0, 8).map(sample)
    for (const seed of seeds) consider(seed)
    const promising = seeds.reduce<Sample<T> | undefined>((lowest, seed) =>
      seed && (!lowest || seed.cost < lowest.cost) ? seed : lowest, undefined)
    if (!advanced() && promising && remaining > 48) {
      const reach = Math.hypot(...promising.x)
      const allowance = Math.min(remaining - 48, Math.max(24, (reach > 64 ? 12 : 6) * dimensions))
      consider(project(promising.x, all, allowance, Math.max(4, reach / 2)))
    }
  }
  const rootBase = rejected ?? direct ?? kept
  if (!valid(best) && rootBase && dimensions <= 4 && remaining > 48) {
    const stop = Math.max(24, remaining - 140)
    const scout = alternateRoots(rootBase, function* (x) {
      if (remaining <= stop) return undefined
      const found = sample(x)
      consider(found)
      return found
    }, bounds, retained, () => remaining > stop && !best)
    for (const step of scout) void step
    if (best) return best.value
  }
  for (const fraction of [0.5, 0.25, 0.125, 0.0625]) {
    if (advanced() || !retained.some(v => v !== 0) || remaining < 2 * dimensions + 4) break
    consider(project(retained.map(v => v * (1 - fraction)), all, 64))
  }
  if (!best && retained.some(v => v !== 0) && remaining > dimensions + 2) consider(project(retained, all, 48))
  // A few deterministic perturbations escape collapsed constructions/zero gradients.
  const radii = [0.25, 1, 0.05, 4]
  let checked: Sample<T> | undefined, separated = false
  for (let seed = 0; !advanced() && seed < radii.length && remaining > dimensions + 2; seed++) {
    const anchor = rejected
    if (anchor && anchor !== checked) {
      checked = anchor
      const columns = differences(anchor, all)
      separated = anchor.signed.some(row => row.relation === 'equal' && !row.discrete) &&
        anchor.signed.every((row, i) => {
          if (row.relation !== 'equal' || row.discrete) return true
          const cutoff = 1e-5 * Math.max(...columns.map(column => Math.abs(column[i])))
          return columns.filter(column => Math.abs(column[i]) > cutoff).length <= 1
        })
    }
    const start = target.map((_, j) => {
      // Keep already solved equations while escaping a Boolean-excluded root.
      // This only applies when the equality equations separate by coordinate;
      // fully coupled systems need the simultaneous perturbations below.
      if (anchor && separated) {
        const value = anchor.x[j]
        if (j !== seed % dimensions) return value
        return value ? value * 2 ** -(seed + 1) : radii[seed]
      }
      const spread = Math.sin((j + 1) * (seed + 2) * 2.399963229728653)
      const domain = bounds[j]
      return domain && Number.isFinite(domain.min) && Number.isFinite(domain.max)
        ? domain.min + (0.5 + 0.4 * spread) * (domain.max - domain.min) : radii[seed] * spread
    })
    consider(project(start, all, Math.max(dimensions + 2, Math.floor(remaining / (radii.length - seed)))))
  }

  // Improve proximity along the feasible tangent, reprojecting all coordinates.
  for (let iteration = 0; best && iteration < 6 && remaining > 4 * dimensions + 4; iteration++) {
    const current: Sample<T> = best
    const columns = differences(current, all, true).map((column, j) => column.map(v => v * mobility[j]))
    // Cusp conditions such as Distance(P,Q)=0 have no first-order normal at
    // coincidence. Roundoff in their central differences must not erase freedoms.
    const lengths = current.signed.map((_, i) => Math.hypot(...columns.map(column => column[i])))
    const cutoff = 1e-5 * Math.max(...lengths)
    for (const column of columns) column.forEach((_, i) => { if (lengths[i] < cutoff) column[i] = 0 })
    const frame = configurationTangent(current.signed, columns)
    if (!frame) break
    const direction = current.x.map((v, j) => -v / mobility[j])
    for (const normal of frame.normals) {
      const along = dot(direction, normal)
      direction.forEach((v, j) => { direction[j] = v - along * normal[j] })
    }
    for (const { value, gradient } of frame.inequalities) {
      const outward = dot(direction, gradient), squared = dot(gradient, gradient)
      if (value >= -1e-9 && outward > 0 && squared) {
        direction.forEach((v, j) => { direction[j] = v - outward * gradient[j] / squared })
      }
    }
    if (Math.hypot(...direction) < 1e-7) break
    for (const stride of [1, 0.5, 0.25]) {
      consider(project(current.x.map((v, j) => v + stride * direction[j] * mobility[j]), all, 48))
      if (best !== current || remaining < dimensions + 2) break
    }
    if (best === current) break
  }
  return best?.value
}
