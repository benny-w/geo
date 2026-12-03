/* Validates ordinary and directed angle constructors and their point/line overloads. */
import { errors } from '../../errors'
import { angleBetweenLines, angleThroughPoints, directedAngle } from '../../geometry/angles'
import type { BuiltinFunction } from '../builtins'
import { lineCurve } from './lines'

function angleFunction(name: string, directed = false): BuiltinFunction {
  const argumentError = () => errors.angleArguments(name)
  return {
    arities: [2, 3], argumentError,
    evaluate(args) {
      let angle
      if (args.length === 3) {
        const points = args.map(value => {
          if (value.kind !== 'point') throw argumentError()
          return value.point
        })
        angle = angleThroughPoints(points[0], points[1], points[2])
        if (!angle) throw errors.anglePoints(name)
      } else {
        const first = lineCurve(args[0]), second = lineCurve(args[1])
        if (!first || !second) throw argumentError()
        angle = angleBetweenLines(first, second, directed)
        if (!angle) throw errors.angleVertex(name)
      }
      return directed ? directedAngle(angle) : angle
    },
  }
}

export const angleFunctions: Record<string, BuiltinFunction> = {
  Angle: angleFunction('Angle'),
  DirectedAngle: angleFunction('DirectedAngle', true),
  MeasuredAngle: angleFunction('MeasuredAngle', true),
}
