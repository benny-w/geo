/* Numeric vector products and point-valued directions. */
import { errors } from '../../errors'
import { cross, dot, unitVector } from '../../geometry/vectors'
import type { BuiltinFunction } from '../builtins'
import type { Point } from '../../geometry/types'
import type { Value } from '../types'
import { finite } from '../arithmetic'
import { pointValue } from '../values'
import { lineCurve } from './lines'

function vector(value: Value, name: string): Point {
  const line = lineCurve(value)
  if (value.kind === 'point') return value.point
  if (line) return line.parameterization.direction
  throw errors.geometryArguments(name, 'a point vector or supporting line')
}

function product(name: string, calculate: (a: Point, b: Point) => number): BuiltinFunction {
  return { arities: [2], argumentError: () => errors.geometryArguments(name, 'two point vectors'),
    evaluate([a, b]) {
      if (a.kind !== 'point' || b.kind !== 'point') throw errors.geometryArguments(name, 'two point vectors')
      return { kind: 'number', value: finite(calculate(a.point, b.point)) }
    },
  }
}

export const vectorFunctions: Record<string, BuiltinFunction> = {
  Dot: product('Dot', dot), Cross: product('Cross', cross),
  UnitVector: {
    arities: [1], argumentError: () => errors.geometryArguments('UnitVector', 'a point vector or supporting line'),
    evaluate([value]) {
      const unit = unitVector(vector(value, 'UnitVector'))
      if (!unit) throw errors.geometryUndefined('UnitVector')
      return pointValue(unit)
    },
  },
  PerpendicularVector: {
    arities: [1], argumentError: () => errors.geometryArguments('PerpendicularVector', 'a point vector or supporting line'),
    evaluate([value]) {
      const { x, y } = vector(value, 'PerpendicularVector')
      return pointValue({ x: -y, y: x })
    },
  },
}
