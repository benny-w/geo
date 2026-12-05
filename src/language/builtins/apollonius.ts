/* List-first Apollonius construction and its one-based selector. */
import { errors } from '../../errors'
import { apolloniusCircles, type ApolloniusObject } from '../../geometry/apollonius'
import { circleRadius } from '../../geometry/circles'
import type { BuiltinFunction } from '../builtins'
import type { Value } from '../types'
import { curveValue, numberValue } from '../values'

export function apolloniusObject(value: Value): ApolloniusObject | undefined {
  if (value.kind === 'point') return { kind: 'circle', center: value.point, radius: 0 }
  if (value.kind !== 'curve') return
  const frame = value.parameterization
  if (value.equation.kind === 'line' && !value.equation.inequality && frame.kind === 'line' && !frame.segment && !frame.ray) {
    return { kind: 'line', line: value.equation.line }
  }
  const radius = circleRadius(value)
  if (radius !== undefined && frame.kind === 'conic' && value.equation.kind === 'conic' && !value.equation.arc) return { kind: 'circle', center: frame.focus, radius }
}
function apolloniusFunction(list: boolean): BuiltinFunction {
  const argumentError = () => errors.apolloniusArguments(list)
  return {
    arities: list ? [3] : [3, 4], argumentError,
    evaluate(args, context) {
      const objects = args.slice(0, 3).map(apolloniusObject)
      const index = args[3] && (numberValue(args[3]) ?? args[3])
      if (objects.some(o => !o) || index && (index.kind !== 'number' || !Number.isInteger(index.value))) throw argumentError()
      const found = context.constructions ? context.constructions.apollonius(args.slice(0, 3), context.key ?? 'expression') :
        apolloniusCircles(objects as ApolloniusObject[])?.map(o => curveValue(o.curve))
      if (found == null) throw errors.infiniteApollonius()
      if (list) return { kind: 'list', items: found }
      const offset = index === undefined ? 0 : index.value - 1
      if (offset < 0 || offset >= found.length) throw errors.listIndexBounds()
      return found[offset]
    },
  }
}
export const apolloniusFunctions: Record<string, BuiltinFunction> = {
  ApolloniusList: apolloniusFunction(true),
  Apollonius: apolloniusFunction(false),
}
