/*
 * Evaluates equation expressions as quadratic polynomial coefficients.
 * constant() constructs a constant polynomial; isConstant() checks for no x/y terms;
 * isStatic() detects expressions independent of program inputs; polynomial() reuses
 * cached static results/errors; evaluatePolynomial() evaluates individual AST nodes.
 * scale() multiplies coefficients; operate() applies supported polynomial operators;
 * multiply() expands products and rejects terms above degree two.
 */
import { errors } from '../errors'
import { arithmetic, finite, squareRoot } from './arithmetic'
import type { Expression } from './parser'

// Coefficient order: x², xy, y², x, y, constant.
export type Polynomial = [number, number, number, number, number, number]
const powers = [[2, 0], [1, 1], [0, 2], [1, 0], [0, 1], [0, 0]]
const constant = (value: number): Polynomial => [0, 0, 0, 0, 0, finite(value)]
const isConstant = (p: Polynomial) => p.slice(0, 5).every(value => value === 0)

// Access expressions resolve to numeric constants in the program environment.
export type ResolveCoordinate = (expression: Extract<Expression, { kind: 'member' | 'index' | 'binary' }>) => number

const staticPolynomials = new WeakMap<Expression, Polynomial | Error>()
const dynamicExpressions = new WeakSet<Expression>()

function isStatic(expression: Expression): boolean {
  switch (expression.kind) {
    case 'number': return true
    case 'variable': return ['x', 'y', 'xy'].includes(expression.name)
    case 'unary': return isStatic(expression.operand)
    case 'binary': return isStatic(expression.left) && isStatic(expression.right)
    case 'call': return expression.arguments.every(isStatic)
    default: return false
  }
}

export function polynomial(expression: Expression, lookup: (name: string) => number, resolveCoordinate?: ResolveCoordinate): Polynomial {
  const cached = staticPolynomials.get(expression)
  if (cached instanceof Error) throw cached
  if (cached) return cached
  if (dynamicExpressions.has(expression)) return evaluatePolynomial(expression, lookup, resolveCoordinate)
  if (!isStatic(expression)) {
    dynamicExpressions.add(expression)
    return evaluatePolynomial(expression, lookup, resolveCoordinate)
  }
  try {
    const result = evaluatePolynomial(expression, lookup, resolveCoordinate)
    staticPolynomials.set(expression, result)
    return result
  } catch (error) {
    if (error instanceof Error) staticPolynomials.set(expression, error)
    throw error
  }
}

function usesCoordinates(expression: Expression): boolean {
  switch (expression.kind) {
    case 'variable': return ['x', 'y', 'xy'].includes(expression.name)
    case 'unary': return usesCoordinates(expression.operand)
    case 'binary': return usesCoordinates(expression.left) || usesCoordinates(expression.right)
    case 'call': return expression.arguments.some(usesCoordinates)
    case 'list': return expression.items.some(usesCoordinates)
    case 'point': return usesCoordinates(expression.x) || usesCoordinates(expression.y)
    default: return false // Member/index access already uses the program environment.
  }
}

function evaluatePolynomial(expression: Expression, lookup: (name: string) => number, resolveCoordinate?: ResolveCoordinate): Polynomial {
  switch (expression.kind) {
    case 'number': return constant(expression.value)
    case 'variable':
      if (expression.name === 'x') return [0, 0, 0, 1, 0, 0]
      if (expression.name === 'y') return [0, 0, 0, 0, 1, 0]
      if (expression.name === 'xy') return [0, 1, 0, 0, 0, 0]
      return constant(lookup(expression.name))
    case 'member':
    case 'index':
      if (!resolveCoordinate) throw errors.coordinateEnvironmentRequired()
      return constant(resolveCoordinate(expression))
    case 'unary': {
      if (expression.operator === '!') throw errors.graphArithmeticRequired()
      const operand = polynomial(expression.operand, lookup, resolveCoordinate)
      return expression.operator === '-' ? scale(operand, -1) : operand
    }
    case 'binary': {
      try {
        return operate(expression.operator,
          polynomial(expression.left, lookup, resolveCoordinate), polynomial(expression.right, lookup, resolveCoordinate))
      } catch (error) {
        if (resolveCoordinate && expression.implicit && !usesCoordinates(expression)) {
          return constant(resolveCoordinate(expression))
        }
        throw error
      }
    }
    case 'call': {
      if (expression.name === 'abs') {
        if (expression.arguments.length !== 1) throw errors.conditionArguments('abs', 'one numeric argument')
        const argument = polynomial(expression.arguments[0], lookup, resolveCoordinate)
        if (!isConstant(argument)) throw errors.graphArithmeticRequired()
        return constant(Math.abs(argument[5]))
      }
      if (expression.name !== 'sqrt') throw errors.unknownNumericFunction(expression.name)
      if (expression.arguments.length !== 1) throw errors.squareRootArguments()
      const argument = polynomial(expression.arguments[0], lookup, resolveCoordinate)
      if (!isConstant(argument)) throw errors.coordinateSquareRoot()
      return constant(squareRoot(argument[5]))
    }
    default: throw errors.graphArithmeticRequired()
  }
}

function scale(p: Polynomial, value: number): Polynomial {
  return p.map(coefficient => finite(coefficient * value)) as Polynomial
}

function operate(operator: string, left: Polynomial, right: Polynomial): Polynomial {
  if (isConstant(left) && isConstant(right)) return constant(arithmetic(operator, left[5], right[5]))
  switch (operator) {
    case '+': return left.map((value, i) => finite(value + right[i])) as Polynomial
    case '-': return left.map((value, i) => finite(value - right[i])) as Polynomial
    case '*': return multiply(left, right)
    case '/':
      if (!isConstant(right)) throw errors.coordinateDivisor()
      return left.map(value => arithmetic('/', value, right[5])) as Polynomial
    case '^':
      if (!isConstant(right) || !Number.isInteger(right[5]) || right[5] < 0 || right[5] > 2) {
        throw errors.coordinatePower()
      }
      if (right[5] === 0) return constant(1)
      return right[5] === 1 ? left : multiply(left, left)
    default: throw errors.unknownOperator(operator)
  }
}

function multiply(left: Polynomial, right: Polynomial): Polynomial {
  const result = constant(0)
  left.forEach((a, i) => right.forEach((b, j) => {
    if (a === 0 || b === 0) return
    const x = powers[i][0] + powers[j][0]
    const y = powers[i][1] + powers[j][1]
    if (x + y > 2) throw errors.graphDegree()
    const index = powers.findIndex(([px, py]) => px === x && py === y)
    result[index] = finite(result[index] + finite(a * b))
  }))
  return result
}
