/* Closes proper conic paths on their focus-containing side within a world viewport. */
import type { Bounds, Conic, CurvePath, Point } from './types'
import { centeredRhs, hasParabolicTerm, reduceConic, toLocal, toWorld } from './conic-analysis'
import { conicPaths } from './conics'

export interface ConicFillPath { boundary: CurvePath; closing: readonly Point[] }

export function conicFocusContains(conic: Conic, point: Point): boolean {
  const axes = reduceConic(conic), q = axes.local
  if (!q.a) return false
  const p = toLocal(axes, point), x = -q.d / (2 * q.a)
  if (Math.abs(q.c) <= axes.epsilon) {
    if (!hasParabolicTerm(q.d, q.e)) return false
    const vertex = -(q.f + q.d * x / 2) / q.e, k = -q.a / q.e
    return Math.sign(k) * (p.y - vertex - k * (p.x - x) ** 2) >= 0
  }
  const y = -q.e / (2 * q.c), rhs = centeredRhs(q.f, q.d * x / 2, q.e * y / 2)
  if (!rhs) return false
  const rx = rhs / q.a, ry = rhs / q.c
  if (rx < 0 && ry < 0) return false
  const value = (p.x - x) ** 2 / rx + (p.y - y) ** 2 / ry
  return rx > 0 && ry > 0 ? value <= 1 : value >= 1
}

export function conicFillPaths(conic: Conic, bounds: Bounds, tolerance: number): ConicFillPath[] {
  const axes = reduceConic(conic)
  const q = axes.local
  if (!q.a) return []
  const corners = [
    { x: bounds.left, y: bounds.bottom }, { x: bounds.left, y: bounds.top },
    { x: bounds.right, y: bounds.bottom }, { x: bounds.right, y: bounds.top },
  ].map(point => toLocal(axes, point))
  const left = Math.min(...corners.map(p => p.x)), right = Math.max(...corners.map(p => p.x))
  const bottom = Math.min(...corners.map(p => p.y)), top = Math.max(...corners.map(p => p.y))
  const paths = conicPaths(conic, bounds, tolerance)
  if (Math.abs(q.c) <= axes.epsilon) {
    if (!hasParabolicTerm(q.d, q.e)) return []
    const boundary = paths[0]
    if (boundary?.kind !== 'quadratic') return []
    const start = toLocal(axes, boundary.start), end = toLocal(axes, boundary.end)
    const opensUp = -q.a / q.e > 0
    const outside = opensUp ? Math.max(top, start.y, end.y) + top - bottom :
      Math.min(bottom, start.y, end.y) - (top - bottom)
    return [{ boundary, closing: [toWorld(axes, end.x, outside), toWorld(axes, start.x, outside)] }]
  }
  const x = -q.d / (2 * q.a), y = -q.e / (2 * q.c)
  const rhs = centeredRhs(q.f, q.d * x / 2, q.e * y / 2)
  if (!rhs) return [] // Degenerate conics have no unique focus-containing interior.
  const rx = rhs / q.a, ry = rhs / q.c
  if (rx > 0 && ry > 0) return paths.flatMap(boundary => boundary.kind === 'ellipse' ? [{ boundary, closing: [] }] : [])
  if (rx < 0 && ry < 0) return []
  const horizontal = rx > 0
  return paths.flatMap(boundary => {
    if (boundary.kind !== 'polyline' || !boundary.points.length) return []
    const first = toLocal(axes, boundary.points[0]), last = toLocal(axes, boundary.points.at(-1)!)
    const positive = horizontal ? first.x > x : first.y > y
    const low = horizontal ? left : bottom, high = horizontal ? right : top
    const a = horizontal ? first.x : first.y, b = horizontal ? last.x : last.y
    const outside = positive ? Math.max(high, a, b) + high - low : Math.min(low, a, b) - (high - low)
    return [{ boundary, closing: horizontal ?
      [toWorld(axes, outside, last.y), toWorld(axes, outside, first.y)] :
      [toWorld(axes, last.x, outside), toWorld(axes, first.x, outside)] }]
  })
}
