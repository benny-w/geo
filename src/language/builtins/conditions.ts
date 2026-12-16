/* Predicate argument validation; geometry retains signed residuals for solving. */
import { separatedByCurve } from '../../geometry/separation'
import { errors } from '../../errors'
import { coincidentPoints, collinear, concurrent, containedByCurve, cyclic, distinctResiduals, intersectingSegments, liesOn, parallel } from '../../geometry/conditions'
import { regionContainment } from '../../geometry/regions'
import { tangentCondition } from '../../geometry/tangent-condition'
import { dot, unitVector } from '../../geometry/vectors'
import { lineCurve } from './lines'
import type { Point } from '../../geometry/types'
import type { BuiltinFunction } from '../builtins'
import { numberValue } from '../values'

const distinctArgumentError = () => errors.conditionArguments('IsDistinct',
  'two or more points, optionally followed by a finite real sensitivity')

export const conditionFunctions: Record<string, BuiltinFunction> = {
  IsSeparated: {
    arities: [3], argumentError: () => errors.conditionArguments('IsSeparated', 'two points and a curve'),
    evaluate([a, b, curve]) {
      if (a.kind !== 'point' || b.kind !== 'point' || curve.kind !== 'curve') throw errors.conditionArguments('IsSeparated', 'two points and a curve')
      return { kind: 'condition', residuals: separatedByCurve(a.point, b.point, curve) }
    },
  },
  IsCoincident: {
    arities: [2], argumentError: () => errors.conditionArguments('IsCoincident', 'two points'),
    evaluate([a, b]) {
      if (a.kind !== 'point' || b.kind !== 'point') throw errors.conditionArguments('IsCoincident', 'two points')
      return { kind: 'condition', residuals: coincidentPoints(a.point, b.point) }
    },
  },
  IsIntersecting: {
    arities: [2], argumentError: () => errors.conditionArguments('IsIntersecting', 'two segments'),
    evaluate(args) {
      const endpoints = args.map(value => {
        const line = lineCurve(value)
        if (!line?.parameterization.segment) throw errors.conditionArguments('IsIntersecting', 'two segments')
        const { origin, direction } = line.parameterization
        return [origin, { x: origin.x + direction.x, y: origin.y + direction.y }]
      })
      return { kind: 'condition', residuals: intersectingSegments(endpoints[0][0], endpoints[0][1], endpoints[1][0], endpoints[1][1]) }
    },
  },
  IsPerpendicular: {
    arities: [2], argumentError: () => errors.conditionArguments('IsPerpendicular', 'two supporting lines'),
    evaluate(args) {
      const directions = args.map(value => {
        const line = lineCurve(value), direction = line && unitVector(line.parameterization.direction)
        if (!direction) throw errors.conditionArguments('IsPerpendicular', 'two supporting lines')
        return direction
      })
      return { kind: 'condition', residuals: [{ value: dot(directions[0], directions[1]), relation: 'equal' }] }
    },
  },
  IsTangent: {
    arities: [2], argumentError: () => errors.conditionArguments('IsTangent', 'two curves'),
    evaluate([first, second]) {
      if (first.kind !== 'curve' || second.kind !== 'curve') throw errors.conditionArguments('IsTangent', 'two curves')
      return { kind: 'condition', residuals: tangentCondition(first, second) }
    },
  },
  IsDistinct: {
    minArguments: 2, argumentError: distinctArgumentError,
    evaluate(args) {
      const last = args[args.length - 1]
      const sensitivity = last.kind === 'number' || last.kind === 'curve' ? numberValue(last) : undefined
      const pointArgs = sensitivity ? args.slice(0, -1) : args
      const margin = sensitivity?.value ?? 0
      if (pointArgs.length < 2 || !Number.isFinite(margin)) throw distinctArgumentError()
      const points = pointArgs.map(value => {
        if (value.kind !== 'point') throw distinctArgumentError()
        return value.point
      })
      return { kind: 'condition', residuals: distinctResiduals(points, margin) }
    },
  },
  IsContained: membershipCondition('IsContained'),
  IsParallel: {
    arities: [2], argumentError: () => errors.conditionArguments('IsParallel', 'two lines'),
    evaluate(args) {
      const lines = args.map(value => {
        if (value.kind !== 'curve' || value.equation.kind !== 'line') throw errors.conditionArguments('IsParallel', 'two lines')
        return value.equation.line
      })
      const value = parallel(lines[0], lines[1])
      if (value === undefined) throw errors.conditionUndefined('IsParallel')
      return { kind: 'condition', residuals: [{ value, relation: 'equal' }] }
    },
  },
  IsCollinear: pointCondition('IsCollinear', 3, points => collinear(points[0], points[1], points[2])),
  IsCyclic: {
    arities: [4], argumentError: () => errors.conditionArguments('IsCyclic', 'four points'),
    evaluate(args) {
      const points = args.map(value => {
        if (value.kind !== 'point') throw errors.conditionArguments('IsCyclic', 'four points')
        return value.point
      })
      return { kind: 'condition', residuals: cyclic(points) }
    },
  },
  IsOn: membershipCondition('IsOn'),
  IsConcurrent: {
    arities: [3], argumentError: () => errors.conditionArguments('IsConcurrent', 'three lines'),
    evaluate(args) {
      const lines = args.map(value => {
        if (value.kind !== 'curve' || value.equation.kind !== 'line') throw errors.conditionArguments('IsConcurrent', 'three lines')
        return value.equation.line
      })
      return { kind: 'condition', residuals: [concurrent(lines)] }
    },
  },
}

function membershipCondition(name: 'IsOn' | 'IsContained'): BuiltinFunction {
  const argumentError = () => errors.conditionArguments(name, 'a point and a curve, polygon, or region')
  return {
    arities: [2], argumentError,
    evaluate([point, object]) {
      if (point.kind !== 'point') throw argumentError()
      if (object.kind === 'curve') {
        return { kind: 'condition', residuals: (name === 'IsContained' ? containedByCurve : liesOn)(point.point, object) }
      }
      if (object.kind !== 'region' && object.kind !== 'polygon') throw argumentError()
      const region = object.kind === 'polygon' ? object.region : object
      const residual = regionContainment(region, point.point)
      if (!residual) throw errors.conditionUndefined(name)
      // A polygon's signed distance vanishes only on its perimeter. Keep the
      // continuous residual for solving, without the interior's display truth.
      if (name === 'IsOn' && object.kind === 'polygon') {
        return { kind: 'condition', residuals: [{ ...residual, relation: 'equal', satisfied: undefined }] }
      }
      return { kind: 'condition', residuals: [residual] }
    },
  }
}

function pointCondition(name: string, count: number,
  test: (points: readonly Point[]) => number | undefined): BuiltinFunction {
  const argumentError = () => errors.conditionArguments(name, `${count === 3 ? 'three' : 'four'} points`)
  return {
    arities: [count], argumentError,
    evaluate(args) {
      const points = args.map(value => {
        if (value.kind !== 'point') throw argumentError()
        return value.point
      })
      const value = test(points)
      if (value === undefined || !Number.isFinite(value)) throw errors.conditionUndefined(name)
      const origin = points[0]
      const scale = Math.max(...points.map(point => Math.hypot(point.x - origin.x, point.y - origin.y))) || 1
      const power = 2
      return { kind: 'condition', residuals: [{ value, relation: 'equal', normalization: scale ** power, power }] }
    },
  }
}
