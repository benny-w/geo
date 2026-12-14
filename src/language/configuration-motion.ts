/* Detects coordinate-independent constructions and translates solved inputs safely. */
import type { Point, PointInput } from '../geometry/types'
import { configurationCenter, isCurveTranslation } from '../geometry/configuration-equivalence'
import { isEditablePoint, isStoredPoint } from './editable-points'
import { evaluateInProgram, evaluateProgramTrial, type ProgramLine } from './program'
import type { Expression } from './parser'
import type { ProgramResult, Value } from './types'

export function configurationPoints(value: Value): Point[] {
  if (value.kind === 'point') return [value.point]
  if (value.kind === 'angle') return [value.vertex]
  if (value.kind === 'list') return value.items.flatMap(configurationPoints)
  if (value.kind === 'region') return [...value.points]
  if (value.kind === 'polygon') return [...value.region.points]
  return []
}

function translatedValue(before: Value, after: Value, shift: Point): boolean {
  if (before.kind !== after.kind) return false
  if (before.kind === 'curve' && after.kind === 'curve') return isCurveTranslation(before, after, shift)
  if (before.kind === 'list' && after.kind === 'list') return before.items.length === after.items.length &&
    before.items.every((item, i) => translatedValue(item, after.items[i], shift))
  if (before.kind === 'angle' && after.kind === 'angle' &&
    (Math.abs(before.start - after.start) > 1e-7 || Math.abs(before.sweep - after.sweep) > 1e-7)) return false
  const points = configurationPoints(before), next = configurationPoints(after)
  return points.length === next.length && points.every((p, i) =>
    Math.hypot(next[i].x - p.x - shift.x, next[i].y - p.y - shift.y) <= 1e-6 * Math.max(1, Math.hypot(shift.x, shift.y)))
}

// Conservative: coordinate access, fixed inline points, and implicit equations may
// anchor a construction to the world. Keep all search freedoms in those cases.
export function permitsRigidMotion(expressions: readonly Expression[], result: ProgramResult, translationOnly = false): boolean {
  if ([...result.pointInputs.values()].some(p => p.cp)) return false
  function visit(expression: Expression, root = false): boolean {
    switch (expression.kind) {
      case 'point': return root && isEditablePoint(expression)
      case 'member': return false
      case 'unary': {
        try { if (evaluateInProgram(expression, result, 'configuration-motion').kind === 'point') return false } catch { /* Keep recovery from collapsed figures. */ }
        return visit(expression.operand)
      }
      case 'binary': {
        if (translationOnly && ['==', '!=', '<', '<=', '>', '>='].includes(expression.operator)) {
          const { left, right } = expression
          if (left.kind === 'member' && right.kind === 'member' &&
            (left.name === 'x' || left.name === 'y') && left.name === right.name)
            return visit(left.object) && visit(right.object)
        }
        if (!['==', '!=', '<', '<=', '>', '>=', '&&'].includes(expression.operator)) {
          try { if (evaluateInProgram(expression, result, 'configuration-motion').kind === 'point') return false } catch { /* A collapsed figure can recover. */ }
        }
        return visit(expression.left) && visit(expression.right)
      }
      case 'call':
        return expression.name !== 'Graph' && (expression.name !== 'Point' || root) &&
          (expression.name !== 'Slope' || translationOnly) &&
          !['Dot', 'Cross', 'UnitVector', 'PerpendicularVector', 'Translate'].includes(expression.name) &&
          (expression.name !== 'Length' || !translationOnly || expression.arguments.some(argument => {
            try { return evaluateInProgram(argument, result, 'configuration-motion').kind === 'curve' }
            catch { return false }
          })) &&
          expression.arguments.every(arg => visit(arg)) && (!expression.conditionExpression || visit(expression.conditionExpression))
      case 'index': return visit(expression.object) && visit(expression.index)
      case 'list': return expression.items.every(item => visit(item))
      default: return true
    }
  }
  return expressions.every(expression => visit(expression, true))
}

export function centeredConfiguration(lines: ProgramLine[], result: ProgramResult, inputs: ReadonlyMap<number, PointInput>,
  valid: (result: ProgramResult) => boolean): { result: ProgramResult; inputs: ReadonlyMap<number, PointInput> } {
  if ([...inputs.values()].some(p => p.cp)) return {result,inputs}
  if ([...inputs.values()].some(input => input.locked)) return { result, inputs }
  const points = [...new Set([...result.lineValues.values()].flatMap(configurationPoints))]
  const center = configurationCenter(points)
  const shifts = [{ x: -center.x, y: -center.y }, { x: -center.x, y: 0 }, { x: 0, y: -center.y }]
    .sort((a, b) => Math.hypot(center.x + a.x, center.y + a.y) - Math.hypot(center.x + b.x, center.y + b.y))
  for (const shift of shifts) {
    if (Math.hypot(shift.x, shift.y) < 1e-9) continue
    const moved = new Map(inputs)
    for (const line of lines) {
      const expression = line.statement?.expression, value = result.lineValues.get(line.row)
      if (!expression || !isEditablePoint(expression) || value?.kind !== 'point' ||
        isStoredPoint(expression) && expression.kind === 'call' && expression.arguments.length) continue
      moved.set(line.row, { ...inputs.get(line.row), x: value.point.x + shift.x, y: value.point.y + shift.y,
        ...(!isStoredPoint(expression) ? { retainPrecision: true as const } : {}) })
    }
    const trial = evaluateProgramTrial(lines, moved, result.dependencyGraph, result.sliderInputs, result.intersectionHistory)
    if (!valid(trial)) continue
    // A normalization must translate the entire point diagram, including constrained
    // and calculated points. Never move fixed definitions backward to force a fit.
    const translated = [...result.lineValues].every(([row, value]) => {
      const after = trial.lineValues.get(row)
      return !!after && translatedValue(value, after, shift)
    })
    if (translated) return { result: trial, inputs: trial.pointInputs }
  }
  return { result, inputs }
}
