/* Constructs finite point and curve values shared by language operations. */
import type { Curve, Point } from '../geometry/types'
import { finite } from './arithmetic'
import { angleDegrees } from '../geometry/angles'
import type { Value } from './types'
import { projectivePoint } from '../geometry/projective'

export function segmentLength({ parameterization }: Curve): number | undefined {
  if (parameterization.kind === 'line' && parameterization.segment) {
    return Math.hypot(parameterization.direction.x, parameterization.direction.y)
  }
}

// Angles and segments retain their geometry until a numeric context requests a number.
export function numberValue(value: Value): Extract<Value, { kind: 'number' }> | undefined {
  if (value.kind === 'number') return value
  if (value.kind === 'curve') {
    const length = segmentLength(value)
    if (length !== undefined) return { kind: 'number', value: finite(length) }
  }
  if (value.kind === 'angle') return { kind: 'number', value: angleDegrees(value) }
}

export function pointValue(point: Point): Extract<Value, { kind: 'point' }> {
  if (point.cp) return { kind: 'point', point: projectivePoint(point.cp) }
  return { kind: 'point', point: { x: finite(point.x), y: finite(point.y) } }
}

export function curveValue({ equation, parameterization, projective }: Curve): Extract<Value, { kind: 'curve' }> {
  for (const coefficient of Object.values(equation.kind === 'line' ? equation.line : equation.conic)) finite(coefficient)
  for (const value of Object.values(parameterization)) {
    if (typeof value === 'number') finite(value)
    if (typeof value !== 'object') continue
    for (const coordinate of Object.values(value)) if (typeof coordinate === 'number') finite(coordinate)
  }
  return { kind: 'curve', equation, parameterization, ...(projective ? { projective } : {}) }
}
