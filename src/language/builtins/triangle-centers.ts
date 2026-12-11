/* Validates triangle-center and triangle-radius overloads. */
import { errors } from '../../errors'
import { brocardPoint, excenter, fermatPoint, supportedTriangleCenters, triangleCenter } from '../../geometry/triangle-centers'
import { triangleRadius } from '../../geometry/triangle-radii'
import type { Triangle } from '../../geometry/types'
import type { BuiltinFunction } from '../builtins'
import type { Value } from '../types'
import { numberValue } from '../values'
import { requireRealDomain } from '../projective-builtins'
import { complexNumber, isComplexDomain } from '../projective-values'
import { c } from '../../geometry/complex'

export function triangleArguments(args: readonly Value[], argumentError: () => Error): Triangle {
  if (args.length === 1) {
    const value = args[0]
    const points = value.kind === 'polygon' ? value.region.points : value.kind === 'region' ? value.points : undefined
    if (points?.length === 3) return [points[0], points[1], points[2]]
  }
  const [a, b, c] = args
  if (args.length !== 3 || a.kind !== 'point' || b.kind !== 'point' || c.kind !== 'point') throw argumentError()
  return [a.point, b.point, c.point]
}

export function excenterArguments(args: readonly Value[], name: 'Excenter' | 'Excircle'): Triangle {
  const argumentError = () => errors.excenterArguments(name)
  if (args.length !== 2) return triangleArguments(args, argumentError)
  const vertices = triangleArguments([args[0]], argumentError), point = args[1]
  if (point.kind !== 'point') throw argumentError()
  const index = vertices.findIndex(vertex => vertex.x === point.point.x && vertex.y === point.point.y)
  if (index < 0) throw errors.excenterVertex(name)
  return [vertices[index], vertices[(index + 1) % 3], vertices[(index + 2) % 3]]
}

function centerFunction(name: string, index?: number): BuiltinFunction {
  const numbered = name === 'TriangleCenter'
  const argumentError = () => errors.triangleCenterArguments(name, numbered)
  return {
    arities: numbered ? [2, 4] : [1, 3], argumentError, ...(index === undefined ? {} : { centerIndex:index }),
    evaluate(args) {
      let selected = index
      if (numbered) {
        const rawValue = args[args.length - 1]
        const value = numberValue(rawValue) ?? rawValue
        if (value.kind !== 'number' || !Number.isSafeInteger(value.value) || value.value < 1) throw argumentError()
        selected = value.value
        if (!supportedTriangleCenters.some(center => center === selected)) throw errors.unsupportedTriangleCenter(selected)
      }
      const vertices = triangleArguments(numbered ? args.slice(0, -1) : args, argumentError)
      const point = selected === undefined ? fermatPoint(vertices) : triangleCenter(vertices, selected)
      if (!point) throw errors.triangleCenterUndefined(name)
      return { kind: 'point', point }
    },
  }
}

function radiusFunction(name: 'Inradius' | 'Circumradius'): BuiltinFunction {
  const argumentError = () => errors.triangleRadiusArguments(name)
  return {
    arities: [1, 3], argumentError,
    evaluate(args) {
      const radius = triangleRadius(triangleArguments(args, argumentError), name === 'Inradius' ? 'inradius' : 'circumradius')
      if (radius === undefined) throw errors.triangleRadiusUndefined(name)
      return { kind: 'number', value: radius }
    },
  }
}

export const triangleCenterFunctions: Record<string, BuiltinFunction> = {
  BrocardPoint: {
    arities: [1, 2, 3, 4],
    argumentError: errors.brocardPointArguments,
    evaluate(args) {
      const argumentError = errors.brocardPointArguments
      const indexed = args.length === 2 || args.length === 4
      const index = indexed ? numberValue(args[args.length - 1])?.value : 1
      if (index !== 1 && index !== 2) throw argumentError()
      const point = brocardPoint(triangleArguments(indexed ? args.slice(0, -1) : args, argumentError), index)
      if (!point) throw errors.geometryUndefined('BrocardPoint')
      return { kind: 'point', point }
    },
  },
  IdentifyCenter: {
    arities: [2, 4], argumentError: errors.identifyCenterArguments,
    evaluateCall(call, context) {
      const [point, ...args] = call.arguments.map(argument => context.evaluate(argument))
      requireRealDomain('IdentifyCenter',[point,...args])
      if (point.kind !== 'point') throw errors.identifyCenterArguments()
      triangleArguments(args, errors.identifyCenterArguments)
      if (!context.identifyCenter) throw errors.identifyCenterContext()
      const value=context.identifyCenter(call)
      return [point,...args].some(isComplexDomain)?complexNumber(c(value)):{ kind: 'number', value }
    },
  },
  Inradius: radiusFunction('Inradius'),
  Circumradius: radiusFunction('Circumradius'),
  TriangleCenter: centerFunction('TriangleCenter'),
  Incenter: centerFunction('Incenter', 1),
  Excenter: {
    arities: [2, 3], argumentError: () => errors.excenterArguments('Excenter'),
    evaluate(args) {
      const point = excenter(excenterArguments(args, 'Excenter'))
      if (!point) throw errors.triangleCenterUndefined('Excenter')
      return { kind: 'point', point }
    },
  },
  Centroid: centerFunction('Centroid', 2),
  Circumcenter: centerFunction('Circumcenter', 3),
  Orthocenter: centerFunction('Orthocenter', 4),
  NinePointCenter: centerFunction('NinePointCenter', 5),
  SymmedianPoint: centerFunction('SymmedianPoint', 6),
  GergonnePoint: centerFunction('GergonnePoint', 7),
  NagelPoint: centerFunction('NagelPoint', 8),
  Mittenpunkt: centerFunction('Mittenpunkt', 9),
  SpiekerCenter: centerFunction('SpiekerCenter', 10),
  FeuerbachPoint: centerFunction('FeuerbachPoint', 11),
  FirstIsogonicCenter: centerFunction('FirstIsogonicCenter', 13),
  SecondIsogonicCenter: centerFunction('SecondIsogonicCenter', 14),
  FirstIsodynamicPoint: centerFunction('FirstIsodynamicPoint', 15),
  SecondIsodynamicPoint: centerFunction('SecondIsodynamicPoint', 16),
  FirstNapoleonPoint: centerFunction('FirstNapoleonPoint', 17),
  SecondNapoleonPoint: centerFunction('SecondNapoleonPoint', 18),
  ClawsonPoint: centerFunction('ClawsonPoint', 19),
  DeLongchampsPoint: centerFunction('DeLongchampsPoint', 20),
  SchifflerPoint: centerFunction('SchifflerPoint', 21),
  ExeterPoint: centerFunction('ExeterPoint', 22),
  BrocardMidpoint: centerFunction('BrocardMidpoint', 39),
  BevanPoint: centerFunction('BevanPoint', 40),
  KosnitaPoint: centerFunction('KosnitaPoint', 54),
  PrasolovPoint: centerFunction('PrasolovPoint', 68),
  ThirdBrocardPoint: centerFunction('ThirdBrocardPoint', 76),
  TarryPoint: centerFunction('TarryPoint', 98),
  SteinerPoint: centerFunction('SteinerPoint', 99),
  ParryPoint: centerFunction('ParryPoint', 111),
  KiepertHyperbolaCenter: centerFunction('KiepertHyperbolaCenter', 115),
  JerabekHyperbolaCenter: centerFunction('JerabekHyperbolaCenter', 125),
  IsoperimetricPoint: centerFunction('IsoperimetricPoint', 175),
  EqualDetourPoint: centerFunction('EqualDetourPoint', 176),
  ApolloniusPoint: centerFunction('ApolloniusPoint', 181),
  BrocardCircleCenter: centerFunction('BrocardCircleCenter', 182),
  SchouteCenter: centerFunction('SchouteCenter', 187),
  FermatPoint: centerFunction('FermatPoint'),
}
