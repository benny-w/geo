/* Source-level editable point recognition, independent of document evaluation. */
import type { Point } from '../geometry/types'
import type { Expression } from './parser'

export function isStoredPoint(expression: Expression): boolean {
  return expression.kind === 'call' && expression.name === 'Point' && expression.arguments.length <= 1
}

function literalNumber(expression: Expression): number | undefined {
  if (expression.kind === 'number') return expression.value
  if (expression.kind !== 'unary' || !['+', '-'].includes(expression.operator)) return undefined
  const value = literalNumber(expression.operand)
  return value === undefined ? undefined : expression.operator === '-' ? -value : value
}

export function literalPoint(expression: Expression): Point | undefined {
  if (expression.kind !== 'point') return undefined
  const x = literalNumber(expression.x), y = literalNumber(expression.y)
  return x !== undefined && y !== undefined && Number.isFinite(x) && Number.isFinite(y) ? { x, y } : undefined
}

export function isEditablePoint(expression: Expression): boolean {
  return isStoredPoint(expression) || literalPoint(expression) !== undefined
}
