/* Point polars and line poles for ax²+bxy+cy²+dx+ey+f=0.
 * Pole inversion uses the shared principal axes near the center/vertex, avoiding
 * cancellation in a world-coordinate 3x3 determinant. Undefined means no unique
 * finite result; a singular conic can still have a well-defined point polar. */
import { centeredRhs, hasParabolicTerm, reduceConic, toWorld } from './conic-analysis'
import type { Conic, Line, Point } from './types'

export function polarLine(point: Point, q: Conic): Line | undefined {
  const a = -centeredRhs(q.a * point.x, q.b * point.y / 2, q.d / 2)
  const b = -centeredRhs(q.b * point.x / 2, q.c * point.y, q.e / 2)
  const c = centeredRhs(q.d * point.x / 2, q.e * point.y / 2, q.f)
  const scale = Math.hypot(a, b)
  if (!scale || !Number.isFinite(scale)) return undefined
  return { a: a / scale, b: b / scale, c: c / scale }
}

export function polePoint(line: Line, q: Conic): Point | undefined {
  const axes = reduceConic(q)
  const { a, c, d, e, f } = axes.local
  const la = line.a * axes.cos + line.b * axes.sin
  const lb = -line.a * axes.sin + line.b * axes.cos
  const x = -d / (2 * a)
  let px: number, py: number
  if (Math.abs(c) <= axes.epsilon) {
    if (!hasParabolicTerm(d, e) || Math.abs(lb) <= 128 * Number.EPSILON * Math.hypot(la, lb)) return undefined
    const y = -(f + d * x / 2) / e
    const offset = -centeredRhs(line.c, -la * x, -lb * y)
    px = x + e * la / (2 * a * lb)
    py = y - offset / lb
  } else {
    const y = -e / (2 * c)
    const rhs = centeredRhs(f, d * x / 2, e * y / 2)
    const offset = -centeredRhs(line.c, -la * x, -lb * y)
    if (!rhs || !offset) return undefined
    px = x + rhs * la / (a * offset)
    py = y + rhs * lb / (c * offset)
  }
  const point = toWorld(axes, px, py)
  return Number.isFinite(point.x) && Number.isFinite(point.y) ? point : undefined
}
