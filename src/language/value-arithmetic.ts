/* Applies arithmetic, comparisons, and boolean operators to language values. */
import { errors } from '../errors'
import { coincidentPoints, negateResiduals } from '../geometry/conditions'
import { arithmetic } from './arithmetic'
import type { Value } from './types'
import { numberValue, pointValue } from './values'
import { projectiveBinary, projectiveUnary } from './projective-arithmetic'
import type { Complex } from '../geometry/complex'

export function unaryValue(operator: string, value: Value): Value {
  const promoted = projectiveUnary(operator,value)
  if (promoted) return promoted
  if (operator === '!') {
    if (value.kind !== 'condition') throw errors.conditionNegation()
    return value.negated ? { kind: 'condition', residuals: value.negated } :
      { kind: 'condition', residuals: negateResiduals(value.residuals), negated: value.residuals }
  }
  value = numberValue(value) ?? value
  const sign = operator === '-' ? -1 : 1
  if (value.kind === 'point') return pointValue({ x: sign * value.point.x, y: sign * value.point.y })
  if (value.kind !== 'number') throw errors.numericValueRequired(value.kind)
  return { kind: 'number', value: sign * value.value }
}

export function binaryValue(operator: string, left: Value, right: Value, root?: (z:Complex)=>Complex): Value {
  const promoted = projectiveBinary(operator,left,right,root)
  if (promoted) return promoted
  if (operator === '&&') {
    if (left.kind !== 'condition' || right.kind !== 'condition') throw errors.conditionConjunction()
    // Keep every signed residual, including false clauses, for joint solving.
    return { kind: 'condition', residuals: [...left.residuals, ...right.residuals] }
  }
  if (operator === '!=') return unaryValue('!', binaryValue('==', left, right))
  if (operator === '==' && left.kind === 'point' && right.kind === 'point') {
    return { kind: 'condition', residuals: coincidentPoints(left.point, right.point) }
  }
  left = numberValue(left) ?? left
  right = numberValue(right) ?? right
  if (['==', '<', '<=', '>', '>='].includes(operator)) {
    if (left.kind !== 'number' || right.kind !== 'number') throw errors.numericValueRequired(left.kind !== 'number' ? left.kind : right.kind)
    const scale = Math.max(1, Math.abs(left.value), Math.abs(right.value))
    const delta = left.value - right.value
    const difference = Number.isFinite(delta) ? delta / scale : left.value / scale - right.value / scale
    return { kind: 'condition', residuals: [{
      value: operator.startsWith('>') ? -difference : difference,
      relation: operator === '==' ? 'equal' : 'lessEqual',
      normalization: scale,
    }] }
  }
  if (left.kind !== 'number' && left.kind !== 'point') throw errors.numericValueRequired(left.kind)
  if (right.kind !== 'number' && right.kind !== 'point') throw errors.numericValueRequired(right.kind)
  if (left.kind === 'number' && right.kind === 'number') {
    return { kind: 'number', value: arithmetic(operator, left.value, right.value) }
  }
  if ((operator === '+' || operator === '-') && left.kind === 'point' && right.kind === 'point') {
    return pointValue({ x: arithmetic(operator, left.point.x, right.point.x), y: arithmetic(operator, left.point.y, right.point.y) })
  }
  if (operator === '*' && left.kind === 'number' && right.kind === 'point') return binaryValue(operator, right, left)
  if ((operator === '*' || operator === '/') && left.kind === 'point' && right.kind === 'number') {
    return pointValue({ x: arithmetic(operator, left.point.x, right.value), y: arithmetic(operator, left.point.y, right.value) })
  }
  throw errors.pointArithmeticArguments(operator)
}
