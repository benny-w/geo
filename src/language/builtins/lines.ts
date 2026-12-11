/* Line constructions and supporting-line argument validation. */
import { errors } from '../../errors'
import { angleBisector, externalAngleBisector, lineRange, lineThroughPoints, parallelLine, perpendicularBisector, perpendicularLine } from '../../geometry/lines'
import { closestPoint } from '../../geometry/projection'
import { segmentMidpoint } from '../../geometry/points'
import type { CoordinateRange, CurveParameterization, LineCurve, Point } from '../../geometry/types'
import type { BuiltinFunction } from '../builtins'
import type { Value } from '../types'
import { curveValue, pointValue } from '../values'

export function lineCurve(value: Value): LineCurve | undefined {
  if (value.kind !== 'curve' || value.equation.kind !== 'line' || value.parameterization.kind !== 'line') return undefined
  return { equation: value.equation, parameterization: value.parameterization, ...(value.projective ? {projective:value.projective} : {}) }
}

export function evaluateLine([first, second]: readonly Value[], kind: 'line' | 'segment' | 'ray'): Extract<Value, { kind: 'curve' }> {
  const argumentError = kind === 'segment' ? errors.segmentArguments : kind === 'ray' ? errors.rayArguments : errors.lineArguments
  if (first.kind !== 'point') throw argumentError()
  const sourceLine = lineCurve(second)
  if (kind === 'line' && sourceLine) return curveValue(parallelLine(first.point, sourceLine))
  if (second.kind !== 'point') throw argumentError()
  const line = lineThroughPoints(first.point, second.point)
  if (!line) throw (kind === 'segment' ? errors.coincidentSegmentPoints() :
    kind === 'ray' ? errors.coincidentRayPoints() : errors.coincidentLinePoints())
  const parameterization: CurveParameterization = {
    kind: 'line', origin: first.point,
    direction: { x: second.point.x - first.point.x, y: second.point.y - first.point.y },
    segment: kind === 'segment', ...(kind === 'ray' ? { ray: true } : {}),
  }
  if (kind === 'line') return curveValue({ equation: { kind: 'line', line }, parameterization })
  const axis = Math.abs(line.b) >= Math.abs(line.a) ? 'x' : 'y'
  const inequality: CoordinateRange = kind === 'ray' ? lineRange(first.point, parameterization.direction, true) : {
    axis, min: Math.min(first.point[axis], second.point[axis]), max: Math.max(first.point[axis], second.point[axis]),
  }
  return curveValue({ equation: { kind: 'line', line, inequality }, parameterization })
}

function pointLineFunction(name: string, construct: (point: Point, line: LineCurve) => Value): BuiltinFunction {
  return {
    arities: [2], argumentError: () => errors.pointLineArguments(name),
    evaluate([first, second]) {
      const line = lineCurve(second)
      if (first.kind !== 'point' || !line) {
        throw errors.pointLineArguments(name)
      }
      // Deliberately discard segment/ray bounds: these operations use the containing line.
      return construct(first.point, line)
    },
  }
}

function angleBisectorFunction(name: string, construct: typeof angleBisector): BuiltinFunction {
  return {
    arities: [3], argumentError: () => errors.bisectorArguments(name, 'three'),
    evaluate([first, vertex, third]) {
      if (first.kind !== 'point' || vertex.kind !== 'point' || third.kind !== 'point') {
        throw errors.bisectorArguments(name, 'three')
      }
      const line = construct(first.point, vertex.point, third.point)
      if (!line) throw errors.angleArms(name)
      return curveValue(line)
    },
  }
}

export const lineFunctions: Record<string, BuiltinFunction> = {
  Line: { arities: [2], argumentError: errors.lineArguments, evaluate: args => evaluateLine(args, 'line') },
  Segment: { arities: [2], argumentError: errors.segmentArguments, evaluate: args => evaluateLine(args, 'segment') },
  Ray: { arities: [2], argumentError: errors.rayArguments, evaluate: args => evaluateLine(args, 'ray') },
  ParallelLine: pointLineFunction('ParallelLine', (point, line) => curveValue(parallelLine(point, line))),
  PerpendicularLine: pointLineFunction('PerpendicularLine', (point, line) => curveValue(perpendicularLine(point, line))),
  Foot: {
    arities: [2, 3], argumentError: errors.footArguments,
    evaluate([first, second, third]) {
      if (first.kind !== 'point' || third && (second.kind !== 'point' || third.kind !== 'point')) throw errors.footArguments()
      const line = third ? evaluateLine([second, third], 'line') : second
      const curve = lineCurve(line)
      if (!curve) throw errors.footArguments()
      const foot = closestPoint({ kind: 'line', line: curve.equation.line }, first.point)
      if (!foot) throw errors.finiteNumber()
      return pointValue(foot)
    },
  },
  PerpendicularBisector: {
    arities: [1, 2], argumentError: () => errors.bisectorArguments('PerpendicularBisector', 'two'),
    evaluate([first, second]) {
      if (second === undefined) {
        const segment = lineCurve(first)
        const center = segment && segmentMidpoint(segment)
        if (!center) throw errors.bisectorArguments('PerpendicularBisector', 'two')
        return curveValue(perpendicularLine(center, segment!))
      }
      if (first.kind !== 'point' || second.kind !== 'point') throw errors.bisectorArguments('PerpendicularBisector', 'two')
      const line = perpendicularBisector(first.point, second.point)
      if (!line) throw errors.coincidentLinePoints()
      return curveValue(line)
    },
  },
  AngleBisector: angleBisectorFunction('AngleBisector', angleBisector),
  ExternalAngleBisector: angleBisectorFunction('ExternalAngleBisector', externalAngleBisector),
}
