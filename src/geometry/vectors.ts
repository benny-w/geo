/* Point-valued vectors; normalize before lengths can overflow or underflow. */
import type { Point } from './types'

export function unitVector(vector: Point): Point | undefined {
  const scale = Math.max(Math.abs(vector.x), Math.abs(vector.y))
  if (!scale || !Number.isFinite(scale)) return undefined
  const x = vector.x / scale, y = vector.y / scale, length = Math.hypot(x, y)
  return { x: x / length, y: y / length }
}

export function dot(a: Point, b: Point): number { return a.x * b.x + a.y * b.y }
export function cross(a: Point, b: Point): number { return a.x * b.y - a.y * b.x }
