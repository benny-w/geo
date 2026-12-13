/* Expand graph equations into symbolic coefficients, preserving point and slider references. */
import type { Expression } from '../../language/parser'
import { array } from './symbolic-values'

type Polynomial = ReadonlyMap<number, string>
// A power is encoded as xExponent * 3 + yExponent. The supported degree is two.
const powers = [6, 4, 2, 3, 1, 0]
const constant = (source: string): Polynomial => new Map([[0, source]])
const product = (a: string, b: string) => a === '1' ? b : b === '1' ? a : `(${a} * ${b})`

function multiply(a: Polynomial, b: Polynomial): Polynomial {
  const result = new Map<number, string>()
  for (const [first, left] of a) for (const [second, right] of b) {
    const power = first + second
    if (!powers.includes(power) || first % 3 + second % 3 >= 3) throw new Error('Expected a quadratic equation.')
    const term = product(left, right), previous = result.get(power)
    result.set(power, previous ? `(${previous} + ${term})` : term)
  }
  return result
}

export function graphCoefficients(expression: Expression, number: (expression: Expression) => string,
  value: (expression: Expression) => number | undefined): string {
  function visit(node: Expression): Polynomial {
    if (node.kind === 'variable') {
      const power = node.name === 'x' ? 3 : node.name === 'y' ? 1 : node.name === 'xy' ? 4 : 0
      if (power) return new Map([[power, '1']])
    }
    if (node.kind === 'unary') {
      const operand = visit(node.operand)
      return node.operator === '-' ? new Map([...operand].map(([power, n]) => [power, `(-${n})`])) : operand
    }
    if (node.kind !== 'binary') return constant(number(node))
    const left = visit(node.left), right = visit(node.right)
    if (left.size === 1 && left.has(0) && right.size === 1 && right.has(0)) {
      const a = left.get(0)!, b = right.get(0)!
      return constant(node.operator === '^' ? `pow(${a}, ${b})` : `(${a} ${node.operator} ${b})`)
    }
    if (node.operator === '+' || node.operator === '-' || node.operator === '=') {
      const subtract = node.operator !== '+'
      const sum = new Map(left)
      for (const [power, term] of right) {
        const previous = sum.get(power)
        sum.set(power, previous ? `(${previous} ${subtract ? '-' : '+'} ${term})` : subtract ? `(-${term})` : term)
      }
      return sum
    }
    if (node.operator === '*') return multiply(left, right)
    if (node.operator === '/' && right.has(0) && right.size === 1) {
      return new Map([...left].map(([power, term]) => [power, `(${term} / ${right.get(0)})`]))
    }
    if (node.operator === '^') {
      const exponent = value(node.right)
      if (exponent === 0) return constant('1')
      if (exponent === 1) return left
      if (exponent === 2) return multiply(left, left)
    }
    throw new Error('Expected a quadratic equation.')
  }
  const terms = visit(expression)
  return array('real', powers.map(power => terms.get(power) ?? '0'))
}
