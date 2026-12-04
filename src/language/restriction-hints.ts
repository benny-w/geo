/* Invariant regions, anchors, and scales for plane projection; never scan the plane. */
import type { Point, Region } from '../geometry/types'
import type { LocusHints } from '../geometry/locus-projection'
import { evaluateExpression } from './evaluator'
import { canonicalBuiltinFunction } from './function-aliases'
import type { Expression } from './parser'
import type { Value } from './types'

export function restrictionHints(expressions: readonly Expression[], dynamic: ReadonlySet<Expression>, lookup: (name: string) => Value,
  moving?: { value?: Value; definition(name: string): Expression | undefined }): LocusHints {
  const anchors: Point[] = []
  const regions: Region[] = []
  const visited = new Set<Expression>()
  let smallest = Infinity, largest = 0
  const size = (value: number) => {
    value = Math.abs(value)
    if (value > 0 && Number.isFinite(value)) { smallest = Math.min(smallest, value); largest = Math.max(largest, value) }
  }
  const anchor = (point: Point) => { if (anchors.length < 4 && Number.isFinite(point.x) && Number.isFinite(point.y)) anchors.push(point) }
  const collect = (value: Value, scalar: boolean, depth = 0) => {
    if (depth > 3) return
    if (value.kind === 'number' && scalar) size(value.value)
    if (value.kind === 'point') anchor(value.point)
    if (value.kind === 'curve') {
      const frame = value.parameterization
      if (frame.kind === 'line') { anchor(frame.origin); size(Math.hypot(frame.direction.x, frame.direction.y)) }
      if (frame.kind === 'conic') { anchor(frame.focus); size(frame.l) }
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
      try { collect(evaluateExpression(expression, lookup), expression.kind !== 'member'); return }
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
  for (let i = 1; i < anchors.length; i++) size(Math.hypot(anchors[i].x - anchors[0].x, anchors[i].y - anchors[0].y))
  const scale = Number.isFinite(smallest) ? smallest : 1
  return { anchors, regions, scale, wideScale: Math.max(scale, Math.sqrt(largest)) }
}
