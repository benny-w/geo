/* Maps a coupled restriction component to world coordinates and curve parameters.
 * Supporting curves are reevaluated by the caller for every simultaneous trial.
 */
import { prepareJointDerivatives, type JointDerivatives } from '../geometry/joint-derivatives'
import { errors } from '../errors'
import { jointDimensionLimit, jointProjection, jointResidualLimit, type ProjectionBounds } from '../geometry/joint-projection'
import type { ConditionResidual, Curve, Point, PointInput } from '../geometry/types'
import { getDependentRows } from './dependencies'
import { conditionsHold } from '../geometry/conditions'
import { literalPoint } from './editable-points'
import { evaluateExpression } from './evaluator'
import type { ProgramLine } from './program'
import type { ProgramResult } from './types'

type Test = (inputs: ReadonlyMap<number, PointInput>) => {
  residuals: readonly ConditionResidual[]; value: Map<number, PointInput>
} | undefined

function restrictionSystem(origins: readonly ProgramLine[], result: ProgramResult,
  inputs: ReadonlyMap<number, PointInput>, stored: ReadonlyMap<number, PointInput>,
  pointMove: { row: number; point: Point } | undefined, test: Test) {
  if (origins.length > jointDimensionLimit / 2) throw errors.restrictionSystemLimit()
  const initial: PointInput[] = origins.map(origin => {
    const value = result.lineValues.get(origin.row)
    const input = result.pointInputs.get(origin.row) ?? inputs.get(origin.row) ??
      literalPoint(origin.statement!.expression) ?? (value?.kind === 'point' ? value.point : undefined)
    if (!input) throw errors.restrictionSystemUndefined()
    return input
  })
  const scale = Math.max(1, ...initial.map(p => Math.hypot(p.x - initial[0].x, p.y - initial[0].y)))
  let dimensions = 0
  const retained: number[] = [], dragged: number[] = []
  const bounds: ProjectionBounds[] = []
  const slots = origins.map((origin, i) => {
    const expression = origin.statement!.expression, input = initial[i]
    const previous = stored.get(origin.row) ?? input
    let curve: Curve | undefined
    if (expression.kind === 'call' && expression.arguments.length) {
      const value = evaluateExpression(expression.arguments[0], name => {
        if ((result.dependencyGraph.definitions.get(name)?.values().next().value ?? Infinity) >= origin.row) throw errors.undefinedVariable(name)
        const value = result.variables.get(name)
        if (!value) throw errors.failedDefinition(name)
        return value
      })
      if (value.kind !== 'curve') throw errors.pointArguments()
      curve = value
    }
    const frame = curve?.parameterization
    if (frame?.kind === 'empty') throw errors.restrictionSystemUndefined()
    const parameter = frame && input.parameters?.find(p => p.kind === frame.kind)
    if (frame && !parameter) throw errors.restrictionSystemUndefined()
    const direction = frame && frame.kind !== 'conic' ? frame.kind === 'crossing'
      ? parameter && 'branch' in parameter && parameter.branch === -1 ? frame.v : frame.u : frame.direction : undefined
    const step = direction ? scale / (Math.hypot(direction.x, direction.y) || 1) : 1
    const offset = dimensions
    dimensions += frame ? 1 : 2
    if (pointMove?.row === origin.row) dragged.push(...Array.from({ length: frame ? 1 : 2 }, (_, j) => offset + j))
    if (parameter) {
      bounds.push({ min: frame?.kind === 'line' && (frame.segment || frame.ray) ? -parameter.value / step : -Infinity,
        max: frame?.kind === 'line' && frame.segment ? (1 - parameter.value) / step : Infinity })
      const saved = previous.parameters?.find(p => p.kind === parameter.kind) ?? parameter
      const delta = saved.value - parameter.value
      retained.push((parameter.kind === 'conic' ? Math.atan2(Math.sin(delta), Math.cos(delta)) : delta) / (step || 1))
    } else {
      bounds.push({ min: -Infinity, max: Infinity }, { min: -Infinity, max: Infinity })
      retained.push((previous.x - input.x) / scale, (previous.y - input.y) / scale)
    }
    return { row: origin.row, input, parameter, offset, step: step || 1, literal: !!literalPoint(expression) }
  })
  const evaluate = (x: readonly number[]) => {
    const trial = new Map<number, PointInput>()
    for (const { row, input, parameter, offset, step, literal } of slots) {
      trial.set(row, parameter ? { ...input, parameters: [{ ...parameter, value: parameter.value + x[offset] * step }] } :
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
  return { dimensions, evaluate, retained, dragged, bounds, slots, scale }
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
    if (slot.row !== previous.row || slot.parameter?.kind !== previous.parameter?.kind ||
      Math.hypot(slot.input.x - previous.input.x, slot.input.y - previous.input.y) > 0.25 * cache.scale) return
    if (slot.parameter && previous.parameter) {
      if (Math.abs(slot.parameter.value - previous.parameter.value) > 0.25 * previous.step ||
        ('branch' in slot.parameter && 'branch' in previous.parameter && slot.parameter.branch !== previous.parameter.branch)) return
      factors.push(slot.step / previous.step)
    } else factors.push(system.scale / cache.scale, system.scale / cache.scale)
  }
  return { references: cache.derivatives.references,
    columns: cache.derivatives.columns.map((column, j) => column.map(v => v * factors[j])) }
}

// Prefer a small clearance around inputs that were distinct before the move.
// Earlier independent points anchor the clearance; downstream restriction outputs
// have not been solved yet. An explicitly required coincidence still wins.
function separationPreferences(origins: readonly ProgramLine[], result: ProgramResult,
  stored: ReadonlyMap<number, PointInput>, system: ReturnType<typeof restrictionSystem>) {
  const affected = getDependentRows(result.dependencyGraph, origins.map(origin => origin.row))
  const moving = new Set(origins.map(origin => origin.row))
  const anchors = [...result.lineValues].flatMap(([row, value]) =>
    value.kind === 'point' && row < origins[0].row && !moving.has(row) && !affected.has(row) ? [{ row, point: value.point }] : [])
  const previous = system.slots.map(slot => ({ row: slot.row, point: stored.get(slot.row) ?? slot.input }))
  const neighborhoods = previous.map(a => [...anchors].sort((b, c) =>
    Math.hypot(a.point.x - b.point.x, a.point.y - b.point.y) - Math.hypot(a.point.x - c.point.x, a.point.y - c.point.y)).slice(0, 4))
  const scale = Math.max(system.scale, ...previous.flatMap((a, i) =>
    neighborhoods[i].map(b => Math.hypot(a.point.x - b.point.x, a.point.y - b.point.y))))
  const pairs: { a: number; b: number; anchor?: Point; clearance: number }[] = []
  const add = (a: typeof previous[number], b: typeof previous[number], anchor = false) => {
    const distance = Math.hypot(a.point.x - b.point.x, a.point.y - b.point.y)
    if (distance <= 1e-7 * scale) return
    pairs.push({ a: a.row, b: b.row, ...(anchor ? { anchor: b.point } : {}), clearance: 0.01 * scale })
  }
  previous.forEach((a, i) => {
    for (const b of previous.slice(i + 1)) add(a, b)
    for (const b of neighborhoods[i]) add(a, b, true)
  })
  if (!pairs.length) return undefined
  return (inputs: ReadonlyMap<number, PointInput>): ConditionResidual[] => pairs.map(({ a, b, anchor, clearance }) => {
    const first = inputs.get(a)!, second = anchor ?? inputs.get(b)!
    return { value: (clearance - Math.hypot(first.x - second.x, first.y - second.y)) / scale, relation: 'lessEqual' }
  })
}

export function solveRestrictionSystem(origins: readonly ProgramLine[], result: ProgramResult,
  inputs: ReadonlyMap<number, PointInput>, stored: ReadonlyMap<number, PointInput>,
  pointMove: { row: number; point: Point } | undefined, test: Test, cache?: RestrictionSystemCache): Map<number, PointInput> | undefined {
  const system = restrictionSystem(origins, result, inputs, stored, pointMove, test)
  const chosen = jointProjection(system.dimensions, system.evaluate, system.retained, system.dragged, system.bounds,
    reuseDerivatives(system, cache))
  const preferences = separationPreferences(origins, result, stored, system)
  if (!preferences) return chosen
  if (chosen) {
    const clearance = preferences(chosen)
    if (conditionsHold(clearance, 1e-10)) return chosen
  }
  const separated = jointProjection(system.dimensions, x => {
    const trial = system.evaluate(x)
    return trial && { ...trial, residuals: [...trial.residuals,
      ...preferences(trial.value).slice(0, jointResidualLimit - trial.residuals.length)] }
  }, system.retained, system.dragged, system.bounds)
  return separated ?? chosen
}
