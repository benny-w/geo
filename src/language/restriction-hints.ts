/* Invariant regions, anchors, and scales for restriction projection. */
import type { Point, Region } from '../geometry/types'
import type { LocusHints } from '../geometry/locus-projection'
import type { RestrictionSeeds } from '../geometry/restriction-search'
import { evaluateExpression } from './evaluator'
import { canonicalBuiltinFunction } from './function-aliases'
import type { Expression } from './parser'
import type { RestrictionGroup } from './restriction-plan'
import type { ProgramResult, Value } from './types'

export function restrictionHints(expressions: readonly Expression[], dynamic: ReadonlySet<Expression>, lookup: (name: string) => Value,
  moving?: { value?: Value; definition(name: string): Expression | undefined; independent?: ReadonlySet<string> }): LocusHints {
  const anchors: Point[] = []
  const regions: Region[] = []
  const visited = new Set<Expression>()
  let smallest = Infinity, largest = 0
  const size = (value: number) => {
    value = Math.abs(value)
    if (value > 0 && Number.isFinite(value)) { smallest = Math.min(smallest, value); largest = Math.max(largest, value) }
  }
  const anchor = (point: Point) => {
    if (anchors.length < (moving?.independent ? 8 : 4) && Number.isFinite(point.x) && Number.isFinite(point.y) &&
      !anchors.some(other => other.x === point.x && other.y === point.y)) anchors.push(point)
  }
  const collect = (value: Value, scalar: boolean, depth = 0) => {
    if (depth > 3) return
    if (value.kind === 'number' && scalar) size(value.value)
    if (value.kind === 'point') anchor(value.point)
    if (value.kind === 'curve') {
      const frame = value.parameterization
      if (frame.kind === 'line') {
        anchor(frame.origin); size(Math.hypot(frame.direction.x, frame.direction.y))
        if (moving?.independent) anchor({ x: frame.origin.x + frame.direction.x, y: frame.origin.y + frame.direction.y })
      }
      if (frame.kind === 'conic') { anchor(frame.focus); size(frame.l) }
      if (moving?.independent && (frame.kind === 'parallel' || frame.kind === 'crossing')) anchor(frame.center)
    }
    if (value.kind === 'region' || value.kind === 'polygon') {
      const region = value.kind === 'polygon' ? value.region : value
      for (const point of region.points.slice(0, 4)) anchor(point)
    }
    if (value.kind === 'list') for (const item of value.items.slice(0, 4)) collect(item, scalar, depth + 1)
  }
  const visit = (expression: Expression) => {
    if (visited.has(expression)) return
    visited.add(expression)
    if (!dynamic.has(expression)) {
      try {
        const value = evaluateExpression(expression, lookup)
        collect(value, expression.kind !== 'member')
        // A static scalar may refer to a point through a coordinate or a named calculation.
        if (!moving?.independent || value.kind !== 'number') return
      }
      catch { /* Constraint evaluation owns errors; hints are optional. */ }
    }
    switch (expression.kind) {
      case 'variable': {
        const definition = moving?.definition(expression.name)
        if (definition) visit(definition)
        break
      }
      case 'binary': visit(expression.left); visit(expression.right); break
      case 'unary': visit(expression.operand); break
      case 'call': {
        const name = canonicalBuiltinFunction(expression.name)
        if ((name === 'IsContained' || name === 'IsOn') && expression.arguments.length === 2 &&
          !dynamic.has(expression.arguments[1]) && moving?.value) {
          try {
            const point = evaluateExpression(expression.arguments[0], lookup)
            const region = evaluateExpression(expression.arguments[1], lookup)
            if (point === moving.value && (region.kind === 'region' || region.kind === 'polygon')) {
              regions.push(region.kind === 'polygon' ? region.region : region)
            }
          } catch { /* Optional projection hints never own validation. */ }
        }
        for (const argument of expression.arguments) visit(argument)
        break
      }
      case 'list': for (const item of expression.items.slice(0, 4)) visit(item); break
      case 'index': visit(expression.object); break
      case 'member': visit(expression.object); break
      // Coordinates are positions, not characteristic lengths.
      case 'point': break
    }
  }
  for (const expression of expressions) visit(expression)
  for (const name of moving?.independent ?? []) {
    try { collect(lookup(name), false) }
    catch { /* A missing definition is diagnosed by the restriction evaluator. */ }
  }
  for (let i = 1; i < anchors.length; i++) size(Math.hypot(anchors[i].x - anchors[0].x, anchors[i].y - anchors[0].y))
  const scale = Number.isFinite(smallest) ? smallest : 1
  return { anchors, regions, scale, wideScale: Math.max(scale, Math.sqrt(largest)) }
}

export function restrictionSeeds(group: RestrictionGroup, result: ProgramResult, previous?: ReadonlyMap<string, Point>): RestrictionSeeds {
  const hints = restrictionHints(group.restrictions.map(item => item.condition), group.dynamic, name => {
    const value = result.variables.get(name)
    if (!value) throw new Error('Missing restriction seed value')
    return value
  }, { definition: name => group.definitions.get(name)?.statement?.expression, independent: group.independent })
  const shifts: Point[] = []
  if (previous) for (const name of group.independent) {
    const before = previous.get(name), after = result.variables.get(name)
    if (!before || after?.kind !== 'point') continue
    const x = after.point.x - before.x, y = after.point.y - before.y
    if ((x || y) && Number.isFinite(x) && Number.isFinite(y) && !shifts.some(shift => shift.x === x && shift.y === y)) {
      shifts.push({ x, y })
      if (shifts.length === 4) break
    }
  }
  return { anchors: hints.anchors ?? [], shifts, scale: hints.scale ?? 1 }
}
