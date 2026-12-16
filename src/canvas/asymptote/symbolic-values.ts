/* Typed Asymptote expressions paired with the document's evaluated values. */
import type { Point } from '../../geometry/types'
import { realAffinePoint } from '../../geometry/projective'
import type { Value } from '../../language/types'
import { segmentLength } from '../../language/values'
import { formatNumber } from '../../utils/format-number'

export interface SymbolicValue {
  value: Value
  expression: string
  items?: readonly SymbolicValue[]
  lineFallback?: () => string
  circle?: true
}

export const scalar = (n: number) => formatNumber(n, 16)
export const real = (n: number) => {
  const value = scalar(n)
  return /[.e]/.test(value) ? value : `${value}.0`
}
export const coordinate = ({ x, y }: Point) => `(${scalar(x)}, ${scalar(y)})`
export const call = (name: string, ...args: string[]) => `${name}(${args.join(', ')})`
export const array = (type: string, items: readonly string[]) => `new ${type}[] {${items.join(', ')}}`

export function asyType(value: Value, require: (name: string) => string): string | undefined {
  switch (value.kind) {
    case 'number': return value.complex?.im ? 'pair' : 'real'
    case 'point': return !value.point.cp || realAffinePoint(value.point.cp) ? 'pair' : undefined
    case 'curve': return require('GeoCurve')
    case 'angle': return require('GeoAngle')
    case 'region':
    case 'polygon': return 'pair[]'
    case 'condition': return 'bool'
    case 'trace': return asyType(value.object, require)
    case 'list': {
      const type = value.items[0] && asyType(value.items[0], require)
      return type && value.items.every(item => asyType(item, require) === type) ? `${type}[]` : undefined
    }
  }
}

export function numeric({ value, expression }: SymbolicValue, require: (name: string) => string): string {
  if (value.kind === 'angle') {
    const sweep = `(${expression}).sweep`
    return `(${value.directed ? sweep : call('abs', sweep)} * 180/pi)`
  }
  if (value.kind === 'curve' && segmentLength(value) !== undefined) return `length((${expression}).direction)`
  if (value.kind === 'curve' && value.equation.kind === 'conic' && value.equation.arc) return call(require('geoArcLength'), expression)
  return expression
}
