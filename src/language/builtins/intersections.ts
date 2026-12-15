/* Intersection, tangent, and polarity calls share tracked construction context. */
import { errors } from '../../errors'
import { circleFrame, isExternalTangent } from '../../geometry/circles'
import { commonTangentLines } from '../../geometry/common-tangents'
import { intersectionPoints } from '../../geometry/intersections'
import { conditionsHold } from '../../geometry/conditions'
import { polarLine, polePoint } from '../../geometry/polarity'
import { parameterizeEquation } from '../../geometry/parameterization'
import { tangentLines } from '../../geometry/tangents'
import type { BuiltinFunction, CallContext } from '../builtins'
import type { OrderedIntersections } from '../constructions'
import type { Value } from '../types'
import { curveValue, numberValue, pointValue } from '../values'
import { lineCurve } from './lines'
import { cpCurve, cpPointValue } from '../projective-values'
import { projectiveIntersections } from '../../geometry/projective-intersections'
import { intersectionFilterKey } from '../intersection-selection'

function evaluateIntersections([first, second]: readonly Value[], argumentError: () => Error, context: CallContext): OrderedIntersections {
  if (first.kind !== 'curve' || second.kind !== 'curve') throw argumentError()
  if (context.constructions) {
    const result = context.constructions.intersections(first, second)
    if (!result) throw errors.infiniteIntersections()
    return result
  }
  if (first.projective || second.projective) {
    const points = projectiveIntersections(cpCurve(first),cpCurve(second))
    if (!points) throw errors.infiniteIntersections()
    return { items:points.map(cpPointValue),trivialCount:0 }
  }
  const points = intersectionPoints(first.equation, second.equation)
  if (points === null) throw errors.infiniteIntersections()
  return { items: points.map(point => ({ kind: 'point', point })), trivialCount: 0 }
}

function evaluateTangents([point, curve]: readonly Value[], argumentError: () => Error,
  context: CallContext): readonly Extract<Value, { kind: 'curve' }>[] {
  if (curve.kind !== 'curve') throw argumentError()
  if (point.kind === 'curve' && point.equation.kind === 'conic' && curve.equation.kind === 'conic') {
    const lines = context.constructions ? context.constructions.commonTangents(point, curve, context.key ?? 'expression') :
      commonTangentLines(point, curve)?.map(item => item.curve)
    if (lines == null) throw errors.infiniteTangents()
    return lines.map(curveValue)
  }
  if (point.kind !== 'point') throw argumentError()
  const lines = context.constructions?.tangents(point, curve, context.key ?? 'expression') ??
    tangentLines(point.point, curve).map(item => item.curve)
  return lines.map(curveValue)
}

function circleTangentFunction(name: string, external: boolean, list: boolean): BuiltinFunction {
  const argumentError = () => errors.circleTangentArguments(name, !list)
  return {
    arities: list ? [2] : [2, 3], argumentError,
    evaluate([first, second, rawIndex], context) {
      const index = rawIndex && (numberValue(rawIndex) ?? rawIndex)
      if (index !== undefined && (index.kind !== 'number' || !Number.isInteger(index.value))) throw argumentError()
      if (first.kind !== 'curve' || second.kind !== 'curve') throw argumentError()
      const a = circleFrame(first), b = circleFrame(second)
      if (!a || !b) throw argumentError()
      const common = context.constructions ? context.constructions.commonTangents(first, second, context.key ?? 'expression') :
        commonTangentLines(first, second)?.map(item => item.curve)
      if (common == null && external) throw errors.infiniteTangents()
      const items = (common ?? []).map(curveValue).filter(value => {
        const line = lineCurve(value)
        return line && isExternalTangent(line, a, b) === external
      })
      if (list) return { kind: 'list', items }
      const offset = index === undefined ? 0 : index.value - 1
      if (offset < 0 || offset >= items.length) throw errors.listIndexBounds()
      return items[offset]
    },
  }
}

export const intersectionFunctions: Record<string, BuiltinFunction> = {
  IntersectList: {
    arities: [2], argumentError: errors.intersectionArguments,
    evaluate(args, context) {
      return { kind: 'list', items: evaluateIntersections(args, errors.intersectionArguments, context).items }
    },
  },
  Intersect: {
    arities: [2, 3, 4], argumentError: errors.intersectArguments,
    evaluateCall(call, context) {
      const args = call.arguments.slice(0, 3).map(argument => context.evaluate(argument))
      const index = args[2] && (numberValue(args[2]) ?? args[2])
      if (index !== undefined && (index.kind !== 'number' || !Number.isInteger(index.value))) {
        throw errors.intersectArguments()
      }
      const ordered = evaluateIntersections(args, errors.intersectArguments, context)
      const condition = call.arguments[3]
      let trivialCount = 0
      const points = ordered.items.filter((point, i) => {
        if (condition) {
          const bindings = new Map<string, Value>([['self', point]])
          if (context.definitionName) bindings.set(context.definitionName, point)
          const value = context.evaluate(condition, bindings)
          if (value.kind !== 'condition') throw errors.intersectCondition()
          if (!value.residuals.every(residual => residual.satisfied ?? conditionsHold([residual]))) return false
        }
        if (i < ordered.trivialCount) trivialCount++
        return true
      })
      const offset = index === undefined ? (trivialCount < points.length ? trivialCount : 0) : index.value - 1
      if (offset < 0 || offset >= points.length) throw errors.listIndexBounds()
      const [first, second] = args
      if (offset >= trivialCount && first.kind === 'curve' && second.kind === 'curve' && context.key && context.constructions)
        return context.constructions.selectIntersection(first, second, points.slice(trivialCount), offset - trivialCount,
          context.key, intersectionFilterKey(condition, context.definitionName))
      return points[offset]
    },
  },
  TangentList: {
    arities: [2], argumentError: errors.tangentListArguments,
    evaluate(args, context) {
      return { kind: 'list', items: evaluateTangents(args, errors.tangentListArguments, context) }
    },
  },
  Tangent: {
    arities: [2, 3], argumentError: errors.tangentArguments,
    evaluate(args, context) {
      const index = args[2] && (numberValue(args[2]) ?? args[2])
      if (index !== undefined && (index.kind !== 'number' || !Number.isInteger(index.value))) {
        throw errors.tangentArguments()
      }
      const lines = evaluateTangents(args, errors.tangentArguments, context)
      const offset = index === undefined ? 0 : index.value - 1
      if (offset < 0 || offset >= lines.length) throw errors.listIndexBounds()
      return lines[offset]
    },
  },
  ExternalTangentList: circleTangentFunction('ExternalTangentList', true, true),
  ExternalTangent: circleTangentFunction('ExternalTangent', true, false),
  InternalTangentList: circleTangentFunction('InternalTangentList', false, true),
  InternalTangent: circleTangentFunction('InternalTangent', false, false),
  Polar: {
    arities: [2], argumentError: errors.polarArguments,
    evaluate([object, conic]) {
      if (conic.kind !== 'curve' || conic.equation.kind !== 'conic') throw errors.polarArguments()
      const q = conic.equation.conic
      if (object.kind === 'point') {
        const line = polarLine(object.point, q)
        if (!line) throw errors.polarLineUndefined()
        const equation = { kind: 'line' as const, line }
        return curveValue({ equation, parameterization: parameterizeEquation(equation) })
      }
      const sourceLine = lineCurve(object)
      if (!sourceLine) throw errors.polarArguments()
      const point = polePoint(sourceLine.equation.line, q)
      if (!point) throw errors.poleUndefined()
      return pointValue(point)
    },
  },
}
