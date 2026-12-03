/*
 * Converts equation text or a prepared expression into line or conic geometry.
 * graphEquation() evaluates and normalizes polynomial coefficients; parseEquation()
 * returns geometry or null for invalid input; unknownVariable() rejects unresolved
 * names when no lookup is supplied.
 */
import { errors } from '../errors'
import type { Equation } from '../geometry/types'
import { parseGraphExpression, type Expression } from './parser'
import { polynomial, type ResolveCoordinate } from './polynomial'

export function graphEquation(source: string | Expression, lookup: (name: string) => number = unknownVariable, resolveCoordinate?: ResolveCoordinate): Equation {
  const coefficients = polynomial(typeof source === 'string' ? parseGraphExpression(source) : source, lookup, resolveCoordinate)
  const magnitude = Math.max(...coefficients.map(Math.abs))
  if (!magnitude) throw errors.invalidGraphEquation()
  const [a, b, c, d, e, f] = coefficients.map(value => value / magnitude)
  if (a === 0 && b === 0 && c === 0) {
    if (!d && !e) throw errors.invalidGraphEquation()
    return { kind: 'line', line: { a: d, b: e, c: -f } }
  }
  return { kind: 'conic', conic: { a, b, c, d, e, f } }
}

// Convenience for callers that only need to know whether a graph equation is valid.
export function parseEquation(source: string): Equation | null {
  try { return graphEquation(source) }
  catch { return null }
}

function unknownVariable(name: string): never {
  throw errors.undefinedVariable(name)
}
