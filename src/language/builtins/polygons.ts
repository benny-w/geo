/* Regular polygon constructors and ordered boundary queries. */
import { errors } from '../../errors'
import { regularPolygon } from '../../geometry/regular-polygons'
import { polygonInteriorAngles, polygonPerimeter, signedPolygonArea } from '../../geometry/polygon-measurements'
import type { BuiltinFunction } from '../builtins'
import { finite } from '../arithmetic'
import { polygonValue, straightBoundary } from '../polygon-values'
import { numberValue, pointValue } from '../values'
import { evaluateLine } from './lines'
import type { Value } from '../types'

function regular(name: string, byCenter = false): BuiltinFunction {
  const argumentError = () => errors.geometryArguments(name, 'two points, a side count, and an optional direction (1 or -1)')
  return { arities: [3, 4], argumentError,
    evaluate([a, b, n, d]) {
      const sides = numberValue(n), direction = d ? numberValue(d) : { value: 1 }
      if (a.kind !== 'point' || b.kind !== 'point' || !sides || !direction) throw argumentError()
      const points = regularPolygon(a.point, b.point, sides.value, direction.value, byCenter)
      if (!points) throw errors.regularPolygonInputs(name)
      return polygonValue(points.map(pointValue))
    },
  }
}

function boundaryMeasurement(name: string, measure: (points: ReturnType<typeof straightBoundary>['points']) => number): BuiltinFunction {
  return { arities: [1], argumentError: () => errors.geometryArguments(name, 'a polygon or region'),
    evaluate([value]) { return { kind: 'number', value: finite(measure(straightBoundary(value, name).points)) } },
  }
}

function indexedBoundary(value: Value, index: Value, name: string) {
  const points = straightBoundary(value, name).points, numeric = numberValue(index)
  if (!numeric || !Number.isInteger(numeric.value) || numeric.value < 1 || numeric.value > points.length) throw errors.polygonIndex(name)
  return { points, index: numeric.value - 1 }
}

export const polygonFunctions: Record<string, BuiltinFunction> = {
  RegularPolygon: regular('RegularPolygon'),
  RegularPolygonByCenter: regular('RegularPolygonByCenter', true),
  Perimeter: boundaryMeasurement('Perimeter', polygonPerimeter),
  Semiperimeter: boundaryMeasurement('Semiperimeter', points => polygonPerimeter(points) / 2),
  SignedArea: boundaryMeasurement('SignedArea', signedPolygonArea),
  Vertex: {
    arities: [2], argumentError: () => errors.geometryArguments('Vertex', 'a polygon or region and a one-based vertex index'),
    evaluate([value, number]) {
      const { points, index } = indexedBoundary(value, number, 'Vertex')
      return pointValue(points[index])
    },
  },
  Side: {
    arities: [2], argumentError: () => errors.geometryArguments('Side', 'a polygon or region and a one-based side index'),
    evaluate([value, number]) {
      const { points, index } = indexedBoundary(value, number, 'Side')
      return value.kind === 'polygon' ? value.edges[index] :
        evaluateLine([pointValue(points[index]), pointValue(points[(index + 1) % points.length])], 'segment')
    },
  },
  InteriorAngles: {
    arities: [1], argumentError: () => errors.geometryArguments('InteriorAngles', 'a polygon or region'),
    evaluate([value]) {
      const angles = polygonInteriorAngles(straightBoundary(value, 'InteriorAngles').points)
      if (!angles) throw errors.geometryUndefined('InteriorAngles')
      return { kind: 'list', items: angles.map(angle => ({ kind: 'number', value: finite(angle) })) }
    },
  },
}
