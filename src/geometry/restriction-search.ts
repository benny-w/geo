/* Local continuation with bounded global searches for roots and feasible intervals.
 * Searches are reusable when only the drag target changes; distance minimization
 * over retained intervals evaluates curve positions without rerunning conditions.
 */
import type { ConditionResidual, Curve, CurveParameter, Point, PointInput } from './types'
import { conditionTolerance, conditionsHold } from './conditions'
import { parameterAt, pointAt, pointOnCurve } from './parameterization'
import { projectionResidual } from './projection-metric'

interface Domain {
  min: number; max: number
  parameter(s: number): CurveParameter
}
interface Sample { s: number; domain: Domain; point: Point; residuals: readonly ConditionResidual[] }
type Test = (point: Point) => readonly ConditionResidual[] | undefined
const searchTolerance = conditionTolerance

function straightParameter(curve: Curve, domain: Domain, target: Point): number | undefined {
  const frame = curve.parameterization
  if (frame.kind === 'conic' || frame.kind === 'empty') return undefined
  const component = domain.parameter(domain.min)
  const branch = 'branch' in component ? component.branch : 1
  let origin: Point, direction: Point
  if (frame.kind === 'line') {
    origin = frame.origin; direction = frame.direction
  } else if (frame.kind === 'parallel') {
    origin = { x: frame.center.x + branch * frame.offset.x, y: frame.center.y + branch * frame.offset.y }
    direction = frame.direction
  } else {
    origin = frame.center; direction = branch === 1 ? frame.u : frame.v
  }
  const { value } = parameterAt({ kind: 'line', origin, direction }, target)
  return frame.kind === 'line' && frame.segment ? value : Math.asinh(value)
}

function domains(curve: Curve, input: PointInput): Domain[] {
  const frame = curve.parameterization
  if (frame.kind === 'empty') return []
  if (frame.kind === 'conic') {
    const pole = frame.eccentricity >= 1 ? Math.acos(-1 / frame.eccentricity) : undefined
    const cuts = pole !== undefined && pole < Math.PI ? [-Math.PI, -pole, pole, Math.PI] : [-Math.PI, Math.PI]
    return cuts.slice(1).map((end, i) => ({
      min: cuts[i] + (pole !== undefined && (i > 0 || pole === Math.PI) ? 1e-12 : 0),
      max: end - (pole !== undefined && (i < cuts.length - 2 || pole === Math.PI) ? 1e-12 : 0),
      parameter: value => ({ kind: 'conic', value }),
    }))
  }
  const saved = input.parameters?.find(parameter => parameter.kind === frame.kind)
  const extent = Math.asinh(Math.max(1e12, Math.abs(saved?.value ?? 0) * 16))
  const branches = frame.kind === 'parallel' || frame.kind === 'crossing' ? [1, -1] as const : [1] as const
  return branches.map(branch => {
    const segment = frame.kind === 'line' && frame.segment
    const positive = frame.kind === 'line' && frame.ray
    return {
      min: segment || positive ? 0 : -extent, max: segment ? 1 : extent,
      parameter(s: number): CurveParameter {
        const value = segment ? s : Math.sinh(s)
        return frame.kind === 'line' ? { kind: 'line', value } : { kind: frame.kind, value, branch }
      },
    }
  })
}

// Golden-section refinement also finds even-multiplicity roots with no sign change.
function minimize(min: number, max: number, objective: (s: number) => number, iterations = 52): number {
  const ratio = (Math.sqrt(5) - 1) / 2
  let a = max - ratio * (max - min), b = min + ratio * (max - min)
  let fa = objective(a), fb = objective(b)
  for (let i = 0; i < iterations && max - min > 1e-13 * Math.max(1, Math.abs(a), Math.abs(b)); i++) {
    if (fa <= fb) {
      max = b; b = a; fb = fa
      a = max - ratio * (max - min); fa = objective(a)
    } else {
      min = a; a = b; fa = fb
      b = min + ratio * (max - min); fb = objective(b)
    }
  }
  return fa <= fb ? a : b
}

function crossing(first: Sample, second: Sample, index: number, sample: (s: number) => Sample | undefined): Sample | undefined {
  let a = first, b = second
  let best = Math.abs(a.residuals[index].value) < Math.abs(b.residuals[index].value) ? a : b
  for (let i = 0; i < 64; i++) {
    const fa = a.residuals[index].value, fb = b.residuals[index].value
    // Safeguarded interpolation converges quickly without getting stuck at a flat endpoint.
    const fraction = Math.max(0.1, Math.min(0.9, -fa / (fb - fa)))
    const s = a.s + fraction * (b.s - a.s)
    if (s === a.s || s === b.s) break
    const middle = sample(s)
    if (!middle) return undefined
    const fm = middle.residuals[index].value
    if (Math.abs(fm) < Math.abs(best.residuals[index].value)) best = middle
    if (Math.abs(fm) < 1e-14) return middle
    if ((fa < 0) === (fm < 0)) a = middle
    else b = middle
  }
  return best
}

function localDomain(curve: Curve, seed: CurveParameter): Domain {
  const frame = curve.parameterization
  const value = localCoordinate(seed)
  const radius = Math.max(0.125, 128 * Number.EPSILON * Math.abs(value))
  let min = value - radius, max = value + radius
  if (frame.kind === 'line') {
    if (frame.segment || frame.ray) min = Math.max(0, min)
    if (frame.segment) max = Math.min(1, max)
  } else if (frame.kind === 'conic' && frame.eccentricity >= 1) {
    const pole = Math.acos(-1 / frame.eccentricity)
    for (const turn of [-2 * Math.PI, 0, 2 * Math.PI]) for (const angle of [turn - pole, turn + pole]) {
      if (angle <= value) min = Math.max(min, angle + 1e-12)
      else max = Math.min(max, angle - 1e-12)
    }
  }
  return { min, max, parameter: value => ({ ...seed, value }) }
}

function localCoordinate(parameter: CurveParameter): number {
  return parameter.kind === 'conic' ? Math.atan2(Math.sin(parameter.value), Math.cos(parameter.value)) : parameter.value
}

const violation = projectionResidual
const loss = (sample: Sample) => sample.residuals.reduce((sum, residual) => sum + violation(residual) ** 2, 0)

// A bounded, damped Gauss-Newton correction. Undefined positions are never roots;
// one-sided differences and backtracking keep trials away from singularities.
function refine(current: Sample, domain: Domain, sample: (s: number) => Sample | undefined): Sample | undefined {
  for (let iteration = 0; iteration < 24; iteration++) {
    if (conditionsHold(current.residuals, 1e-14)) return current
    const h = Math.max(1e-6, 32 * Number.EPSILON * Math.abs(current.s))
    const before = sample(Math.max(domain.min, current.s - h))
    const after = sample(Math.min(domain.max, current.s + h))
    const left = before ?? current, right = after ?? current
    if (left.s === right.s) break
    const derivatives = current.residuals.map((_, index) =>
      (violation(right.residuals[index]) - violation(left.residuals[index])) / (right.s - left.s))
    const scale = Math.max(...derivatives.map(Math.abs))
    if (!scale || !Number.isFinite(scale)) break
    const numerator = current.residuals.reduce((sum, residual, i) => sum + violation(residual) / scale * (derivatives[i] / scale), 0)
    const denominator = derivatives.reduce((sum, derivative) => sum + (derivative / scale) ** 2, 0)
    const step = -numerator / denominator
    if (step < domain.min - current.s || step > domain.max - current.s) break
    if (!Number.isFinite(step) || !step) break
    let improved: Sample | undefined
    const previousLoss = loss(current)
    for (let damping = 1; damping >= 1 / 256; damping /= 2) {
      const next = sample(current.s + step * damping)
      if (next && loss(next) < previousLoss) { improved = next; break }
    }
    if (!improved) break
    current = improved
  }
  return conditionsHold(current.residuals, searchTolerance) ? current : undefined
}

export interface RestrictionSearch {
  nearest(target: Point, input: PointInput, retained?: PointInput, continueBranch?: boolean, localOnly?: boolean,
    recoverySeeds?: () => RestrictionSeeds): PointInput | undefined
}

export interface RestrictionSeeds {
  anchors: readonly Point[]
  shifts: readonly Point[]
  scale: number
}

export function restrictionSeedPoints(seeds: RestrictionSeeds, target: Point): Point[] {
  const points: Point[] = []
  const include = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x === target.x && y === target.y ||
      points.some(point => point.x === x && point.y === y)) return
    points.push({ x, y })
  }
  for (const shift of seeds.shifts) include(target.x + shift.x, target.y + shift.y)
  for (const anchor of seeds.anchors) include(anchor.x, anchor.y)
  for (const anchor of seeds.anchors.slice(0, 2)) {
    include(anchor.x + seeds.scale, anchor.y)
    include(anchor.x - seeds.scale, anchor.y)
    include(anchor.x, anchor.y + seeds.scale)
    include(anchor.x, anchor.y - seeds.scale)
  }
  return points
}

export function restrictionSearch(curve: Curve, test: Test, initial: PointInput): RestrictionSearch {
  const frame = curve.parameterization
  const candidates: Sample[] = []
  const intervals: { domain: Domain; min: number; max: number }[] = []
  const localCandidates: Sample[] = []
  const valid = (sample: Sample | undefined): sample is Sample => !!sample && conditionsHold(sample.residuals, searchTolerance)

  function evaluate(domain: Domain, s: number): Sample | undefined {
    const point = pointAt(frame, domain.parameter(s))
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return undefined
    const residuals = test(point)
    if (!residuals?.length || residuals.some(test => !Number.isFinite(test.value))) return undefined
    return { s, domain, point, residuals }
  }

  function nearby(parameter: CurveParameter, trial = evaluate, first?: Sample): Sample | undefined {
    const domain = localDomain(curve, parameter)
    const seed = localCoordinate(parameter)
    const sample = (s: number) => trial(domain, s)
    const initial = first ?? sample(seed)
    let found = initial ? refine(initial, domain, sample) : undefined
    if (!initial) {
      const h = Math.max(1e-6, 32 * Number.EPSILON * Math.abs(seed))
      const solve = (s: number) => {
        const start = sample(Math.max(domain.min, Math.min(domain.max, s)))
        return start ? refine(start, domain, sample) : undefined
      }
      const before = solve(seed - h), after = solve(seed + h)
      if (before && after) found = Math.abs(before.s - seed) <= Math.abs(after.s - seed) ? before : after
      else found = before ?? after
    }
    if (found) {
      const next = found.domain.parameter(found.s)
      const same = (item: Sample) => {
        const previous = item.domain.parameter(item.s)
        return previous.kind === next.kind && ('branch' in previous ? previous.branch : 1) === ('branch' in next ? next.branch : 1) &&
          Math.abs(previous.value - next.value) <= 1e-9 + 64 * Number.EPSILON * Math.abs(next.value)
      }
      if (!localCandidates.some(same)) {
        if (localCandidates.length === 16) localCandidates.shift()
        localCandidates.push(found)
      }
    }
    return found
  }

  let searched = false
  function search() {
    if (searched) return
    searched = true
    for (const domain of domains(curve, initial)) {
      const memo = new Map<number, Sample | undefined>()
      const sample = (s: number) => {
        if (!memo.has(s)) memo.set(s, evaluate(domain, s))
        return memo.get(s)
      }
      const count = frame.kind === 'conic' || frame.kind === 'line' && frame.segment ? 128 : 192
      const positions = Array.from({ length: count + 1 }, (_, i) => domain.min + (domain.max - domain.min) * i / count)
      const adjacent: number[] = []
      // A single undefined construction must not hide a nearby root on either side.
      for (let i = 0; i < positions.length; i++) {
        if (sample(positions[i])) continue
        for (const neighbor of [positions[i - 1], positions[i + 1]]) {
          if (neighbor === undefined || !sample(neighbor)) continue
          for (let depth = 1; depth <= 20; depth++) adjacent.push(positions[i] + (neighbor - positions[i]) * 2 ** -depth)
        }
      }
      const grid = [...positions, ...adjacent].sort((a, b) => a - b).map(sample)
      const extra: Sample[] = []
      const addCrossing = (a: Sample, b: Sample, index: number) => {
        if ((a.residuals[index].value < 0) === (b.residuals[index].value < 0)) return
        const root = crossing(a, b, index, sample)
        if (root) extra.push(root)
      }
      grid.forEach((current, i) => {
        if (!current) return
        const before = grid[i - 1], after = grid[i + 1]
        current.residuals.forEach((residual, index) => {
          if (after) addCrossing(current, after, index)
          if (!before || !after) return
          const objective = (item: Sample) => residual.relation === 'equal' ? Math.abs(item.residuals[index].value) : item.residuals[index].value
          const value = objective(current), left = objective(before), right = objective(after)
          if (!(value <= left && value <= right && (value < left || value < right))) return
          const minimum = sample(minimize(before.s, after.s, s => {
            const item = sample(s)
            return item ? objective(item) : Infinity
          }))
          if (!minimum) return
          extra.push(minimum)
          addCrossing(before, minimum, index)
          addCrossing(minimum, after, index)
        })
      })
      const ordered = [...grid.filter(item => !!item), ...extra].sort((a, b) => a.s - b.s)
      for (let i = 0; i < ordered.length; i++) {
        const a = ordered[i], b = ordered[i + 1]
        if (valid(a)) candidates.push(a)
        if (!b || b.s <= a.s || !valid(a) || !valid(b)) continue
        if (valid(sample((a.s + b.s) / 2))) {
          const previous = intervals.at(-1)
          if (frame.kind !== 'conic' && previous?.domain === domain && previous.max === a.s) previous.max = b.s
          else intervals.push({ domain, min: a.s, max: b.s })
        }
      }
    }
  }

  return {
    nearest(target, input, retained = input, continueBranch = false, localOnly = false, recoverySeeds) {
      if (frame.kind === 'empty') return undefined
      const previous = input.parameters?.find(parameter => parameter.kind === frame.kind)
      const projectedParameter = previous ?? parameterAt(frame, input)
      let best: { point: Point; parameter: CurveParameter } | undefined
      let distance = Infinity
      const resolve = (chosen: { point: Point; parameter: CurveParameter }): PointInput => ({
        ...chosen.point, parameters: [
          ...(input.parameters ?? []).filter(parameter => parameter.kind !== frame.kind), chosen.parameter,
        ],
      })
      const consider = (point: Point, parameter: CurveParameter, verify = false) => {
        const next = Math.hypot(point.x - target.x, point.y - target.y)
        if (best && next >= distance - 1e-12 * Math.max(1, next, distance)) return
        if (verify) {
          const residuals = test(point)
          if (!residuals || !conditionsHold(residuals, searchTolerance)) return
        }
        best = { point, parameter }; distance = next
      }
      const keep = retained.parameters?.find(parameter => parameter.kind === frame.kind)
      if (keep) consider(retained, keep, true)
      // The program already projected the mouse. A valid global projection is optimal.
      const direct = test(input)
      if (direct && conditionsHold(direct, 1e-12)) {
        consider(input, projectedParameter)
        const chosen = best as { point: Point; parameter: CurveParameter }
        return chosen.point === input ? input : resolve(chosen)
      }
      const local = nearby(projectedParameter)
      if (local) {
        const chosen = { point: local.point, parameter: local.domain.parameter(local.s) }
        if (continueBranch) return resolve(chosen)
        consider(chosen.point, chosen.parameter)
      }
      if (!local && direct && conditionsHold(direct, searchTolerance)) consider(input, projectedParameter)
      if (localOnly) return best && resolve(best)
      if (!local && !best && recoverySeeds) {
        const tested = [projectedParameter]
        const starts: { parameter: CurveParameter; initial?: Sample }[] = []
        let remaining = 96
        const probe = (domain: Domain, s: number) => remaining-- > 0 ? evaluate(domain, s) : undefined
        for (const anchor of restrictionSeedPoints(recoverySeeds(), target)) {
          const projected = pointOnCurve(curve, input, anchor)
          const parameter = projected?.parameters?.find(value => value.kind === frame.kind)
          if (!parameter || tested.some(value => value.value === parameter.value &&
            ('branch' in value ? value.branch : 1) === ('branch' in parameter ? parameter.branch : 1))) continue
          tested.push(parameter)
          const initial = probe(localDomain(curve, parameter), localCoordinate(parameter))
          if (initial && conditionsHold(initial.residuals, 1e-12)) consider(initial.point, initial.domain.parameter(initial.s))
          else starts.push({ parameter, initial })
        }
        if (!best) {
          starts.sort((a, b) => (a.initial ? loss(a.initial) : Infinity) - (b.initial ? loss(b.initial) : Infinity))
          for (const { parameter, initial } of starts.slice(0, 4)) {
            if (remaining <= 0) break
            const corrected = nearby(parameter, probe, initial)
            if (corrected) consider(corrected.point, corrected.domain.parameter(corrected.s))
          }
        }
        if (continueBranch && best) return resolve(best)
      }
      search()
      for (const item of localCandidates) consider(item.point, item.domain.parameter(item.s))
      for (const item of candidates) consider(item.point, item.domain.parameter(item.s))
      for (const interval of intervals) {
        const { domain, min, max } = interval
        // On a circle, a disallowed global projection is nearest to a retained
        // interval endpoint. Straight components can be clamped analytically.
        if (frame.kind === 'conic' && frame.eccentricity === 0) continue
        const projected = straightParameter(curve, domain, target)
        const s = projected !== undefined ? Math.max(min, Math.min(max, projected)) : minimize(min, max, s => {
          const point = pointAt(frame, domain.parameter(s))
          return point ? Math.hypot(point.x - target.x, point.y - target.y) : Infinity
        }, 28)
        const chosen = domain.parameter(s), point = pointAt(frame, chosen)
        if (point) consider(point, chosen, true)
      }
      // Include the retained branch on ties and exact roots between grid samples.
      const point = pointAt(frame, projectedParameter)
      if (point) consider(point, projectedParameter, true)
      if (!best) return undefined
      return resolve(best)
    },
  }
}
