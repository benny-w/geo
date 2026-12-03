/* Shared normalization and degeneracy decisions for triangle centers and radii. */
import type { Point, Triangle } from './types'

interface TriangleFrame { origin: Point; scale: number; vertices: Triangle; twiceArea: number }

export function triangleFrame(vertices: Triangle): TriangleFrame | undefined {
  const [origin, b, c] = vertices
  const dx = b.x - origin.x, dy = b.y - origin.y, ex = c.x - origin.x, ey = c.y - origin.y
  const scale = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(ex), Math.abs(ey))
  if (!scale || !Number.isFinite(scale)) return undefined
  const u = { x: dx / scale, y: dy / scale }, v = { x: ex / scale, y: ey / scale }
  const twiceArea = Math.abs(u.x * v.y - u.y * v.x)
  if (twiceArea <= 128 * Number.EPSILON * Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y)) return undefined
  return { origin, scale, vertices: [{ x: 0, y: 0 }, u, v], twiceArea }
}
