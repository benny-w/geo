/* Shortest world-space distances to geometric paths and between infinite lines. */
import { intersectionPoints } from './intersections'
import { midpoint } from './points'
import { closestPoint } from './projection'
import { nearestRegionBoundaryPoint } from './regions'
import type { DistanceMeasurement, Geometry, LineCurve, Point } from './types'

export function measureDistanceToObject(point: Point, object: Geometry): DistanceMeasurement | undefined {
  const nearest = object.kind === 'region' ? nearestRegionBoundaryPoint(object, point) : object.kind === 'point' ? object.point :
    object.kind === 'line' || object.kind === 'conic' ? closestPoint(object, point) : undefined
  if (!nearest) return
  const distance = Math.hypot(point.x - nearest.x, point.y - nearest.y)
  return Number.isFinite(distance) ? { value: distance, anchor: midpoint(point, nearest) } : undefined
}

export function distanceToObject(point: Point, object: Geometry): number | undefined {
  return measureDistanceToObject(point, object)?.value
}

export function distanceBetweenLines(first: LineCurve, second: LineCurve): number | undefined {
  const normals = [first, second].map(curve => {
    const { a, b, c } = curve.equation.line
    const scale = Math.max(Math.abs(a), Math.abs(b)), norm = Math.hypot(a / scale, b / scale)
    return { x: a / scale / norm, y: b / scale / norm, offset: c / scale / norm }
  })
  const [a, b] = normals
  if (![a.x, a.y, b.x, b.y].every(Number.isFinite)) return
  // Match the parallel-line tolerance used by the intersection solver.
  if (Math.abs(a.x * b.y - a.y * b.x) > 128 * Number.EPSILON) return 0
  const dx = second.parameterization.origin.x - first.parameterization.origin.x
  const dy = second.parameterization.origin.y - first.parameterization.origin.y
  const distance = Number.isFinite(dx) && Number.isFinite(dy) ? Math.abs(a.x * dx + a.y * dy) :
    Math.abs(a.offset - Math.sign(a.x * b.x + a.y * b.y) * b.offset)
  return Number.isFinite(distance) ? distance : undefined
}

export function measureDistanceBetweenLines(first: LineCurve, second: LineCurve): DistanceMeasurement | undefined {
  const value = distanceBetweenLines(first, second)
  if (value === undefined) return
  const intersection = value === 0 ? intersectionPoints(first.equation, second.equation)?.[0] : undefined
  if (intersection) return { value, anchor: intersection }
  // Parallel lines have many shortest gaps. Use the pair nearest the world origin,
  // giving a symmetric anchor independent of construction endpoint choices.
  const origin = { x: 0, y: 0 }
  const a = closestPoint(first.equation, origin), b = closestPoint(second.equation, origin)
  return a && b ? { value, anchor: midpoint(a, b) } : undefined
}
