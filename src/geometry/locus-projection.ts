/* Bounded 2D constraint projection. No plane grids, contour meshes, or retained samples.
 * Affine feasibility and tangent steps release inactive inequalities; a 2x2
 * pseudoinverse handles inconsistent linearizations. Trials share one fixed budget.
 */
import { conditionTolerance, conditionsHold } from './conditions'
import type { ConditionResidual, Point, PointInput, Region } from './types'
import { restrictionSeedPoints, type RestrictionSearch } from './restriction-search'
import { nearestRegionBoundaryPoint, regionContainsPoint } from './regions'
import { projectionResidual, projectionValue } from './projection-metric'

export const locusEvaluationLimit = 192
export const locusContinuationEvaluationLimit = 64
const tolerance = conditionTolerance
type Test = (point: Point) => readonly ConditionResidual[] | undefined
interface Sample { point: Point; residuals: readonly ConditionResidual[]; loss: number; holds: boolean; rows?: Row[] }
interface Row { value: number; equal: boolean; x: number; y: number }
export interface LocusHints { scale?: number; anchors?: readonly Point[]; wideScale?: number; regions?: readonly Region[] }
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const violation = projectionResidual

// Nearest point satisfying affine equalities and half-planes. When a boundary
// becomes active, earlier constraints clip its tangent to a one-dimensional interval.
// This releases unnecessary inequalities instead of pinning every nearby boundary.
function linearStep(rows: readonly Row[], target: Point, epsilon: number): Point | undefined {
  const normalized = rows.map(row => {
    const length = Math.hypot(row.x, row.y) || 1
    return { ...row, x: row.x / length, y: row.y / length, value: row.value / length }
  })
  let point = target
  for (let i = 0; i < normalized.length; i++) {
    const row = normalized[i]
    const value = row.value + row.x * point.x + row.y * point.y
    if ((row.equal ? Math.abs(value) : value) <= epsilon) continue
    const squared = row.x * row.x + row.y * row.y
    if (!squared) return undefined
    const offset = (row.value + row.x * target.x + row.y * target.y) / squared
    const base = { x: target.x - offset * row.x, y: target.y - offset * row.y }
    const tangent = { x: -row.y, y: row.x }
    let min = -Infinity, max = Infinity
    for (let j = 0; j < i; j++) {
      const previous = normalized[j]
      const residual = previous.value + previous.x * base.x + previous.y * base.y
      const slope = previous.x * tangent.x + previous.y * tangent.y
      if (Math.abs(slope) <= 1e-12) {
        if ((previous.equal ? Math.abs(residual) : residual) > 100 * epsilon) return undefined
        continue
      }
      const bound = -residual / slope
      if (previous.equal || slope > 0) max = Math.min(max, bound)
      if (previous.equal || slope < 0) min = Math.max(min, bound)
    }
    if (min > max + 100 * epsilon) return undefined
    const along = Math.max(min, Math.min(max, 0))
    point = { x: base.x + along * tangent.x, y: base.y + along * tangent.y }
  }
  return point
}

// Least-squares fallback when the linearized constraints have no feasible intersection.
function correction(rows: readonly Row[], active: (row: Row) => boolean): Point | undefined {
  let xx = 0, xy = 0, yy = 0, bx = 0, by = 0
  for (const row of rows) {
    if (!active(row)) continue
    const norm = Math.hypot(row.x, row.y)
    if (!norm) continue
    const x = row.x / norm, y = row.y / norm, value = row.value / norm
    xx += x * x; xy += x * y; yy += y * y
    bx -= x * value; by -= y * value
  }
  const largest = (xx + yy + Math.hypot(xx - yy, 2 * xy)) / 2
  if (!largest || !Number.isFinite(bx) || !Number.isFinite(by)) return undefined
  const normal = Math.abs(xy) > 1e-15 * largest ? { x: xy, y: largest - xx } :
    xx >= yy ? { x: 1, y: 0 } : { x: 0, y: 1 }
  const norm = Math.hypot(normal.x, normal.y)
  normal.x /= norm; normal.y /= norm
  const along = (bx * normal.x + by * normal.y) / largest
  const step = { x: along * normal.x, y: along * normal.y }
  const smallest = Math.max(0, (xx * yy - xy * xy) / largest)
  if (smallest > 1e-8 * largest) {
    const second = { x: -normal.y, y: normal.x }
    const across = (bx * second.x + by * second.y) / smallest
    step.x += across * second.x; step.y += across * second.y
  }
  return step
}

export function locusProjection(test: Test, hints: LocusHints = {}): RestrictionSearch {
  const scale = Number.isFinite(hints.scale) && hints.scale! > 0 ? hints.scale! : 1
  return {
    nearest(target, input, retained = input, continueBranch = false, localOnly = false, recoverySeeds): PointInput | undefined {
      let remaining = localOnly ? locusContinuationEvaluationLimit : locusEvaluationLimit
      const references: number[] = []
      const samples = new Map<number, Map<number, Sample | undefined>>()
      const evaluate = (point: Point): Sample | undefined => {
        if (remaining <= 0 || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return undefined
        remaining--
        const found = test(point)
        if (!found?.length) return undefined
        // Candidate-dependent normalization can flatten an entire half-plane (x=0
        // at |x|>1). Freeze each residual's scale for this projection instead.
        const residuals = found.map((row, i) => {
          const value = projectionValue(row)
          if (!row.normalization || !Number.isFinite(row.normalization)) return { ...row, value }
          const reference = references[i] ??= Math.max(scale ** (row.power ?? 1), row.power ? 0 : row.normalization * 1e-6, Number.MIN_VALUE)
          return { ...row, value: value * (row.normalization / reference) }
        })
        if (residuals.some(row => !Number.isFinite(row.value))) return undefined
        const loss = residuals.reduce((sum, row) => sum + violation(row) ** 2, 0)
        return { point, residuals, loss, holds: conditionsHold(found, tolerance) }
      }
      const sample = (point: Point): Sample | undefined => {
        let column = samples.get(point.x)
        if (!column) samples.set(point.x, column = new Map())
        if (!column.has(point.y)) column.set(point.y, evaluate(point))
        return column.get(point.y)
      }
      const valid = (value: Sample | undefined): value is Sample => !!value && value.holds
      const resolve = (value: Sample) => ({ ...input, ...value.point })
      const direct = sample(target)
      if (valid(direct) && conditionsHold(direct.residuals, 1e-12) &&
        (hints.regions ?? []).every(region => regionContainsPoint(region, target))) return resolve(direct)
      // A nearest point of one required region is globally optimal if it also
      // satisfies every other condition. No derivatives or iterations are needed.
      for (const region of hints.regions ?? []) {
        if (regionContainsPoint(region, target)) continue
        const point = nearestRegionBoundaryPoint(region, target)
        const projected = point && sample(point)
        if (valid(projected)) return resolve(projected)
      }
      let best = sample(retained)
      if (!valid(best)) best = undefined
      if (!best && valid(direct)) best = direct
      const consider = (value: Sample | undefined) => {
        const precise = (sample: Sample) => conditionsHold(sample.residuals, 1e-12)
        if (valid(value) && (!best || precise(value) && !precise(best) ||
          precise(value) === precise(best) && distance(value.point, target) < distance(best.point, target) -
          1e-12 * Math.max(scale, distance(best.point, target)))) best = value
      }

      const rowsAt = (current: Sample): Row[] => {
        if (current.rows) return current.rows
        const { x, y } = current.point
        const hx = Math.max(1e-6 * scale, 32 * Number.EPSILON * Math.max(1, Math.abs(x)))
        const hy = Math.max(1e-6 * scale, 32 * Number.EPSILON * Math.max(1, Math.abs(y)))
        const left = sample({ x: x - hx, y }) ?? current, right = sample({ x: x + hx, y }) ?? current
        const down = sample({ x, y: y - hy }) ?? current, up = sample({ x, y: y + hy }) ?? current
        return current.rows = current.residuals.map((row, i) => ({ value: row.value, equal: row.relation === 'equal',
          x: right.point.x === left.point.x ? 0 : (right.residuals[i].value - left.residuals[i].value) / (right.point.x - left.point.x),
          y: up.point.y === down.point.y ? 0 : (up.residuals[i].value - down.residuals[i].value) / (up.point.y - down.point.y),
        }))
      }

      const project = (start: Point, iterations = 16): Sample | undefined => {
        let current = sample(start)
        if (!current) return undefined
        let trust = Math.max(scale, distance(start, target), distance(target, retained))
        for (let i = 0; i < iterations && remaining >= 5; i++) {
          if (current.holds && conditionsHold(current.residuals, 1e-12)) return current
          const rows = rowsAt(current)
          const linear = linearStep(rows, { x: 0, y: 0 }, 1e-12 * scale)
          const step = linear && Math.hypot(linear.x, linear.y) ? linear : correction(rows, row => row.equal || row.value > 0)
          if (!step) break
          const length = Math.hypot(step.x, step.y)
          if (!length || !Number.isFinite(length)) break
          const clamp = Math.min(1, trust / length)
          let improved: Sample | undefined
          for (let damping = clamp; damping >= clamp / 64 && remaining > 0; damping /= 2) {
            const next = sample({ x: current.point.x + damping * step.x, y: current.point.y + damping * step.y })
            if (next && next.loss < current.loss) { improved = next; break }
          }
          if (!improved) break
          current = improved; trust *= 2
        }
        return valid(current) ? current : undefined
      }

      const improve = (start: Sample): Sample => {
        let current = start
        for (let i = 0; i < 8 && remaining >= 10; i++) {
          const dx = target.x - current.point.x, dy = target.y - current.point.y
          const step = linearStep(rowsAt(current), { x: dx, y: dy }, 1e-12 * scale)
          if (!step) break
          const { x: tx, y: ty } = step
          const length = Math.hypot(tx, ty)
          if (length <= 1e-8 * Math.max(scale, distance(current.point, target))) break
          const clamp = Math.min(1, Math.max(scale, distance(current.point, target) / 2) / length)
          let improved: Sample | undefined
          for (let damping = clamp; damping >= clamp / 8 && remaining >= 6; damping /= 2) {
            const next = project({ x: current.point.x + damping * tx, y: current.point.y + damping * ty }, 8)
            if (valid(next) && distance(next.point, target) < distance(current.point, target) - 1e-12 * scale) { improved = next; break }
          }
          if (!improved) break
          current = improved
        }
        return current
      }

      if (continueBranch) {
        const local = project(retained)
        if (local) return resolve(improve(local))
        if (localOnly) return undefined
      }
      const projected = project(target)
      if (projected) {
        const previous = best
        consider(improve(projected))
        if (previous && best === previous) consider(improve(previous))
        return best && resolve(best)
      }
      if (localOnly) return best && resolve(best)
      if (!best && recoverySeeds) {
        const starts = restrictionSeedPoints(recoverySeeds(), target)
        for (const start of starts) consider(sample(start))
        if (!best) {
          const defined = starts.map(sample).filter((value): value is Sample => !!value)
          defined.sort((a, b) => a.loss - b.loss)
          for (const value of defined.slice(0, 4)) {
            if (remaining < 6) break
            consider(project(value.point, 8))
            if (best && continueBranch) break
          }
        }
        if (best) return resolve(best)
      }
      // At most eight fallback seeds handle zero gradients and undefined constructions.
      const wide = hints.wideScale && hints.wideScale > scale ? hints.wideScale : scale
      const seeds: Point[] = [retained,
        ...(hints.anchors ?? []).slice(0, 2).map(point => ({ x: point.x + scale, y: point.y })),
        { x: target.x + scale, y: target.y }, { x: target.x - scale, y: target.y },
        { x: target.x, y: target.y + scale }, { x: target.x, y: target.y - scale },
        { x: target.x + wide, y: target.y }, { x: target.x, y: target.y + wide },
      ]
      for (const seed of seeds.slice(0, 8)) {
        if (remaining < 6) break
        if (seed.x === target.x && seed.y === target.y) continue
        const value = project(seed)
        if (value) consider(improve(value))
        if (best && continueBranch) break
      }
      return best && resolve(best)
    },
  }
}
