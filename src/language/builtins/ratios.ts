/* Collinear ratios and fixed point constructions. */
import { errors } from '../../errors'
import { affineRatio, crossRatio, harmonicConjugate, ratioPoint } from '../../geometry/ratios'
import type { Point } from '../../geometry/types'
import type { BuiltinFunction } from '../builtins'
import { finite } from '../arithmetic'
import type { Value } from '../types'
import { numberValue, pointValue } from '../values'

function pointArguments(args: readonly Value[], name: string): Point[] {
  return args.map(value => {
    if (value.kind !== 'point') throw errors.geometryArguments(name, 'collinear points')
    return value.point
  })
}

function ratioFunction(name: string, count: number, calculate: (points: Point[]) => number | undefined): BuiltinFunction {
  return { arities: [count], argumentError: () => errors.geometryArguments(name, `${count} collinear points`),
    evaluate(args) {
      const ratio = calculate(pointArguments(args, name))
      if (ratio === undefined) throw errors.geometryUndefined(name)
      return { kind: 'number', value: finite(ratio) }
    },
  }
}

export const ratioFunctions: Record<string, BuiltinFunction> = {
  AffineRatio: ratioFunction('AffineRatio', 3, ([a, b, c]) => affineRatio(a, b, c)),
  CrossRatio: ratioFunction('CrossRatio', 4, ([a, b, c, d]) => crossRatio(a, b, c, d)),
  HarmonicConjugate: {
    arities: [3], argumentError: () => errors.geometryArguments('HarmonicConjugate', 'three collinear points'),
    evaluate(args) {
      const [a, b, c] = pointArguments(args, 'HarmonicConjugate'), point = harmonicConjugate(a, b, c)
      if (!point) throw errors.geometryUndefined('HarmonicConjugate')
      return pointValue(point)
    },
  },
  RatioPoint: {
    arities: [3], argumentError: () => errors.geometryArguments('RatioPoint', 'two points and an affine ratio'),
    evaluate([a, b, ratio]) {
      const t = numberValue(ratio)
      if (a.kind !== 'point' || b.kind !== 'point' || !t) throw errors.geometryArguments('RatioPoint', 'two points and an affine ratio')
      return pointValue(ratioPoint(a.point, b.point, t.value))
    },
  },
}
