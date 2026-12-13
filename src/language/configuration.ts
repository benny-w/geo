/* Prepares wizard conditions and isolated program trials over original free inputs. */
import { createError, errorDiagnostic } from '../errors'
import { conditionsHold } from '../geometry/conditions'
import { configurationSearch, type ConfigurationSearchOptions } from '../geometry/configuration-search'
import type { ConditionResidual, CurveParameter, Point, PointInput } from '../geometry/types'
import type { IntersectionHistory } from '../geometry/intersection-tracking'
import { isEditablePoint, isStoredPoint, literalPoint } from './editable-points'
import { parseCondition, type Expression } from './parser'
import { evaluateInProgram, evaluateProgram, evaluateProgramTrial, parseProgram, type ProgramLine } from './program'
import type { ProgramResult } from './types'
import { getDependentRows, referencedNames } from './dependencies'
import { distanceNamePairs } from './distance-shorthand'
import { boundedParameterValue } from '../geometry/parameterization'
import { configurationSignature, sameConfiguration } from '../geometry/configuration-equivalence'
import { isRestriction, restrictedPointOrigins, restrictionArgument } from './restrictions'
import { centeredConfiguration, configurationPoints, permitsRigidMotion } from './configuration-motion'
import { projectiveChart, pointInChart } from '../geometry/projective-chart'

export interface ConfigurationSolution {
  inputs: ReadonlyMap<number, PointInput>
  intersections: IntersectionHistory
}
interface ConfigurationCondition { row: number; expression: Expression; label?: string }

export function configurationConditions(source: string): ConfigurationCondition[] {
  const conditions: ConfigurationCondition[] = []
  source.split('\n').forEach((text, i) => {
    if (!text.trim()) return
    try { conditions.push({ row: i + 1, expression: parseCondition(text) }) }
    catch (error) { throw createError(`Line ${i + 1}: ${errorDiagnostic(error).message}`, 'syntax') }
  })
  if (!conditions.length) throw createError('Enter a condition.')
  return conditions
}

export function configurationResiduals(conditions: readonly ConfigurationCondition[], result: ProgramResult): ConditionResidual[] {
  return conditions.flatMap(({ expression, row, label }) => {
    try {
      const value = evaluateInProgram(expression, result, `configuration:${row}`)
      if (value.kind !== 'condition') throw createError('Expected a comparison or geometric condition.')
      return [...value.residuals]
    } catch (error) { throw createError(`${label ?? `Line ${row}`}: ${errorDiagnostic(error).message}`) }
  })
}

function restrictionConditions(lines: ProgramLine[], initial: ProgramResult): ConfigurationCondition[] {
  const origins = restrictedPointOrigins(lines, initial)
  return lines.flatMap(line => {
    const call = line.statement?.expression
    if (!call || !isRestriction(call)) return []
    restrictionArgument(call)
    if (!origins.has(line.row) || line.name || line.names) throw createError(`Invalid Restrict at line ${line.row}.`)
    return [{ row: line.row, expression: call.conditionExpression ?? call.arguments[1], label: `Restrict at line ${line.row}` }]
  })
}

function relevantRows(conditions: readonly ConfigurationCondition[], lines: readonly ProgramLine[], initial: ProgramResult): Set<number> {
  const relevant = new Set<number>()
  const pending = conditions.flatMap(condition => [...referencedNames(condition.expression)]).flatMap(name => {
    const names = initial.dependencyGraph.definitions.has(name) ? [name] :
      [name, ...distanceNamePairs(name).flat()]
    return names.flatMap(part => [...initial.dependencyGraph.definitions.get(part) ?? []])
  })
  // Unmentioned free points are genuine freedoms of the diagram too. Include the
  // displayed construction so distinctness and pose reduction use its full shape.
  pending.push(...initial.graphs.map(graph => graph.row))
  for (const line of lines) if (line.statement && isEditablePoint(line.statement.expression)) pending.push(line.row)
  // Existing Restrict conditions also have to remain satisfied throughout the figure.
  for (const line of lines) if (line.statement?.expression.kind === 'call' && line.statement.expression.name === 'Restrict') pending.push(line.row)
  while (pending.length) {
    const row = pending.pop()!
    if (relevant.has(row)) continue
    relevant.add(row)
    pending.push(...initial.dependencyGraph.dependencies.get(row) ?? [])
  }
  return relevant
}

function inputSlots(lines: readonly ProgramLine[], initial: ProgramResult, stored: ReadonlyMap<number, PointInput>, relevant: ReadonlySet<number>,
  scale: number, rigid: boolean, options: ConfigurationSearchOptions) {
  let dimensions = 0, constrainedCount = 0
  let anchor: Point | undefined, oriented = false
  const moving = lines.filter(line => line.statement && isEditablePoint(line.statement.expression) &&
    (initial.lineValues.get(line.row)?.kind === 'point' || literalPoint(line.statement.expression) ||
      line.statement.expression.kind === 'call' && !line.statement.expression.arguments.length)).map(line => line.row)
  const recoverable = getDependentRows(initial.dependencyGraph, moving)
  const slots = lines.flatMap(line => {
    const expression = line.statement?.expression
    if (!expression || !isEditablePoint(expression) || !relevant.has(line.row) || line.error ||
      (line.name && initial.dependencyGraph.definitions.get(line.name)?.size !== 1)) return []
    const value = initial.lineValues.get(line.row)
    const input: PointInput = initial.pointInputs.get(line.row) ?? stored.get(line.row) ?? literalPoint(expression) ??
      (value?.kind === 'point' ? value.point : { x: 0, y: 0 })
    if (input.locked) return []
    const constrained = isStoredPoint(expression) && expression.kind === 'call' && expression.arguments.length === 1
    let parameterStep = scale
    if (constrained && expression.kind === 'call') {
      let usable = value?.kind === 'point' || recoverable.has(line.row)
      try {
        const curve = evaluateInProgram(expression.arguments[0], initial, `configuration-curve:${line.row}`)
        if (curve.kind === 'curve') {
          const frame = curve.parameterization
          usable ||= frame.kind !== 'empty'
          if (frame.kind === 'line') parameterStep = frame.segment ? 1 : scale / (Math.hypot(frame.direction.x, frame.direction.y) || 1)
          if (frame.kind === 'parallel') parameterStep = scale / (Math.hypot(frame.direction.x, frame.direction.y) || 1)
          if (frame.kind === 'crossing') parameterStep = scale / (Math.max(Math.hypot(frame.u.x, frame.u.y), Math.hypot(frame.v.x, frame.v.y)) || 1)
        }
      } catch { /* A moving upstream input may recover an initially undefined curve. */ }
      if (!usable) return []
    }
    const offset = dimensions
    const chart = input.cp ? projectiveChart(input) : undefined
    let axes: Point[] = [{ x: 1, y: 0 }, { x: 0, y: 1 }]
    if (!constrained && rigid && !options.countTranslations) {
      if (!anchor) { anchor = input; axes = [] }
      else if (!options.countRotations && !oriented) {
        const dx = input.x - anchor.x, dy = input.y - anchor.y, length = Math.hypot(dx, dy)
        axes = [length ? { x: dx / length, y: dy / length } : { x: 1, y: 0 }]
        oriented = true
      }
    }
    dimensions += chart ? 4 : constrained ? 1 : axes.length
    const branchIndex = constrained ? constrainedCount++ : 0
    return [{ row: line.row, input, constrained, axes, chart, parameterStep, branchIndex, offset, literal: !isStoredPoint(expression),
      curve: constrained && !chart && expression.kind === 'call' ? expression.arguments[0] : undefined }]
  })
  return { slots, dimensions }
}

export async function findConfigurations(
  source: string, stored: ReadonlyMap<number, PointInput>, sliders: ReadonlyMap<number, number>,
  intersections: IntersectionHistory, conditionSource: string, options: ConfigurationSearchOptions = {},
): Promise<ConfigurationSolution[]> {
  const conditions = configurationConditions(conditionSource)
  // Prepared ASTs, Restrict caches, and branch histories belong to this search.
  const lines = parseProgram(source, true)
  const initial = evaluateProgram(lines, stored, undefined, undefined, sliders, intersections)
  conditions.push(...restrictionConditions(lines, initial))
  const relevant = relevantRows(conditions, lines, initial)
  // A condition's types may become valid after escaping an initially collapsed figure.
  // Syntax is already checked; value failures invalidate individual numerical trials.
  const points = [...initial.lineValues].flatMap(([row, v]) => relevant.has(row) && v.kind === 'point' ? [v.point] : [])
  let initialResiduals: ConditionResidual[] | undefined
  let conditionError: unknown
  try { initialResiduals = configurationResiduals(conditions, initial) } catch (error) { conditionError = error }
  const positionScale = Math.max(1, ...points.map(p => Math.hypot(p.x - points[0].x, p.y - points[0].y)))
  const scale = Math.max(positionScale, ...(initialResiduals ?? []).map(r => r.normalization ?? 1))
  const rigid = ![...stored.values()].some(input => input.locked) && permitsRigidMotion([...conditions.map(condition => condition.expression),
    ...lines.flatMap(line => relevant.has(line.row) && line.statement ? [line.statement.expression] : [])], initial)
  const { slots, dimensions } = inputSlots(lines, initial, stored, relevant, scale, rigid, options)
  // A half-turn can reach the other side of a directional inequality while
  // preserving lengths, angles, and relative heights that were already equal.
  let alternateStart: number[] | undefined
  if (!rigid && ![...stored.values()].some(input => input.locked || input.cp)) {
    const free = slots.filter(slot => !slot.constrained && slot.axes.length === 2)
    if (free.length > 1 && slots.every(slot => !slot.chart)) {
      const center = free[0].input
      alternateStart = Array(dimensions).fill(0)
      for (const { input, offset } of free) {
        alternateStart[offset] = 2 * (center.x - input.x) / scale
        alternateStart[offset + 1] = 2 * (center.y - input.y) / scale
      }
    }
  }
  const solutions: ConfigurationSolution[] = []
  const configurations: number[][] = []
  let latest: ProgramResult | undefined
  let evaluatedConditions = false
  function evaluate(x: readonly number[], restart: number): ConditionResidual[] | undefined {
    const inputs = new Map(stored)
    for (const slot of slots) {
      const { input, offset, row } = slot
      if (slot.chart) inputs.set(row,pointInChart(slot.chart,slot.chart.values.map((v,i) => v + x[offset + i]),input))
      else if (slot.constrained) {
        const kinds = ['line', 'conic', 'parallel', 'crossing'] as const
        const parameters: CurveParameter[] = kinds.map(kind => {
          const previous = input.parameters?.find(p => p.kind === kind)
          const value = (previous?.value ?? 0) + x[offset] * (kind === 'conic' ? Math.PI : slot.parameterStep)
          if (kind === 'line' || kind === 'conic') return { kind, value }
          const branch = restart === 0 && previous && 'branch' in previous ? previous.branch :
            ((restart >>> (slot.branchIndex % 6)) & 1 ? -1 : 1) as -1 | 1
          return { kind, value, branch }
        })
        inputs.set(row, { ...input, parameters })
      } else {
        const dx = slot.axes.reduce((sum, axis, i) => sum + axis.x * x[offset + i], 0)
        const dy = slot.axes.reduce((sum, axis, i) => sum + axis.y * x[offset + i], 0)
        inputs.set(row, { x: input.x + scale * dx, y: input.y + scale * dy,
          ...(slot.literal ? { retainPrecision: true as const } : {}) })
      }
    }
    latest = evaluateProgramTrial(lines, inputs, initial.dependencyGraph, sliders, intersections)
    // Existing independent row errors remain scoped to those rows. A trial must not
    // break a previously valid construction, or leave an existing Restrict unsolved.
    if (latest.errors.some(error => !initial.errors.some(old => old.row === error.row)) ||
      lines.some(line => line.statement?.expression.kind === 'call' && line.statement.expression.name === 'Restrict' &&
        latest!.errors.some(error => error.row === line.row))) return undefined
    try {
      const residuals = configurationResiduals(conditions, latest)
      evaluatedConditions = true
      return residuals
    } catch (error) { conditionError ??= error; return undefined }
  }
  await configurationSearch(dimensions, evaluate, (x, restart) => {
    const residuals = evaluate(x, restart)
    if (!latest || !residuals || !conditionsHold(residuals)) return false
    // Include fixed and calculated participating points, so their relative positions
    // distinguish shapes even when only one original free point is being moved.
    const distances = configurationSignature([...latest.lineValues].flatMap(([row, value]) =>
      relevant.has(row) ? configurationPoints(value) : []), options)
    if (configurations.some(previous => sameConfiguration(previous, distances))) return false
    let inputs = new Map(latest.pointInputs)
    // Synthetic trial parameters allow family changes. Persist only the active
    // family after moving a constrained point, as an ordinary drag would do.
    try {
      for (const slot of slots) {
        if (!slot.curve) continue
        const curve = evaluateInProgram(slot.curve, latest, `configuration-curve:${slot.row}`)
        const input = inputs.get(slot.row)
        if (curve.kind !== 'curve' || !input) return false
        const parameter = input.parameters?.find(p => p.kind === curve.parameterization.kind)
        if (!parameter) return false
        const value = boundedParameterValue(curve.parameterization, parameter.value)
        inputs.set(slot.row, { x: input.x, y: input.y, parameters: [{ ...parameter, value }] })
      }
    } catch { return false }
    if (!options.countTranslations) {
      const centered = centeredConfiguration(lines, latest, inputs, trial => {
        try {
          return !trial.errors.some(error => !latest!.errors.some(old => old.row === error.row)) &&
            conditionsHold(configurationResiduals(conditions, trial))
        } catch { return false }
      })
      latest = centered.result
      inputs = new Map(centered.inputs)
    }
    configurations.push(distances)
    solutions.push({ inputs, intersections: latest.intersectionHistory })
    return true
  }, options, alternateStart)
  if (options.cancelled?.()) return []
  if (!evaluatedConditions && conditionError) throw conditionError
  return solutions
}
