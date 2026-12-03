/* Finite internal/external homothety centers of real circles. */
import type { Point, PolarConic } from './types'

export function similitudeCenter(first: PolarConic, second: PolarConic, internal: boolean): Point | undefined {
  const scale = Math.max(first.l, second.l)
  if (!scale) return
  const a = first.l / scale, b = second.l / scale
  const denominator = internal ? a + b : a - b
  if (!denominator) return
  const weight = a / denominator
  // Interpolate nearby centers in local coordinates; weighted coordinates avoid
  // overflowing the difference when opposite centers are very far apart.
  const coordinate = (x: number, y: number) => Number.isFinite(y - x) ? x + weight * (y - x) :
    (1 - weight) * x + weight * y
  const point = { x: coordinate(first.focus.x, second.focus.x), y: coordinate(first.focus.y, second.focus.y) }
  return Number.isFinite(point.x) && Number.isFinite(point.y) ? point : undefined
}
