/* Shared polygon value construction and ordered straight-boundary arguments. */
import { errors } from '../errors'
import type { Region } from '../geometry/types'
import type { Value } from './types'
import { evaluateLine } from './builtins/lines'

export function polygonValue(args: readonly Value[], name: 'Polygon' | 'Triangle' = 'Polygon'): Extract<Value, { kind: 'polygon' }> {
  const points = args.map(value => {
    if (value.kind !== 'point') throw name === 'Triangle' ? errors.triangleArguments() : errors.polygonArguments()
    return value.point
  })
  if (points.some((point, index) => {
    const next = points[(index + 1) % points.length]
    return point.x === next.x && point.y === next.y
  })) throw errors.polygonEndpoints(name)
  return { kind: 'polygon',
    edges: args.map((value, index) => evaluateLine([value, args[(index + 1) % args.length]], 'segment')),
    region: { kind: 'region', points },
  }
}

export function polygonRegion(args: readonly Value[], name: string): Region {
  if (args.length === 1) {
    const value = args[0]
    if (value.kind === 'polygon') return value.region
    if (value.kind === 'region') return value
    if (value.kind === 'list') args = value.items
  }
  if (args.length < 3) throw errors.polygonQueryArguments(name)
  return { kind: 'region', points: args.map(value => {
    if (value.kind !== 'point') throw errors.polygonQueryArguments(name)
    return value.point
  }) }
}

export function straightBoundary(value: Value, name: string): Region {
  if (value.kind !== 'polygon' && value.kind !== 'region') throw errors.geometryArguments(name, 'a polygon or region')
  const region = value.kind === 'polygon' ? value.region : value
  if (region.image || region.disk || region.points.length < 3) throw errors.straightBoundary(name)
  return region
}
