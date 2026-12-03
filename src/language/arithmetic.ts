/*
 * Implements finite real arithmetic shared by expression and equation evaluation.
 * finite() rejects nonfinite results; squareRoot() validates and computes a real
 * square root; arithmetic() applies a supported binary operator with validation.
 */
import { errors } from '../errors'
export function finite(value: number): number {
  if (!Number.isFinite(value)) throw errors.finiteNumber()
  return value
}

export function squareRoot(value: number): number {
  finite(value)
  if (value < 0) throw errors.nonnegativeSquareRoot()
  return Math.sqrt(value)
}

export function arithmetic(operator: string, left: number, right: number): number {
  switch (operator) {
    case '+': return finite(left + right)
    case '-': return finite(left - right)
    case '*': return finite(left * right)
    case '/':
      if (right === 0) throw errors.divisionByZero()
      return finite(left / right)
    case '^': return finite(left ** right)
    default: throw errors.unknownOperator(operator)
  }
}
