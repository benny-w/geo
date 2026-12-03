/* Resolves otherwise unknown names as an unambiguous pair of point names. */
import { UndefinedVariableError, createError } from '../errors'
import { namePattern } from './names'
import type { Value } from './types'
import type { Constructions } from './constructions'
import { evaluateLine } from './builtins/lines'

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

export function pointDistance(left: Extract<Value, { kind: 'point' }>, right: Extract<Value, { kind: 'point' }>): Extract<Value, { kind: 'number' }> {
  const value = Math.hypot(left.point.x - right.point.x, left.point.y - right.point.y)
  if (!Number.isFinite(value)) throw createError('Undefined.')
  return { kind: 'number', value }
}

export function pointPairValue(left: Extract<Value, { kind: 'point' }>, right: Extract<Value, { kind: 'point' }>,
  constructions?: Constructions, key = 'expression'): Value {
  const distance = pointDistance(left, right)
  // A pair can have a finite length even when it cannot define a finite line.
  let line: Extract<Value, { kind: 'curve' }>
  try { line = evaluateLine([left, right], 'line') } catch { return distance }
  const value = { ...line, distanceFallback: distance.value }
  return constructions?.call('Line', [left, right], value, key) ?? value
}

export function resolveVariable(name: string, lookup: (name: string) => Value,
  resolvePair = pointPairValue): Value {
  try { return lookup(name) } catch (error) {
    // A failed definition is still a definition, and must keep its original error.
    if (!(error instanceof UndefinedVariableError) || error.variable !== name) throw error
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
