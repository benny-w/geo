/* Bracket alternate roots of coordinate-wise equalities and verify their combinations. */
import { conditionsHold, restrictionPrecision } from './conditions'
import type { ProjectionBounds } from './joint-projection'
import { projectionValue } from './projection-metric'
import type { ConditionResidual } from './types'

interface RootSample { x: readonly number[]; residuals: readonly ConditionResidual[] }
type Sample<S> = (x: readonly number[]) => Generator<void, S | undefined>
interface Axis { index: number; guide: number; rows: number[] }
interface Root { coordinate: number; error: number }

function* rootAxes<S extends RootSample>(base: S, sample: Sample<S>): Generator<void, Axis[]> {
  const columns: number[][] = []
  for (const [j, value] of base.x.entries()) {
    const step = Math.max(1e-6, 32 * Number.EPSILON * Math.abs(value))
    const x = [...base.x]; x[j] += step
    let next = yield* sample(x)
    if (!next || next.x[j] === value) { x[j] = value - step; next = yield* sample(x) }
    const dx = next ? next.x[j] - value : 0
    if (!next || !dx) return []
    columns.push(base.residuals.map((row, i) => (next!.residuals[i].value - row.value) / dx))
  }
  const axes = new Map<number, Axis>()
  for (const [i, row] of base.residuals.entries()) {
    if (row.relation !== 'equal' || row.validationOnly || row.discrete && row.satisfied === undefined) continue
    const slopes = columns.map(column => Math.abs(column[i]))
    const max = Math.max(...slopes)
    const supports = slopes.flatMap((slope, j) => slope > 1e-5 * max ? [j] : [])
    if (!supports.length && conditionsHold([row])) continue
    if (supports.length !== 1) return []
    const [index] = supports
    const axis = axes.get(index)
    if (axis) {
      axis.rows.push(i)
      if (max > Math.abs(columns[index][axis.guide])) axis.guide = i
    } else axes.set(index, { index, guide: i, rows: [i] })
  }
  if (axes.size < 2 || axes.size > 4) return []
  for (const [i, row] of base.residuals.entries()) {
    if (!row.validationOnly) continue
    const slopes = columns.map(column => Math.abs(column[i]))
    const max = Math.max(...slopes)
    const supports = slopes.flatMap((slope, j) => slope > 1e-5 * max ? [j] : [])
    if (supports.length === 1) axes.get(supports[0])?.rows.push(i)
  }
  return [...axes.values()]
}

function* bracket<S extends RootSample>(left: S, right: S, axis: Axis, sample: Sample<S>, hasBudget: () => boolean): Generator<void, S | undefined> {
  const value = (s: S) => projectionValue(s.residuals[axis.guide])
  const rows = (s: S) => axis.rows.map(i => s.residuals[i])
  const error = (s: S) => Math.max(...rows(s).map(row => Math.abs(row.value)))
  let best = error(left) <= error(right) ? left : right
  let lastSide = 0, repeats = 0
  for (let iteration = 0; iteration < 48 && hasBudget(); iteration++) {
    if (conditionsHold(rows(best), restrictionPrecision)) return best
    const a = value(left), b = value(right)
    const fraction = repeats >= 2 ? 0.5 : Math.max(0.001, Math.min(0.999, -a / (b - a)))
    const x = [...left.x]
    x[axis.index] += fraction * (right.x[axis.index] - left.x[axis.index])
    if (x[axis.index] === left.x[axis.index] || x[axis.index] === right.x[axis.index]) break
    const next = yield* sample(x)
    if (!next) break
    if (error(next) < error(best)) best = next
    const side = (value(next) < 0) === (a < 0) ? -1 : 1
    if (side === lastSide) repeats++
    else { lastSide = side; repeats = 0 }
    if (side === -1) left = next
    else right = next
  }
  return conditionsHold(rows(best)) ? best : undefined
}

export function* alternateRoots<S extends RootSample>(base: S, sample: Sample<S>, bounds: readonly ProjectionBounds[],
  retained: readonly number[], hasBudget: () => boolean): Generator<void, void> {
  if (base.x.length < 2 || base.x.length > 8 || !base.residuals.some(row => row.relation === 'lessEqual' || row.discrete)) return
  const axes = yield* rootAxes(base, sample)
  if (!axes.length) return
  const candidates = new Map<number, Root[]>()
  const verify = function* (axis: Axis, value: number): Generator<void> {
    // Test the new root with the existing candidates within the caller's budget.
    const others = axes.filter(other => other.index !== axis.index)
    const x = [...base.x]; x[axis.index] = value
    for (const other of others) x[other.index] = candidates.get(other.index)?.[0]?.coordinate ?? base.x[other.index]
    yield* sample(x)
    for (const other of others) {
      for (const candidate of candidates.get(other.index)?.slice(1) ?? []) {
        if (!hasBudget()) return
        const trial = [...x]; trial[other.index] = candidate.coordinate
        yield* sample(trial)
      }
    }
  }
  const add = function* (axis: Axis, root: S): Generator<void> {
    const rows = axis.rows.map(i => root.residuals[i])
    if (!conditionsHold(rows)) return
    const values = candidates.get(axis.index) ?? []
    const coordinate = root.x[axis.index]
    const error = Math.max(...rows.map(row => Math.abs(row.value)))
    const duplicate = values.findIndex(other =>
      Math.abs(other.coordinate - coordinate) <= 1e-10 + 32 * Number.EPSILON * Math.abs(coordinate))
    if (duplicate >= 0) {
      if (values[duplicate].error <= error) return
      values[duplicate] = { coordinate, error }
    } else {
      if (values.length === 4) return
      values.push({ coordinate, error })
      candidates.set(axis.index, values)
    }
    yield* verify(axis, coordinate)
  }
  for (const axis of axes) yield* add(axis, base)
  const samples = new Map(axes.map(axis => [axis.index, new Map<number, S | undefined>([[base.x[axis.index], base]])]))
  const checked = new Map(axes.map(axis => [axis.index, new Set<string>()]))
  // Test ordinary scale first, then distant starts and finer offsets near useful anchors.
  for (const offset of [0, 0.0625, 0.25, 1, 4, 16, 64, 256, 1024, 0.004, 0.00025, 0.000016, 0.000001]) {
    for (const axis of axes) {
      if (!hasBudget()) return
      const { index, guide } = axis, domain = bounds[index]
      const seen = samples.get(index)!, brackets = checked.get(index)!
      const center = base.x[index]
      const positions = offset ? [center - offset, center + offset] : [retained[index], 0, ...domain?.probes ?? []]
      if (offset === 0.25 || offset === 0.0625 || offset <= 0.004 && offset > 0) {
        for (const anchor of domain?.probes?.slice(0, 2) ?? []) positions.push(anchor - offset, anchor + offset)
      }
      for (const position of positions) {
        const value = Math.max(domain?.min ?? -Infinity, Math.min(domain?.max ?? Infinity, position))
        if (!Number.isFinite(value) || seen.has(value) || !hasBudget()) continue
        const x = [...base.x]; x[index] = value
        const next = yield* sample(x)
        seen.set(next?.x[index] ?? value, next)
        if (!next) continue
        yield* add(axis, next)
      }
      const ordered = [...seen.entries()].sort(([a], [b]) => a - b).map(([, found]) => found)
      for (let i = 1; i < ordered.length && hasBudget(); i++) {
        const a = ordered[i - 1], b = ordered[i]
        if (!a || !b) continue
        const first = projectionValue(a.residuals[guide]), last = projectionValue(b.residuals[guide])
        // A rounded zero at a landmark can be a rejected contact, not a sign change.
        if (Math.min(Math.abs(first), Math.abs(last)) <= 4 * Number.EPSILON || (first < 0) === (last < 0)) continue
        const key = `${a.x[index]},${b.x[index]}`
        if (brackets.has(key)) continue
        brackets.add(key)
        const root = yield* bracket(a, b, axis, sample, hasBudget)
        if (root) yield* add(axis, root)
      }
    }
  }
}
