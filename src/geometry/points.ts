/* Constructs midpoints and point reflections about points or infinite lines. */
import type { Conic, LineCurve, Point, ReflectionMirror } from './types'
import { reduceConic, toWorld } from './conic-analysis'

function average(first: number, second: number): number {
  const sum = first + second
  return Number.isFinite(sum) ? sum / 2 : first / 2 + second / 2
}

export function midpoint(first: Point, second: Point): Point {
  return { x: average(first.x, second.x), y: average(first.y, second.y) }
}

export function reflectPoint(point: Point, mirror: ReflectionMirror): Point | undefined {
  if ('x' in mirror) return { x: mirror.x + (mirror.x - point.x), y: mirror.y + (mirror.y - point.y) }
  const norm = Math.hypot(mirror.a, mirror.b)
  if (!norm) return undefined
  const nx = mirror.a / norm, ny = mirror.b / norm
  const distance = nx * point.x + ny * point.y - mirror.c / norm
  if (!Number.isFinite(distance)) return undefined
  const dx = nx * distance, dy = ny * distance
  // Subtract the normal displacement twice without doubling a large coordinate.
  return { x: (point.x - dx) - dx, y: (point.y - dy) - dy }
}

// A central conic has a unique stationary point of its quadratic equation.
export function conicCenter(conic: Conic): Point | undefined {
  const axes = reduceConic(conic)
  const { a, c, d, e } = axes.local
  if (Math.abs(a) <= axes.epsilon || Math.abs(c) <= axes.epsilon) return
  const point = toWorld(axes, -d / (2 * a), -e / (2 * c))
  return Number.isFinite(point.x) && Number.isFinite(point.y) ? point : undefined
}

export function segmentMidpoint(curve: LineCurve): Point | undefined {
  const frame = curve.parameterization
  if (!frame.segment) return
  return { x: frame.origin.x + frame.direction.x / 2, y: frame.origin.y + frame.direction.y / 2 }
}
