/* Combines geometry families with point, region, and measurement built-ins. */
import { errors } from '../../errors'
import { arcMidpoint } from '../../geometry/arcs'
import type { DistanceMeasurement } from '../../geometry/types'
import { measureDistanceBetweenLines, measureDistanceToObject } from '../../geometry/distance'
import { isogonalConjugate } from '../../geometry/isogonal'
import { conicCenter, midpoint, segmentMidpoint } from '../../geometry/points'
import { convexityCondition, regionArea, regionCentroid } from '../../geometry/regions'
import type { BuiltinFunction } from '../builtins'
import { finite } from '../arithmetic'
import { pointValue } from '../values'
import { polygonRegion, polygonValue, straightBoundary } from '../polygon-values'
import { lineCurve, lineFunctions } from './lines'
import { polygonFunctions } from './polygons'
import { ratioFunctions } from './ratios'
import { vectorFunctions } from './vectors'
import { measurementFunctions } from './measurements'
import { conicFunctions } from './conics'
import { intersectionFunctions } from './intersections'
import { triangleCenterFunctions } from './triangle-centers'
import { apolloniusFunctions } from './apollonius'
import { angleFunctions } from './angles'

export const geometryFunctions: Record<string, BuiltinFunction> = {
  ...apolloniusFunctions,
  ...lineFunctions,
  ...conicFunctions,
  ...intersectionFunctions,
  ...triangleCenterFunctions,
  ...angleFunctions,
  ...polygonFunctions,
  ...ratioFunctions,
  ...vectorFunctions,
  ...measurementFunctions,
  Area: {
    minArguments: 1, argumentError: () => errors.polygonQueryArguments('Area'),
    evaluate(args) {
      return { kind: 'number', value: finite(regionArea(polygonRegion(args, 'Area'))) }
    },
  },
  IsConvex: {
    minArguments: 1, argumentError: () => errors.polygonQueryArguments('IsConvex'),
    evaluate(args) {
      return { kind: 'condition', residuals: [convexityCondition(polygonRegion(args, 'IsConvex'))] }
    },
  },
  Distance: {
    arities: [2], argumentError: errors.distanceArguments,
    evaluate([first, second]) {
      let measurement: DistanceMeasurement | undefined
      if (first.kind === 'point') {
        if (second.kind !== 'point' && second.kind !== 'curve' && second.kind !== 'polygon' && second.kind !== 'region') {
          throw errors.distanceArguments()
        }
        const object = second.kind === 'curve' ? second.equation : second.kind === 'polygon' ? second.region : second
        measurement = measureDistanceToObject(first.point, object)
      } else {
        const a = lineCurve(first), b = lineCurve(second)
        if (!a || !b || a.equation.inequality || b.equation.inequality) throw errors.distanceArguments()
        measurement = measureDistanceBetweenLines(a, b)
      }
      if (!measurement) throw errors.distanceUndefined()
      return { kind: 'number', value: measurement.value, measurement }
    },
  },
  IsogonalConjugate: {
    minArguments: 2, argumentError: errors.isogonalArguments,
    evaluate([point, ...args]) {
      if (point.kind !== 'point') throw errors.isogonalArguments()
      const value = args[0]
      const vertices = args.length === 1 && value.kind === 'polygon' ? value.region.points :
        args.length === 1 && value.kind === 'region' ? value.points : args.map(value => {
          if (value.kind !== 'point') throw errors.isogonalArguments()
          return value.point
        })
      if (vertices.length < 3) throw errors.isogonalArguments()
      const conjugate = isogonalConjugate(point.point, vertices)
      if (!conjugate) throw errors.isogonalUndefined()
      return pointValue(conjugate)
    },
  },
  Polygon: {
    minArguments: 3, argumentError: errors.polygonArguments,
    evaluate: args => polygonValue(args),
  },
  Triangle: {
    arities: [3], argumentError: errors.triangleArguments,
    evaluate: args => polygonValue(args, 'Triangle'),
  },
  Region: {
    minArguments: 3, argumentError: errors.regionArguments,
    evaluate(args) {
      return { kind: 'region', points: args.map(value => {
        if (value.kind !== 'point') throw errors.regionArguments()
        return value.point
      }) }
    },
  },
  Midpoint: {
    arities: [1, 2], argumentError: errors.midpointArguments,
    evaluate([first, second]) {
      if (second === undefined) {
        if (first.kind !== 'curve' || first.equation.kind !== 'conic' || !first.equation.arc) throw errors.midpointArguments()
        return pointValue(arcMidpoint(first.equation.arc))
      }
      if (first.kind !== 'point' || second.kind !== 'point') throw errors.midpointArguments()
      return pointValue(midpoint(first.point, second.point))
    },
  },
  Center: {
    arities: [1, 2], argumentError: errors.centerArguments,
    evaluate(args) {
      if (args.length === 2) {
        if (args[0].kind !== 'point' || args[1].kind !== 'point') throw errors.centerArguments()
        return pointValue(midpoint(args[0].point, args[1].point))
      }
      const value = args[0]
      if (value.kind === 'polygon' || value.kind === 'region') {
        const point = regionCentroid(straightBoundary(value, 'Center'))
        if (!point) throw errors.centerUndefined()
        return pointValue(point)
      }
      if (value.kind !== 'curve') throw errors.centerArguments()
      const line = lineCurve(value)
      if (line && !line.parameterization.segment) throw errors.centerArguments()
      const point = line ? segmentMidpoint(line) : value.equation.kind === 'conic' ? conicCenter(value.equation.conic) : undefined
      if (!point) throw errors.centerUndefined()
      return pointValue(point)
    },
  },
}
