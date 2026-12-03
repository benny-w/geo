/* Finite vector/curve measurements and closest points on bounded paths. */
import { errors } from '../../errors'
import { circleRadius } from '../../geometry/circles'
import { closestPoint } from '../../geometry/projection'
import type { BuiltinFunction } from '../builtins'
import { finite } from '../arithmetic'
import { pointValue } from '../values'
import { lineCurve } from './lines'
import type { Value } from '../types'

function circleMeasure(name: string, measure: (radius: number) => number): BuiltinFunction {
  return { arities: [1], argumentError: () => errors.geometryArguments(name, 'a real circle'),
    evaluate([value]) {
      const radius = value.kind === 'curve' ? circleRadius(value) : undefined
      if (radius === undefined) throw errors.geometryArguments(name, 'a real circle')
      return { kind: 'number', value: finite(measure(radius)) }
    },
  }
}

function arcMeasure(name: string, measure: (radius: number, sweep: number) => number): BuiltinFunction {
  return { arities: [1], argumentError: () => errors.geometryArguments(name, 'a circular arc'),
    evaluate([value]) {
      const arc = value.kind === 'curve' && value.equation.kind === 'conic' ? value.equation.arc : undefined
      if (!arc) throw errors.geometryArguments(name, 'a circular arc')
      return { kind: 'number', value: finite(measure(arc.radius, Math.abs(arc.sweep))) }
    },
  }
}

function length(value: Value): number {
  if (value.kind === 'point') return Math.hypot(value.point.x, value.point.y)
  const line = lineCurve(value)
  if (line?.parameterization.segment) return Math.hypot(line.parameterization.direction.x, line.parameterization.direction.y)
  if (value.kind === 'curve') {
    const radius = circleRadius(value)
    if (radius !== undefined) {
      const sweep = value.equation.kind === 'conic' && value.equation.arc ? Math.abs(value.equation.arc.sweep) : 2 * Math.PI
      return radius * sweep
    }
  }
  throw errors.geometryArguments('Length', 'a point vector, segment, circle, or circular arc')
}

export const measurementFunctions: Record<string, BuiltinFunction> = {
  Length: { arities: [1], argumentError: () => errors.geometryArguments('Length', 'a point vector, segment, circle, or circular arc'),
    evaluate: ([value]) => ({ kind: 'number', value: finite(length(value)) }),
  },
  Diameter: circleMeasure('Diameter', radius => 2 * radius),
  ArcLength: arcMeasure('ArcLength', (radius, sweep) => radius * sweep),
  SectorArea: arcMeasure('SectorArea', (radius, sweep) => radius * (radius * sweep / 2)),
  Slope: {
    arities: [1], argumentError: () => errors.geometryArguments('Slope', 'a supporting line'),
    evaluate([value]) {
      const line = lineCurve(value), direction = line?.parameterization.direction
      if (!direction) throw errors.geometryArguments('Slope', 'a supporting line')
      if (direction.x === 0) throw errors.geometryUndefined('Slope')
      return { kind: 'number', value: finite(direction.y / direction.x) }
    },
  },
  ClosestPoint: {
    arities: [2], argumentError: () => errors.geometryArguments('ClosestPoint', 'a point and a curve'),
    evaluate([point, curve]) {
      if (point.kind !== 'point' || curve.kind !== 'curve') throw errors.geometryArguments('ClosestPoint', 'a point and a curve')
      const nearest = closestPoint(curve.equation, point.point)
      if (!nearest) throw errors.geometryUndefined('ClosestPoint')
      return pointValue(nearest)
    },
  },
}
