/* Directed affine and projective ratios, normalized before products/division. */
import type { Point } from './types'

function coordinates(points: readonly Point[]): number[] | undefined {
  const origin = points[0]
  const offsets = points.map(point => ({ x: point.x - origin.x, y: point.y - origin.y }))
  const scale = Math.max(...offsets.flatMap(point => [Math.abs(point.x), Math.abs(point.y)]))
  if (!scale || !Number.isFinite(scale)) return undefined
  const local = offsets.map(point => ({ x: point.x / scale, y: point.y / scale }))
  const axis = local.reduce((a, b) => Math.hypot(a.x, a.y) > Math.hypot(b.x, b.y) ? a : b)
  if (local.some(point => Math.abs(axis.x * point.y - axis.y * point.x) >
    64 * Number.EPSILON * Math.hypot(axis.x, axis.y) * Math.hypot(point.x, point.y))) return undefined
  return local.map(point => Math.abs(axis.x) >= Math.abs(axis.y) ? point.x : point.y)
}

export function affineRatio(a: Point, b: Point, c: Point): number | undefined {
  const values = coordinates([a, b, c])
  if (!values || values[1] === 0) return undefined
  const ratio = values[2] / values[1]
  return Number.isFinite(ratio) ? ratio : undefined
}

export function crossRatio(a: Point, b: Point, c: Point, d: Point): number | undefined {
  const values = coordinates([a, b, c, d])
  if (!values) return undefined
  const [av, bv, cv, dv] = values
  if (cv === bv || dv === av) return undefined
  const ratio = ((cv - av) / (cv - bv)) * ((dv - bv) / (dv - av))
  return Number.isFinite(ratio) ? ratio : undefined
}

export function ratioPoint(a: Point, b: Point, ratio: number): Point {
  return { x: a.x + ratio * (b.x - a.x), y: a.y + ratio * (b.y - a.y) }
}

export function harmonicConjugate(a: Point, b: Point, c: Point): Point | undefined {
  const t = affineRatio(a, b, c)
  if (t === undefined || t === 0 || t === 1 || 2 * t === 1) return undefined
  return ratioPoint(a, b, t / (2 * t - 1))
}
