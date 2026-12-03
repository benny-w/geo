/* Constructs finite point and curve values shared by language operations. */
import type { Curve, Point } from '../geometry/types'
import { finite } from './arithmetic'
import { angleDegrees } from '../geometry/angles'
import type { Value } from './types'

// Angles and point-name lines keep their geometry until a numeric context requests a number.
export function numberValue(value: Value): Extract<Value, { kind: 'number' }> | undefined {
  if (value.kind === 'number') return value
  if (value.kind === 'curve' && value.distanceFallback !== undefined) return { kind: 'number', value: value.distanceFallback }
  if (value.kind === 'angle') return { kind: 'number', value: angleDegrees(value) }
}

export function pointValue(point: Point): Extract<Value, { kind: 'point' }> {
  return { kind: 'point', point: { x: finite(point.x), y: finite(point.y) } }
}

export function curveValue({ equation, parameterization }: Curve): Extract<Value, { kind: 'curve' }> {
  for (const coefficient of Object.values(equation.kind === 'line' ? equation.line : equation.conic)) finite(coefficient)
  for (const value of Object.values(parameterization)) {
    if (typeof value === 'number') finite(value)
    if (typeof value !== 'object') continue
    for (const coordinate of Object.values(value)) if (typeof coordinate === 'number') finite(coordinate)
  }
  return { kind: 'curve', equation, parameterization }
}
