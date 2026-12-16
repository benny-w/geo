/* Maps a coupled restriction component to world coordinates and curve parameters.
 * Supporting curves are reevaluated by the caller for every simultaneous trial.
 */
import { prepareJointDerivatives, type JointDerivatives } from '../geometry/joint-derivatives'
import { errors } from '../errors'
import { jointDimensionLimit, jointProjection, jointResidualLimit, type ProjectionBounds } from '../geometry/joint-projection'
import type { ConditionResidual, Point, PointInput } from '../geometry/types'
import { literalPoint } from './editable-points'
import { evaluateExpression } from './evaluator'
import type { ProgramLine } from './program'
import type { ProgramResult } from './types'
import { idleProjection } from '../geometry/idle-projection'
import { conditionsHold } from '../geometry/conditions'
import { chartCoordinates, pointInChart, projectiveChart } from '../geometry/projective-chart'
import { parameterAt } from '../geometry/parameterization'
import type { RestrictionSeeds } from '../geometry/restriction-search'

type Test = (inputs: ReadonlyMap<number, PointInput>) => {
  residuals: readonly ConditionResidual[]; value: Map<number, PointInput>
} | undefined

function restrictionSystem(origins: readonly ProgramLine[], result: ProgramResult,
  inputs: ReadonlyMap<number, PointInput>, stored: ReadonlyMap<number, PointInput>,
  pointMove: { row: number; point: Point } | undefined, test: Test) {
  const initial: PointInput[] = origins.map(origin => {
    const value = result.lineValues.get(origin.row)
    const input = result.pointInputs.get(origin.row) ?? inputs.get(origin.row) ??
      literalPoint(origin.statement!.expression) ?? (value?.kind === 'point' ? value.point : undefined)
    if (!input) throw errors.restrictionSystemUndefined()
    return input
  })
  if (initial.filter(input => !input.locked).length > jointDimensionLimit / 2) throw errors.restrictionSystemLimit()
  const curves = origins.map(origin => {
    const expression = origin.statement!.expression
    if (expression.kind === 'call' && expression.name === 'Point' && expression.arguments.length) {
      const value = evaluateExpression(expression.arguments[0], name => {
        if ((result.dependencyGraph.definitions.get(name)?.values().next().value ?? Infinity) >= origin.row) throw errors.undefinedVariable(name)
        const value = result.variables.get(name)
        if (!value) throw errors.failedDefinition(name)
        return value
      })
      if (value.kind !== 'curve') throw errors.pointArguments()
      return value
    }
    return undefined
  })
  // Coincident starting points give no scene scale. Unbounded line inputs retain
  // their construction direction, so use it to reach other parameter roots.
  const scale = Math.max(1, ...initial.map(p => Math.hypot(p.x - initial[0].x, p.y - initial[0].y)),
    ...curves.map(curve => {
      const frame = curve?.projective ? undefined : curve?.parameterization
      return frame?.kind === 'line' && !frame.segment && !frame.ray ? Math.hypot(frame.direction.x, frame.direction.y) : 0
    }))
  let dimensions = 0
  const retained: number[] = [], dragged: number[] = []
  const bounds: ProjectionBounds[] = []
  const slots = origins.map((origin, i) => {
    const expression = origin.statement!.expression, input = initial[i], curve = curves[i]
    const previous = stored.get(origin.row) ?? input
    const frame = curve?.projective?undefined:curve?.parameterization
    if (frame?.kind === 'empty') throw errors.restrictionSystemUndefined()
    const parameter = frame && input.parameters?.find(p => p.kind === frame.kind)
    if (frame && !parameter) throw errors.restrictionSystemUndefined()
    const direction = frame && frame.kind !== 'conic' ? frame.kind === 'crossing'
      ? parameter && 'branch' in parameter && parameter.branch === -1 ? frame.v : frame.u : frame.direction : undefined
    const step = direction ? scale / (Math.hypot(direction.x, direction.y) || 1) : 1
    const offset = dimensions
    const chart = input.cp && !frame ? projectiveChart(input) : undefined
    const count = chart ? 4 : frame ? 1 : 2
    dimensions += input.locked ? 0 : count
    if (dimensions > jointDimensionLimit) throw errors.restrictionSystemLimit()
    if (!input.locked && pointMove?.row === origin.row) dragged.push(...Array.from({ length: count }, (_, j) => offset + j))
    if (input.locked) { /* Locked inputs remain part of every trial, with no solve coordinates. */ }
    else if (chart) {
      let saved = chart.values
      try { saved = chartCoordinates(previous,chart) } catch { /* Continue in the selected nonsingular chart. */ }
      bounds.push(...chart.values.map(() => ({min:-Infinity,max:Infinity})))
      retained.push(...saved.map((value,i) => value - chart.values[i]))
    } else if (parameter) {
      bounds.push({ min: frame?.kind === 'line' && (frame.segment || frame.ray) ? -parameter.value / step : -Infinity,
        max: frame?.kind === 'line' && frame.segment ? (1 - parameter.value) / step : Infinity,
        ...(frame?.kind === 'line' ? { probes: [0, 1, 0.5, 2].map(value => (value - parameter.value) / step) } : {}) })
      const saved = previous.parameters?.find(p => p.kind === parameter.kind) ?? parameter
      const delta = saved.value - parameter.value
      retained.push((parameter.kind === 'conic' ? Math.atan2(Math.sin(delta), Math.cos(delta)) : delta) / (step || 1))
    } else {
      bounds.push({ min: -Infinity, max: Infinity }, { min: -Infinity, max: Infinity })
      retained.push((previous.x - input.x) / scale, (previous.y - input.y) / scale)
    }
    return { row: origin.row, input, parameter, chart, frame, offset, step: step || 1, literal: !!literalPoint(expression) }
  })
  const evaluate = (x: readonly number[]) => {
    const trial = new Map<number, PointInput>()
    for (const { row, input, parameter, chart, offset, step, literal } of slots) {
      trial.set(row, input.locked ? input : chart ? pointInChart(chart,chart.values.map((v,i) => v + x[offset + i]),input) : parameter ? { ...input, parameters: [{ ...parameter, value: parameter.value + x[offset] * step }] } :
        { x: input.x + x[offset] * scale, y: input.y + x[offset + 1] * scale, ...(literal ? { retainPrecision: true as const } : {}) })
    }
    const found = test(trial)
    if (!found) return undefined
    if (found.residuals.length > jointResidualLimit) throw errors.restrictionSystemLimit()
    // Keep inactive-family parameters, without retaining trial objects or histories.
    for (const slot of slots) {
      const input = found.value.get(slot.row)
      if (!input || !Number.isFinite(input.x) || !Number.isFinite(input.y)) return undefined
      if (slot.parameter) found.value.set(slot.row, { ...input, parameters: [
        ...(slot.input.parameters ?? []).filter(p => p.kind !== slot.parameter!.kind), ...(input.parameters ?? []),
      ] })
    }
    return found
  }
  const starts = ({ anchors, shifts }: RestrictionSeeds) => {
    const candidates: number[][] = []
    const add = (position: (input: PointInput) => Point) => {
      const coordinates = Array<number>(dimensions).fill(0)
      for (const { input, parameter, chart, frame, offset, step } of slots) {
        if (input.locked) continue
        const point = position(input)
        if (chart) {
          try { chartCoordinates(point, chart).forEach((value, j) => { coordinates[offset + j] = value - chart.values[j] }) }
          catch { /* A hint may lie outside the current chart. */ }
        } else if (parameter && frame) {
          const projected = parameterAt(frame, point, parameter)
          if ('branch' in parameter && (!('branch' in projected) || projected.branch !== parameter.branch)) continue
          const delta = projected.value - parameter.value
          coordinates[offset] = (parameter.kind === 'conic' ? Math.atan2(Math.sin(delta), Math.cos(delta)) : delta) / step
        } else {
          coordinates[offset] = (point.x - input.x) / scale
          coordinates[offset + 1] = (point.y - input.y) / scale
        }
      }
      if (coordinates.every(Number.isFinite) && coordinates.some(value => value !== 0) &&
        !candidates.some(other => other.every((value, j) => value === coordinates[j]))) candidates.push(coordinates)
    }
    for (const shift of shifts) add(input => ({ x: input.x + shift.x, y: input.y + shift.y }))
    for (const anchor of anchors) add(() => anchor)
    return candidates
  }
  return { dimensions, evaluate, retained, dragged, bounds, slots, scale, starts }
}

export interface RestrictionSystemCache {
  derivatives: JointDerivatives
  slots: ReturnType<typeof restrictionSystem>['slots']
  scale: number
}

export function* prepareRestrictionSystem(origins: readonly ProgramLine[], result: ProgramResult,
  test: Test): Generator<void, RestrictionSystemCache | undefined> {
  const system = restrictionSystem(origins, result, result.pointInputs, result.pointInputs, undefined, test)
  const derivatives = yield* prepareJointDerivatives(system.dimensions,
    x => system.evaluate(x)?.residuals, system.bounds)
  if (derivatives) return { derivatives, slots: system.slots, scale: system.scale }
}

function reuseDerivatives(system: ReturnType<typeof restrictionSystem>, cache?: RestrictionSystemCache): JointDerivatives | undefined {
  if (!cache || cache.slots.length !== system.slots.length) return
  const factors: number[] = []
  for (let i = 0; i < system.slots.length; i++) {
    const slot = system.slots[i], previous = cache.slots[i]
    if (slot.chart || previous.chart) return
    if (slot.row !== previous.row || slot.input.locked !== previous.input.locked || slot.parameter?.kind !== previous.parameter?.kind ||
      Math.hypot(slot.input.x - previous.input.x, slot.input.y - previous.input.y) > 0.25 * cache.scale) return
    if (slot.input.locked) continue
    if (slot.parameter && previous.parameter) {
      if (Math.abs(slot.parameter.value - previous.parameter.value) > 0.25 * previous.step ||
        ('branch' in slot.parameter && 'branch' in previous.parameter && slot.parameter.branch !== previous.parameter.branch)) return
      factors.push(slot.step / previous.step)
    } else factors.push(system.scale / cache.scale, system.scale / cache.scale)
  }
  return { ...cache.derivatives,
    columns: cache.derivatives.columns.map((column, j) => column.map(v => v * factors[j])) }
}

export function solveRestrictionSystem(origins: readonly ProgramLine[], result: ProgramResult,
  inputs: ReadonlyMap<number, PointInput>, stored: ReadonlyMap<number, PointInput>,
  pointMove: { row: number; point: Point } | undefined, test: Test, cache?: RestrictionSystemCache,
  continuation = false, recoverySeeds?: () => RestrictionSeeds, dependencyDrag = false): Map<number, PointInput> | undefined {
  const system = restrictionSystem(origins, result, inputs, stored, pointMove, test)
  if (!system.dimensions) {
    const current = system.evaluate([])
    return current && conditionsHold(current.residuals) ? current.value : undefined
  }
  const derivatives = reuseDerivatives(system, cache)
  const local = dependencyDrag && derivatives?.isolated && !continuation
    ? jointProjection(system.dimensions, system.evaluate, system.retained, system.dragged, system.bounds, derivatives, true)
    : undefined
  const solved = local ?? jointProjection(system.dimensions, system.evaluate, system.retained, system.dragged, system.bounds,
    derivatives, continuation, recoverySeeds && (() => system.starts(recoverySeeds())))
  if (solved || continuation || !system.slots.some(slot => slot.chart)) return solved
  // Orthogonal projective points can give a stationary incidence residual at the
  // chart origin. Recenter one deterministic trial using the same least-squares core.
  const shift = Array.from({length:system.dimensions},(_,i) => i % 2 ? 0 : i % 4 === 0 ? 0.5 : 1)
  return jointProjection(system.dimensions,x => system.evaluate(x.map((v,i) => v + shift[i])),
    system.retained.map((v,i) => v - shift[i]),system.dragged,system.bounds)
}

export function* retryRestrictionSystem(origins: readonly ProgramLine[], result: ProgramResult,
  inputs: ReadonlyMap<number, PointInput>, test: Test, allowance?: number,
  recoverySeeds?: () => RestrictionSeeds): Generator<void, Map<number, PointInput> | undefined> {
  const system = restrictionSystem(origins, result, inputs, inputs, undefined, test)
  return yield* idleProjection(system.dimensions, system.evaluate, system.bounds, allowance,
    recoverySeeds && (() => system.starts(recoverySeeds())))
}
