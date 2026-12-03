/* Evaluates degree-based trigonometry and unitless hyperbolic functions. */
import { errors } from '../../errors'
import type { BuiltinFunction } from '../builtins'
import { numberValue } from '../values'

const radians = Math.PI / 180
const degrees = (angle: number) => angle * 180 / Math.PI

function sin(value: number): number {
  const angle = value % 360
  // Exact quadrantal values keep poles undefined despite floating-point pi.
  if (angle % 180 === 0) return 0
  if (angle === 90 || angle === -270) return 1
  if (angle === -90 || angle === 270) return -1
  return Math.sin(angle * radians)
}

function cos(value: number): number {
  const angle = value % 360
  if (angle === 90 || angle === -90 || angle === 270 || angle === -270) return 0
  if (angle === 0) return 1
  if (Math.abs(angle) === 180) return -1
  return Math.cos(angle * radians)
}

const quotient = (a: number, b: number) => b === 0 ? NaN : a / b

const functions: Record<string, (value: number) => number> = {
  Sin: sin,
  Cos: cos,
  Tan: value => quotient(sin(value), cos(value)),
  Sec: value => quotient(1, cos(value)),
  Csc: value => quotient(1, sin(value)),
  Cot: value => quotient(cos(value), sin(value)),
  Arcsin: value => degrees(Math.asin(value)),
  Arccos: value => degrees(Math.acos(value)),
  Arctan: value => degrees(Math.atan(value)),
  Arcsec: value => degrees(Math.acos(1 / value)),
  Arccsc: value => degrees(Math.asin(1 / value)),
  Arccot: value => degrees(Math.atan2(1, value)),
  Sinh: Math.sinh,
  Cosh: Math.cosh,
  Tanh: Math.tanh,
  Sech: value => 1 / Math.cosh(value),
  Csch: value => 1 / Math.sinh(value),
  Coth: value => 1 / Math.tanh(value),
  Arcsinh: Math.asinh,
  Arccosh: Math.acosh,
  Arctanh: Math.atanh,
  Arcsech: value => value > 0 && value <= 1 ? Math.acosh(1 / value) : NaN,
  Arccsch: value => Math.asinh(1 / value),
  Arccoth: value => Math.atanh(1 / value),
}

export const trigonometryFunctions: Record<string, BuiltinFunction> = Object.fromEntries(
  Object.entries(functions).map(([name, evaluate]) => {
    const argumentError = () => errors.numericFunctionArguments(name)
    const builtin: BuiltinFunction = {
      arities: [1], argumentError,
      evaluate([value]) {
        const number = numberValue(value)
        if (!number) throw argumentError()
        const result = evaluate(number.value)
        if (!Number.isFinite(result)) throw errors.numericFunctionUndefined(name)
        return { kind: 'number', value: result || 0 }
      },
    }
    return [name, builtin]
  }),
)
