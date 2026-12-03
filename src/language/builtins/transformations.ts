/* Validates reflection, rotation, and translation calls for supported geometric values. */
import { errors } from '../../errors'
import { reflectPoint } from '../../geometry/points'
import { reflectAngle, reflectCurve } from '../../geometry/reflections'
import { lineCurve } from './lines'
import { rotation, transformAngle, transformCurve, transformPoint, translation } from '../../geometry/transformations'
import type { Point, RigidTransform } from '../../geometry/types'
import type { BuiltinFunction } from '../builtins'
import type { Value } from '../types'
import { curveValue, numberValue, pointValue } from '../values'
import { mapRegionIsometry } from '../../geometry/regions'
import { inversionArguments, inversionImage, inversionError } from '../inversion'

function transformValue(value: Value, transform: RigidTransform, argumentError: () => Error): Value {
  const point = (p: Point) => pointValue(transformPoint(p, transform)).point
  const curve = (source: Extract<Value, { kind: 'curve' }>) => {
    const mapped = transformCurve(source, transform)
    if (!mapped) throw errors.finiteNumber()
    return curveValue(mapped)
  }
  switch (value.kind) {
    case 'point': return { kind: 'point', point: point(value.point) }
    case 'curve': return curve(value)
    case 'polygon': return { kind: 'polygon', edges: value.edges.map(curve), region: mapRegionIsometry(value.region, point) }
    case 'region': return mapRegionIsometry(value, point)
    case 'angle': {
      const angle = transformAngle(value, transform)
      return { ...angle, vertex: pointValue(angle.vertex).point }
    }
    default: throw argumentError()
  }
}

export const transformationFunctions: Record<string, BuiltinFunction> = {
  Invert: {
    arities: [2, 3], argumentError: () => inversionError('Expected Invert(object, circle) or Invert(object, center, radius).'),
    evaluate([object, center, radius]) {
      if (object.kind !== 'point' && object.kind !== 'curve') throw inversionError('Invert expects a point, line or circle.')
      return inversionImage(object, inversionArguments(center, radius))
    },
  },
  NegativeInvert: {
    arities: [3], argumentError: () => inversionError('Expected NegativeInvert(object, center, radius).'),
    evaluate([object, center, radius]) {
      if (object.kind !== 'point' && object.kind !== 'curve') throw inversionError('NegativeInvert expects a point, line or circle.')
      return inversionImage(object, inversionArguments(center, radius, true))
    },
  },
  InversionImage: {
    arities: [3], argumentError: () => inversionError('Expected InversionImage(object, center, radius).'),
    evaluate([object, center, radius]) { return inversionImage(object, inversionArguments(center, radius)) },
  },
  Reflect: {
    arities: [2], argumentError: errors.reflectionArguments,
    evaluate([object, mirror]) {
      if (mirror.kind === 'curve' && mirror.equation.kind === 'conic') {
        if (object.kind !== 'point' && object.kind !== 'curve') throw errors.reflectionArguments()
        return inversionImage(object, inversionArguments(mirror))
      }
      const line = lineCurve(mirror)
      if (mirror.kind !== 'point' && !line) throw errors.reflectionArguments()
      const axis = mirror.kind === 'point' ? mirror.point : line!.equation.line
      const point = (source: Point) => {
        const reflected = reflectPoint(source, axis)
        if (!reflected) throw errors.finiteNumber()
        return pointValue(reflected)
      }
      const curve = (source: Extract<Value, { kind: 'curve' }>) => {
        const reflected = reflectCurve(source, axis)
        if (!reflected) throw errors.finiteNumber()
        return curveValue(reflected)
      }
      switch (object.kind) {
        case 'point': return point(object.point)
        case 'curve': return curve(object)
        case 'region': return mapRegionIsometry(object, p => point(p).point)
        case 'polygon': return { kind: 'polygon', edges: object.edges.map(curve),
          region: mapRegionIsometry(object.region, p => point(p).point) }
        case 'angle': {
          const angle = reflectAngle(object, axis)
          if (!angle) throw errors.finiteNumber()
          return { ...angle, vertex: pointValue(angle.vertex).point }
        }
        default: throw errors.reflectionArguments()
      }
    },
  },
  Rotate: {
    arities: [3], argumentError: errors.rotateArguments,
    evaluate([object, angle, center]) {
      const degrees = numberValue(angle)
      if (!degrees || center.kind !== 'point') throw errors.rotateArguments()
      return transformValue(object, rotation(degrees.value, center.point), errors.rotateArguments)
    },
  },
  Translate: {
    arities: [2], argumentError: errors.translateArguments,
    evaluate([object, vector]) {
      if (vector.kind !== 'point') throw errors.translateArguments()
      return transformValue(object, translation(vector.point), errors.translateArguments)
    },
  },
}
