/* Resolves otherwise unknown names as an unambiguous pair of point names. */
import { UndefinedVariableError, createError } from '../errors'
import { namePattern } from './names'
import type { Value } from './types'
import type { Constructions } from './constructions'
import { evaluateLine } from './builtins/lines'
import { c, sqrt } from '../geometry/complex'
import { complexNumber, cpCurveValue } from './projective-values'
import { distanceSquared, lift, lineThrough } from '../geometry/projective'
import { functionCatalog } from './function-catalog'
import { canonicalBuiltinFunction } from './function-aliases'

const identifier = new RegExp(`^${namePattern}$`)
const pairs = new Map<string, readonly (readonly [string, string])[]>()

export function distanceNamePairs(name: string): readonly (readonly [string, string])[] {
  const cached = pairs.get(name)
  if (cached) return cached
  const result: [string, string][] = []
  for (let i = 1; i < name.length; i++) {
    const left = name.slice(0, i), right = name.slice(i)
    if (identifier.test(left) && identifier.test(right)) result.push([left, right])
  }
  // Bound the shared cache for long editing sessions.
  if (pairs.size >= 512) pairs.clear()
  pairs.set(name, result)
  return result
}

// A number wins in slots that admit either interpretation. Built-ins still
// validate the full arguments and handle geometric degeneracies.
export function pointPairArgument(value: Value, name: string, index: number, arity: number): Value {
  if (value.kind !== 'number' || !value.lineFallback) return value
  const overloads = functionCatalog[canonicalBuiltinFunction(name)] ?? []
  const types = overloads.filter(types => types.length === arity)
    .flatMap(types => types[index].split(' | '))
  if (types.some(type => type === 'Number' || type === 'Integer' || type === 'Object')) return value
  return types.some(type => type === 'Line' || type === 'Curve') ? value.lineFallback : value
}

export function pointPairValue(left: Extract<Value, { kind: 'point' }>, right: Extract<Value, { kind: 'point' }>,
  constructions?: Constructions, key = 'expression'): Value {
  const projective = left.point.cp || right.point.cp
  const distance = (): Extract<Value, { kind: 'number' }> => {
    if (projective) {
      const squared = distanceSquared(lift(left.point), lift(right.point))
      return complexNumber(constructions?.squareRoot(squared, `${key}/length`) ?? sqrt(squared))
    }
    const value = Math.hypot(left.point.x - right.point.x, left.point.y - right.point.y)
    if (!Number.isFinite(value)) throw createError('Undefined.')
    return { kind: 'number', value }
  }
  const line = () => {
    const value = projective ? cpCurveValue(lineThrough(lift(left.point), lift(right.point))) : evaluateLine([left, right], 'line')
    constructions?.call('Line', [left, right], value, key)
    return value
  }
  let length: ReturnType<typeof distance>
  try { length = distance() } catch (error) {
    try { return line() } catch { throw error }
  }
  try { return { ...length, lineFallback: line() } } catch { return length }
}

export function resolveVariable(name: string, lookup: (name: string) => Value,
  resolvePair = pointPairValue): Value {
  try { return lookup(name) } catch (error) {
    // A failed definition is still a definition, and must keep its original error.
    if (!(error instanceof UndefinedVariableError) || error.variable !== name) throw error
    if (name === 'i') return complexNumber(c(0,1))
    let pair: [Extract<Value, { kind: 'point' }>, Extract<Value, { kind: 'point' }>] | undefined
    for (const [first, second] of distanceNamePairs(name)) {
      let left: Value, right: Value
      try { left = lookup(first); right = lookup(second) } catch { continue }
      if (left.kind !== 'point' || right.kind !== 'point') continue
      if (pair) throw createError(`Ambiguous point pair '${name}'; use Line(point, point) or Distance(point, point).`)
      pair = [left, right]
    }
    if (pair) return resolvePair(...pair)
    throw error
  }
}
