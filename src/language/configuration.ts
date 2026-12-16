/* Prepares wizard conditions and isolated program trials over original free inputs. */
import { createError, errorDiagnostic } from '../errors'
import { conditionsHold, distinctResiduals, restrictionPrecision } from '../geometry/conditions'
import { configurationSearch, type ConfigurationSearchOptions } from '../geometry/configuration-search'
import type { ConditionResidual, CurveParameter, Point, PointInput } from '../geometry/types'
import type { IntersectionHistory } from '../geometry/intersection-tracking'
import { isEditablePoint, isStoredPoint, literalPoint } from './editable-points'
import { parseCondition, type Expression } from './parser'
import { evaluateInProgram, evaluateProgram, evaluateProgramTrial, parseProgram, type ProgramLine } from './program'
import type { ProgramResult } from './types'
import { getDependentRows, referencedNames } from './dependencies'
import { distanceNamePairs, pointPairArgument } from './distance-shorthand'
import { boundedParameterValue } from '../geometry/parameterization'
import { configurationSignature, sameConfiguration } from '../geometry/configuration-equivalence'
import { isRestriction, restrictedPointOrigins, restrictionArgument } from './restrictions'
import { centeredConfiguration, configurationPoints, permitsRigidMotion } from './configuration-motion'
import { projectiveChart, pointInChart } from '../geometry/projective-chart'
import { realAffinePoint } from '../geometry/projective'
import { intersectionAlternatives } from './intersection-selection'

export interface ConfigurationSolution {
  inputs: ReadonlyMap<number, PointInput>
  intersections: IntersectionHistory
}
export interface ConfigurationAlignment { direction: 'horizontal' | 'vertical'; first: string | number; second: string | number }
export interface ConfigurationOptions extends ConfigurationSearchOptions { alignment?: ConfigurationAlignment }

interface ConfigurationCondition { row: number; expression: Expression; label?: string }

export function configurationConditions(source: string, alignment?: ConfigurationAlignment): ConfigurationCondition[] {
  const conditions: ConfigurationCondition[] = []
  source.split('\n').forEach((text, i) => {
    if (!text.trim()) return
    try { conditions.push({ row: i + 1, expression: parseCondition(text, { allowSingleEquals: true }) }) }
    catch (error) { throw createError(`Line ${i + 1}: ${errorDiagnostic(error).message}`, 'syntax') }
  })
  if (!conditions.length && !alignment) throw createError('Enter a condition.')
  if (alignment && (alignment.first === '' || alignment.second === '' || alignment.first === alignment.second))
    throw createError('Choose two different points for line alignment.')
  return conditions
}

function alignmentPoint(result: ProgramResult, reference: string | number): Point | undefined {
  const value = typeof reference === 'number' ? result.lineValues.get(reference) : result.variables.get(reference)
  if (value?.kind === 'point') return value.point.cp ? realAffinePoint(value.point.cp) : value.point
}

export function configurationResiduals(conditions: readonly ConfigurationCondition[], result: ProgramResult,
  alignment?: ConfigurationAlignment): ConditionResidual[] {
  const residuals = conditions.flatMap(({ expression, row, label }) => {
    try {
      const value = evaluateInProgram(expression, result, `configuration:${row}`)
      if (value.kind !== 'condition') throw createError('Expected a comparison or geometric condition.')
      return [...value.residuals]
    } catch (error) { throw createError(`${label ?? `Line ${row}`}: ${errorDiagnostic(error).message}`) }
  })
  if (alignment) {
    const first = alignmentPoint(result, alignment.first), second = alignmentPoint(result, alignment.second)
    if (!first || !second) throw createError('Line alignment requires two finite real points.')
    const axis = alignment.direction === 'horizontal' ? 'y' : 'x'
    const length = Math.hypot(second.x - first.x, second.y - first.y) || 1
    residuals.push({ value: (second[axis] - first[axis]) / length, relation: 'equal', normalization: length },
      ...distinctResiduals([first, second]))
  }
  return residuals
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

function relevantRows(conditions: readonly ConfigurationCondition[], lines: readonly ProgramLine[], initial: ProgramResult,
  alignment?: ConfigurationAlignment): Set<number> {
  const relevant = new Set<number>()
  const names = conditions.flatMap(condition => [...referencedNames(condition.expression)])
  const pending = names.flatMap(name => {
    const names = initial.dependencyGraph.definitions.has(name) ? [name] :
      [name, ...distanceNamePairs(name).flat()]
    return names.flatMap(part => [...initial.dependencyGraph.definitions.get(part) ?? []])
  })
  if (alignment) {
    for (const reference of [alignment.first, alignment.second]) {
      if (typeof reference === 'number') pending.push(reference)
      else pending.push(...initial.dependencyGraph.definitions.get(reference) ?? [])
    }
  }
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

function coordinateAlignment(expression: Expression): ConfigurationAlignment | undefined {
  if (expression.kind !== 'binary') return
  const { left, operator, right } = expression
  if (operator === '&&') return coordinateAlignment(left) ?? coordinateAlignment(right)
  if (operator === '==' && left.kind === 'member' && right.kind === 'member' && left.name === right.name &&
    (left.name === 'x' || left.name === 'y') && left.object.kind === 'variable' && right.object.kind === 'variable' &&
    left.object.name !== right.object.name) {
    return { direction: left.name === 'y' ? 'horizontal' : 'vertical', first: left.object.name, second: right.object.name }
  }
}

function originalPoint(line: ProgramLine, initial: ProgramResult, stored: ReadonlyMap<number, PointInput>): PointInput {
  const value = initial.lineValues.get(line.row)
  return initial.pointInputs.get(line.row) ?? stored.get(line.row) ?? literalPoint(line.statement!.expression) ??
    (value?.kind === 'point' ? value.point : { x: 0, y: 0 })
}

function targetMagnitude(expression: Expression, initial: ProgramResult): number {
  if (expression.kind !== 'binary') return 0
  const { left, right, operator } = expression
  if (operator === '&&') return Math.max(targetMagnitude(left, initial), targetMagnitude(right, initial))
  if (operator !== '==') return 0
  return Math.max(0, ...[left, right].flatMap(operand => {
    if (referencedNames(operand).size) return []
    try {
      const value = evaluateInProgram(operand, initial, 'configuration-target')
      return value.kind === 'number' ? [Math.abs(value.value)] : []
    } catch { return [] }
  }))
}

function inputSlots(lines: readonly ProgramLine[], initial: ProgramResult, stored: ReadonlyMap<number, PointInput>, relevant: ReadonlySet<number>,
  scale: number, translations: boolean, rotations: boolean, alignment?: ConfigurationAlignment) {
  let dimensions = 0, constrainedCount = 0
  const unique = (line: ProgramLine) => !line.error && (!line.name || initial.dependencyGraph.definitions.get(line.name)?.size === 1)
  const free = lines.filter(line => {
    const expression = line.statement?.expression
    return expression && relevant.has(line.row) && unique(line) && (literalPoint(expression) ||
      expression.kind === 'call' && expression.name === 'Point' && !expression.arguments.length)
  })
  const first = alignment && free.find(line => line.name === alignment.first || line.row === alignment.first)
  const second = alignment && free.find(line => line.name === alignment.second || line.row === alignment.second)
  const anchorRow = translations ? (first && second ? first.row : free[0]?.row) : undefined
  const orientationRow = anchorRow === undefined ? undefined :
    first && second ? second.row : rotations ? free[1]?.row : undefined
  const anchorLine = free.find(line => line.row === anchorRow)
  const anchor = anchorLine && originalPoint(anchorLine, initial, stored)
  const moving = lines.filter(line => line.statement && isEditablePoint(line.statement.expression) &&
    (initial.lineValues.get(line.row)?.kind === 'point' || literalPoint(line.statement.expression) ||
      line.statement.expression.kind === 'call' && !line.statement.expression.arguments.length)).map(line => line.row)
  const recoverable = getDependentRows(initial.dependencyGraph, moving)
  const slots = lines.flatMap(line => {
    const expression = line.statement?.expression
    if (!expression || !isEditablePoint(expression) || !relevant.has(line.row) || !unique(line)) return []
    const value = initial.lineValues.get(line.row)
    const input = originalPoint(line, initial, stored)
    if (input.locked) return []
    const constrained = isStoredPoint(expression) && expression.kind === 'call' && expression.arguments.length === 1
    let parameterStep = scale, parameterCenter = 0
    if (constrained && expression.kind === 'call') {
      let usable = value?.kind === 'point' || recoverable.has(line.row)
      const argument = expression.arguments[0]
      if (argument.kind === 'call' && ['Line', 'Segment', 'Ray'].includes(argument.name)) {
        parameterStep = 1
        parameterCenter = 0.5 - (input.parameters?.find(p => p.kind === 'line')?.value ?? 0)
      }
      try {
        const curve = pointPairArgument(evaluateInProgram(argument, initial, `configuration-curve:${line.row}`), 'Point', 0, 1)
        if (curve.kind === 'curve') {
          const frame = curve.parameterization
          usable ||= frame.kind !== 'empty'
          if (frame.kind === 'line') {
            parameterStep = frame.segment || frame.ray ? 1 : scale / (Math.hypot(frame.direction.x, frame.direction.y) || 1)
            parameterCenter = (0.5 - (input.parameters?.find(p => p.kind === 'line')?.value ?? 0)) / parameterStep
          }
          if (frame.kind === 'conic') parameterCenter = -(input.parameters?.find(p => p.kind === 'conic')?.value ?? 0) / Math.PI
          if (frame.kind === 'parallel') parameterStep = scale / (Math.hypot(frame.direction.x, frame.direction.y) || 1)
          if (frame.kind === 'crossing') parameterStep = scale / (Math.max(Math.hypot(frame.u.x, frame.u.y), Math.hypot(frame.v.x, frame.v.y)) || 1)
        }
      } catch { /* A moving upstream input may recover an initially undefined curve. */ }
      if (!usable) return []
    }
    const offset = dimensions
    const chart = input.cp ? projectiveChart(input) : undefined
    let axes: Point[] = [{ x: 1, y: 0 }, { x: 0, y: 1 }]
    let base = input
    if (line.row === anchorRow) axes = []
    if (anchor && line.row === orientationRow) {
      if (first && second && alignment) {
        const horizontal = alignment.direction === 'horizontal'
        axes = [horizontal ? { x: 1, y: 0 } : { x: 0, y: 1 }]
        base = { ...input, x: horizontal ? input.x : anchor.x, y: horizontal ? anchor.y : input.y }
      } else {
        const dx = input.x - anchor.x, dy = input.y - anchor.y, length = Math.hypot(dx, dy)
        axes = [length ? { x: dx / length, y: dy / length } : { x: 1, y: 0 }]
      }
    }
    dimensions += chart ? 4 : constrained ? 1 : axes.length
    const branchIndex = constrained ? constrainedCount++ : 0
    return [{ row: line.row, input, base, constrained, axes, chart, parameterStep, parameterCenter, branchIndex, offset, literal: !isStoredPoint(expression),
      curve: constrained && !chart && expression.kind === 'call' ? expression.arguments[0] : undefined }]
  })
  return { slots, dimensions, anchor }
}

export async function findConfigurations(
  source: string, stored: ReadonlyMap<number, PointInput>, sliders: ReadonlyMap<number, number>,
  intersections: IntersectionHistory, conditions: ConfigurationCondition[],
  verify: (solution: ConfigurationSolution) => boolean, options: ConfigurationOptions,
): Promise<void> {
  const { alignment } = options
  const symmetries = alignment ? { ...options, countRotations: false } : options
  // Prepared ASTs, Restrict caches, and branch histories belong to this search.
  const lines = parseProgram(source, true)
  const initial = evaluateProgram(lines, stored, undefined, undefined, sliders, intersections)
  conditions = [...conditions, ...restrictionConditions(lines, initial)]
  if (alignment && [alignment.first, alignment.second].some(reference => typeof reference === 'number'
    ? !lines.some(line => line.row === reference && line.statement) : !initial.dependencyGraph.definitions.has(reference)))
    throw createError('Choose two existing points for line alignment.')
  const relevant = relevantRows(conditions, lines, initial, alignment)
  // A condition's types may become valid after escaping an initially collapsed figure.
  // Syntax is already checked; value failures invalidate individual numerical trials.
  const points = lines.flatMap(line => {
    const expression = line.statement?.expression
    if (!expression || !relevant.has(line.row) || !isEditablePoint(expression)) return []
    const input = originalPoint(line, initial, stored)
    return input.parameters || input.cp ? [] : [input]
  })
  const positionScale = Math.max(1, ...points.map(p => Math.hypot(p.x - points[0].x, p.y - points[0].y)))
  let scale = Math.max(positionScale, ...conditions.map(condition => targetMagnitude(condition.expression, initial)))
  let conditionError: unknown
  for (const condition of conditions) {
    try {
      const residuals = configurationResiduals([condition], initial)
      // A far-away constructed intersection should not set the step size for
      // every free input. Wider starts are explored separately.
      for (const row of residuals) scale = Math.max(scale, Math.min(positionScale * 4, (row.normalization ?? 1) ** (1 / (row.power ?? 1))))
    } catch (error) { conditionError ??= error }
  }
  const pose = alignment ?? conditions.map(condition => coordinateAlignment(condition.expression)).find(value => value !== undefined)
  const canMove = ![...initial.pointInputs.values()].some(input => input.locked || input.cp)
  const expressions = [...conditions.map(condition => condition.expression),
    ...lines.flatMap(line => relevant.has(line.row) && line.statement ? [line.statement.expression] : [])]
  const translations = canMove && !symmetries.countTranslations && permitsRigidMotion(expressions, initial, true)
  const rotations = canMove && !alignment && !symmetries.countRotations && permitsRigidMotion(expressions, initial)
  const { slots, dimensions, anchor } = inputSlots(lines, initial, stored, relevant, scale, translations, rotations, pose)
  const free = slots.filter(slot => !slot.constrained && !slot.chart)
  const origin = anchor ?? free[0]?.input ?? { x: 0, y: 0 }
  const center = Array<number>(dimensions).fill(0), spread = Array<number>(dimensions).fill(1)
  for (const slot of slots) {
    if (slot.constrained && !slot.chart) {
      center[slot.offset] = slot.parameterCenter
      spread[slot.offset] = Math.min(1, 1 / slot.parameterStep)
    }
    for (const [i, axis] of slot.axes.entries()) {
      if (slot.constrained || slot.chart) break
      center[slot.offset + i] = ((origin.x - slot.base.x) * axis.x + (origin.y - slot.base.y) * axis.y) / scale
    }
  }
  const preferred: number[][] = []
  if (canMove && !rotations && free.length > 1) {
    const first = pose && alignmentPoint(initial, pose.first), second = pose && alignmentPoint(initial, pose.second)
    const angle = pose && first && second
      ? (pose.direction === 'horizontal' ? 0 : Math.PI / 2) - Math.atan2(second.y - first.y, second.x - first.x)
      : 0
    // Try both axis directions. Directional conditions can reject either one.
    for (const turn of [angle, angle + Math.PI]) {
      if (Math.abs(turn) < 1e-12) continue
      const start = Array<number>(dimensions).fill(0)
      for (const { input, base, offset, axes } of free) {
        const x = input.x - origin.x, y = input.y - origin.y
        const dx = origin.x + x * Math.cos(turn) - y * Math.sin(turn) - base.x
        const dy = origin.y + x * Math.sin(turn) + y * Math.cos(turn) - base.y
        axes.forEach((axis, i) => { start[offset + i] = (axis.x * dx + axis.y * dy) / scale })
      }
      preferred.push(start)
    }
  }
  if (free.length >= 3) {
    // A spread polygon provides well-separated inputs even when the live
    // diagram is collapsed or an intersection is stuck at a segment endpoint.
    const fixed = free.findIndex(slot => !slot.axes.length)
    const oriented = free.findIndex(slot => slot.axes.length === 1)
    const pivot = Math.max(0, fixed)
    for (const radius of [0.5, 1, 0.25]) {
      for (const direction of [1, -1]) {
        const layout = free.map((_, i) => {
          const angle = direction * 2 * Math.PI * (i - pivot) / free.length
          return { x: Math.cos(angle) - 1, y: Math.sin(angle) }
        })
        const axis = free[oriented]?.axes[0], side = layout[oriented]
        const angle = axis && side ? Math.atan2(axis.y, axis.x) - Math.atan2(side.y, side.x) : 0
        for (const turn of axis && pose && symmetries.countReflections ? [angle, angle + Math.PI] : [angle]) {
          const start = [...center]
          const cos = Math.cos(turn), sin = Math.sin(turn)
          layout.forEach(({ x, y }, index) => {
            const { axes, offset } = free[index]
            const dx = radius * (x * cos - y * sin)
            const dy = radius * (x * sin + y * cos)
            axes.forEach((axis, i) => { start[offset + i] += axis.x * dx + axis.y * dy })
          })
          preferred.push(start)
        }
      }
    }
  }
  const configurations: number[][] = []
  let latest: ProgramResult | undefined
  let evaluatedConditions = false
  const localHistories = new Map<number, IntersectionHistory>()
  const alternatives = intersectionAlternatives(options.restarts ?? 256)
  const allowedErrors = new Set(initial.errors.map(error => error.row))
  const restrictionRows = new Set(lines.filter(line => line.statement && isRestriction(line.statement.expression)).map(line => line.row))
  const validRows = (result: ProgramResult) => result.errors.every(error => allowedErrors.has(error.row) && !restrictionRows.has(error.row))
  function approachesUndefinedConstruction(result: ProgramResult): boolean {
    const points = free.flatMap(({ row }) => {
      const value = result.lineValues.get(row)
      return value?.kind === 'point' ? [{ row, point: value.point }] : []
    })
    const origin = points[0]?.point
    if (!origin) return false
    const extent = Math.max(...points.map(({ point }) => Math.hypot(point.x - origin.x, point.y - origin.y)))
    // Several normalized equations can combine with a shallow derivative near
    // a collision, so allow for more than one unit of solver precision.
    const resolution = 32 * restrictionPrecision * extent
    const failedRows = new Set(result.errors.map(error => error.row))
    for (const [i, { row, point }] of points.entries()) {
      for (const { point: other } of points.slice(0, i)) {
        const gap = Math.hypot(point.x - other.x, point.y - other.y)
        if (gap === 0 || gap > resolution) continue
        // A vanished segment or circle can make an equality approach zero at
        // a boundary where its construction is undefined.
        const inputs = new Map(result.pointInputs)
        inputs.set(row, { ...other, retainPrecision: true })
        const collapsed = evaluateProgramTrial(lines, inputs, initial.dependencyGraph, sliders, result.intersectionHistory)
        if (collapsed.errors.some(error => !failedRows.has(error.row))) return true
      }
    }
    return false
  }
  function evaluate(x: readonly number[], restart: number, starting = false): ConditionResidual[] | undefined {
    const alternate = alternatives.forRestart(restart)
    const baseRestart = alternate?.restart ?? restart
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
          const branchBit = slot.branchIndex < 6 ? (baseRestart >>> slot.branchIndex) & 1 :
            Math.imul(baseRestart + 1, Math.imul(slot.branchIndex + 1, 0x9e3779b9)) >>> 31
          const branch = baseRestart === 0 && previous && 'branch' in previous ? previous.branch : branchBit ? -1 : 1
          return { kind, value, branch }
        })
        inputs.set(row, { ...input, parameters })
      } else {
        const dx = slot.axes.reduce((sum, axis, i) => sum + axis.x * x[offset + i], 0)
        const dy = slot.axes.reduce((sum, axis, i) => sum + axis.y * x[offset + i], 0)
        inputs.set(row, { x: slot.base.x + scale * dx, y: slot.base.y + scale * dy,
          ...(slot.literal ? { retainPrecision: true as const } : {}) })
      }
    }
    const history = localHistories.get(restart) ?? alternate?.history ?? intersections
    const selection = alternatives.choices(x, restart, history, starting)
    latest = evaluateProgramTrial(lines, inputs, initial.dependencyGraph, sliders, history, selection?.choose)
    selection?.finish()
    // Existing independent row errors remain scoped to those rows. A trial must not
    // break a previously valid construction, or leave an existing Restrict unsolved.
    if (!validRows(latest)) return undefined
    try {
      const residuals = configurationResiduals(conditions, latest, alignment)
      // Keep numerical probes on the construction branches selected at the start.
      if (restart !== 0 && !localHistories.has(restart)) localHistories.set(restart, latest.intersectionHistory)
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
      relevant.has(row) ? configurationPoints(value) : []), symmetries)
    if (configurations.some(previous => sameConfiguration(previous, distances))) return false
    if (approachesUndefinedConstruction(latest)) return false
    let inputs = new Map(latest.pointInputs)
    // Synthetic trial parameters allow family changes. Persist only the active
    // family after moving a constrained point, as an ordinary drag would do.
    try {
      for (const slot of slots) {
        if (!slot.curve) continue
        const curve = pointPairArgument(evaluateInProgram(slot.curve, latest, `configuration-curve:${slot.row}`), 'Point', 0, 1)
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
          return validRows(trial) && conditionsHold(configurationResiduals(conditions, trial, alignment))
        } catch { return false }
      })
      latest = centered.result
      inputs = new Map(centered.inputs)
    }
    if (!verify({ inputs, intersections: latest.intersectionHistory })) return false
    configurations.push(distances)
    return true
  }, options, { preferred, center, spread, takeAlternative: alternatives.take })
  if (!options.cancelled?.() && !evaluatedConditions && conditionError) throw conditionError
}
