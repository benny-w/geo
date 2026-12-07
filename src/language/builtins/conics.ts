/* Circle and conic built-ins validate inputs and delegate geometry calculations. */
import { errors } from '../../errors'
import { arcMidpoint, arcThroughPoints, type ArcKind } from '../../geometry/arcs'
import { circleFrame, circleRadius, circleThroughPoints, circleWithRadius } from '../../geometry/circles'
import { focalConic, focusDirectrixParabola } from '../../geometry/focal-conics'
import { conicFoci } from '../../geometry/conic-foci'
import { similitudeCenter } from '../../geometry/similitude-centers'
import { conicThroughPoints } from '../../geometry/conic-construction'
import { radicalAxis, radicalCenter } from '../../geometry/radical-circles'
import { centeredConic } from '../../geometry/polar-conics'
import { excenter, triangleCenter } from '../../geometry/triangle-centers'
import { lineThroughPoints } from '../../geometry/lines'
import { closestPoint } from '../../geometry/projection'
import { finite } from '../arithmetic'
import type { BuiltinFunction } from '../builtins'
import type { Value } from '../types'
import { curveValue, numberValue, pointValue } from '../values'
import { lineCurve } from './lines'
import { excenterArguments, triangleArguments } from './triangle-centers'

function radicalArguments(args: readonly Value[], argumentError: () => Error) {
  return args.map(value => {
    if (value.kind === 'point') return centeredConic(value.point, { x: 0, y: 0 }, { x: 0, y: 0 })
    const circle = value.kind === 'curve' ? circleFrame(value) : undefined
    if (!circle) throw argumentError()
    return circle
  })
}

function evaluateCircle([first, second, third]: readonly Value[]): Value {
  if (first.kind !== 'point') throw errors.circleArguments()
  if (third !== undefined) {
    if (second.kind !== 'point' || third.kind !== 'point') throw errors.circleArguments()
    const circle = circleThroughPoints(first.point, second.point, third.point)
    if (!circle) throw errors.coincidentCirclePoints()
    return curveValue(circle)
  } else {
    const radius = second.kind === 'point' ? Math.hypot(second.point.x - first.point.x, second.point.y - first.point.y) :
      numberValue(second)?.value
    if (radius === undefined) throw errors.circleArguments()
    if (radius < 0) throw errors.circleRadius()
    return curveValue(circleWithRadius(first.point, finite(radius)))
  }
}

function focalConicFunction(name: 'Ellipse' | 'Hyperbola'): BuiltinFunction {
  return {
    arities: [3], argumentError: () => errors.focalConicArguments(name),
    evaluate(args) {
      const points = args.map(value => {
        if (value.kind !== 'point') throw errors.focalConicArguments(name)
        return value.point
      })
      const curve = focalConic(points[0], points[1], points[2], name === 'Hyperbola')
      if (!curve) throw errors.focalConicUndefined(name)
      return curveValue(curve)
    },
  }
}

function arcFunction(name: ArcKind): BuiltinFunction {
  return {
    arities: [3], argumentError: () => errors.arcArguments(name),
    evaluate(args) {
      const points = args.map(value => {
        if (value.kind !== 'point') throw errors.arcArguments(name)
        return value.point
      })
      const arc = arcThroughPoints(points[0], points[1], points[2], name)
      if (!arc) throw errors.arcPoints(name)
      return curveValue(arc)
    },
  }
}

function focusFunction(list: boolean): BuiltinFunction {
  const argumentError = list ? errors.focusListArguments : errors.focusArguments
  return {
    arities: list ? [1] : [1, 2], argumentError,
    evaluate([conic, rawIndex]) {
      if (conic.kind !== 'curve' || conic.equation.kind !== 'conic') throw argumentError()
      const index = rawIndex && (numberValue(rawIndex) ?? rawIndex)
      if (index !== undefined && (index.kind !== 'number' || !Number.isInteger(index.value))) throw argumentError()
      const items = conicFoci(conic).map(pointValue)
      if (list) return { kind: 'list', items }
      const offset = index === undefined ? 0 : index.value - 1
      if (offset < 0 || offset >= items.length) throw errors.listIndexBounds()
      return items[offset]
    },
  }
}

function arcMidpointFunction(kind: ArcKind): BuiltinFunction {
  const name = `${kind}Midpoint`
  return {
    arities: [1, 3], argumentError: () => errors.arcMidpointArguments(name),
    evaluate(args) {
      let value = args[0]
      if (args.length === 3) {
        const points = args.map(value => {
          if (value.kind !== 'point') throw errors.arcMidpointArguments(name)
          return value.point
        })
        const curve = arcThroughPoints(points[0], points[1], points[2], 'Arc')
        if (!curve) throw errors.arcPoints(name)
        value = curveValue(curve)
      }
      if (value.kind !== 'curve' || value.equation.kind !== 'conic' || !value.equation.arc) {
        throw errors.arcMidpointArguments(name)
      }
      return pointValue(arcMidpoint(value.equation.arc, kind))
    },
  }
}

function similitudeCenterFunction(name: 'Exsimilicenter' | 'Insimilicenter'): BuiltinFunction {
  return {
    arities: [2], argumentError: () => errors.similitudeCenterArguments(name),
    evaluate(args) {
      const circles = args.map(value => {
        const circle = value.kind === 'curve' ? circleFrame(value) : undefined
        if (!circle) throw errors.similitudeCenterArguments(name)
        return circle
      })
      const point = similitudeCenter(circles[0], circles[1], name === 'Insimilicenter')
      if (!point) throw errors.similitudeCenterUndefined(name)
      return pointValue(point)
    },
  }
}

export const conicFunctions: Record<string, BuiltinFunction> = {
  FocusList: focusFunction(true),
  Focus: focusFunction(false),
  Radius: {
    arities: [1], argumentError: errors.radiusArguments,
    evaluate([value]) {
      if (value.kind !== 'curve' || value.equation.kind !== 'conic') throw errors.radiusArguments()
      const radius = circleRadius(value)
      if (radius === undefined) throw errors.radiusUndefined()
      return { kind: 'number', value: radius }
    },
  },
  Circle: { arities: [2, 3], argumentError: errors.circleArguments, evaluate: evaluateCircle },
  Circumcircle: {
    arities: [3], argumentError: errors.circumcircleArguments,
    evaluate(args) {
      if (args.some(value => value.kind !== 'point')) throw errors.circumcircleArguments()
      return evaluateCircle(args)
    },
  },
  Arc: arcFunction('Arc'),
  ComplementArc: arcFunction('ComplementArc'),
  MinorArc: arcFunction('MinorArc'),
  MajorArc: arcFunction('MajorArc'),
  ArcMidpoint: arcMidpointFunction('Arc'),
  ComplementArcMidpoint: arcMidpointFunction('ComplementArc'),
  MinorArcMidpoint: arcMidpointFunction('MinorArc'),
  MajorArcMidpoint: arcMidpointFunction('MajorArc'),
  Ellipse: focalConicFunction('Ellipse'),
  Hyperbola: focalConicFunction('Hyperbola'),
  Parabola: {
    arities: [2], argumentError: errors.parabolaArguments,
    evaluate([focus, directrix]) {
      const line = lineCurve(directrix)
      if (focus.kind !== 'point' || !line) throw errors.parabolaArguments()
      const curve = focusDirectrixParabola(focus.point, line.equation)
      if (!curve) throw errors.parabolaUndefined()
      return curveValue(curve)
    },
  },
  Exsimilicenter: similitudeCenterFunction('Exsimilicenter'),
  Insimilicenter: similitudeCenterFunction('Insimilicenter'),
  RadicalAxis: {
    arities: [2], argumentError: errors.radicalAxisArguments,
    evaluate(args) {
      const [first, second] = radicalArguments(args, errors.radicalAxisArguments)
      const axis = radicalAxis(first, second)
      if (!axis) throw errors.radicalAxisUndefined()
      return curveValue(axis)
    },
  },
  RadicalCenter: {
    arities: [3], argumentError: errors.radicalCenterArguments,
    evaluate(args) {
      const [first, second, third] = radicalArguments(args, errors.radicalCenterArguments)
      const point = radicalCenter(first, second, third)
      if (!point) throw errors.radicalCenterUndefined()
      return pointValue(point)
    },
  },
  Incircle: {
    arities: [1, 3], argumentError: errors.incircleArguments,
    evaluate(args) {
      const vertices = triangleArguments(args, errors.incircleArguments)
      const center = triangleCenter(vertices, 1)
      if (!center) throw errors.incircleTriangle()
      const line = lineThroughPoints(vertices[0], vertices[1])!
      const foot = closestPoint({ kind: 'line', line }, center)
      if (!foot) throw errors.incircleTriangle()
      return evaluateCircle([{ kind: 'point', point: center }, { kind: 'point', point: foot }])
    },
  },
  Excircle: {
    arities: [2, 3], argumentError: () => errors.excenterArguments('Excircle'),
    evaluate(args) {
      const vertices = excenterArguments(args, 'Excircle')
      const center = excenter(vertices)
      if (!center) throw errors.excircleTriangle()
      const line = lineThroughPoints(vertices[1], vertices[2])!
      const foot = closestPoint({ kind: 'line', line }, center)
      if (!foot) throw errors.excircleTriangle()
      return evaluateCircle([{ kind: 'point', point: center }, { kind: 'point', point: foot }])
    },
  },
  Conic: {
    arities: [5], argumentError: errors.conicArguments,
    evaluate(args) {
      const points = args.map(value => {
        if (value.kind !== 'point') throw errors.conicArguments()
        return value.point
      })
      const conic = conicThroughPoints(points)
      if (!conic) throw errors.ambiguousConicPoints()
      return curveValue(conic)
    },
  },
}
