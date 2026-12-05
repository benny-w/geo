/* Reflects vertex-to-point lines in adjacent-side bisectors and checks concurrency
 * at every vertex. Calculations use a translated, scaled polygon frame. */
import { angleBisector } from './lines'
import { reflectPoint } from './points'
import type { Line, Point } from './types'

const epsilon = 128 * Number.EPSILON
// Restriction solutions can leave tiny incidence errors even when their angle
// conditions hold. Allow a small distance relative to the polygon's extent;
// keep the roundoff and degeneracy thresholds separate from this tolerance.
const concurrencyTolerance = 2e-8

function concurrentPoint(lines: readonly Line[]): Point | undefined {
  const first = lines[0]
  if (!first) return undefined
  let second: Line | undefined, determinant = 0
  for (const line of lines.slice(1)) {
    const cross = first.a * line.b - first.b * line.a
    if (Math.abs(cross) > Math.abs(determinant)) {
      second = line
      determinant = cross
    }
  }
  // Coincident or parallel reflected lines do not determine a unique finite point.
  if (!second || Math.abs(determinant) <= epsilon) return undefined
  const point = {
    x: (first.c * second.b - first.b * second.c) / determinant,
    y: (first.a * second.c - first.c * second.a) / determinant,
  }
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return undefined
  const tolerance = concurrencyTolerance + epsilon * (1 + Math.abs(point.x) + Math.abs(point.y))
  return lines.every(line => Math.abs(line.a * point.x + line.b * point.y - line.c) <= tolerance) ? point : undefined
}

export function isogonalConjugate(point: Point, vertices: readonly Point[]): Point | undefined {
  if (vertices.length < 3) return undefined
  const origin = vertices[0]
  let scale = 0
  for (const vertex of vertices) {
    scale = Math.max(scale, Math.abs(vertex.x - origin.x), Math.abs(vertex.y - origin.y))
  }
  if (!scale || !Number.isFinite(scale)) return undefined
  const local = (p: Point): Point => ({ x: (p.x - origin.x) / scale, y: (p.y - origin.y) / scale })
  const polygon = vertices.map(local), p = local(point)
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return undefined
  const axis = polygon.reduce((best, vertex) =>
    Math.hypot(vertex.x, vertex.y) > Math.hypot(best.x, best.y) ? vertex : best)
  if (!polygon.some(vertex => Math.abs(axis.x * vertex.y - axis.y * vertex.x) >
    epsilon * Math.hypot(axis.x, axis.y) * Math.hypot(vertex.x, vertex.y))) return undefined

  const lines: Line[] = []
  for (let i = 0; i < polygon.length; i++) {
    const vertex = polygon[i]
    const bisector = angleBisector(polygon[(i + polygon.length - 1) % polygon.length],
      vertex, polygon[(i + 1) % polygon.length])
    if (!bisector) return undefined
    const dx = p.x - vertex.x, dy = p.y - vertex.y
    const length = Math.hypot(dx, dy)
    // At P itself the vertex imposes no line constraint. Other vertices must
    // still determine a unique point (a triangle vertex therefore stays undefined).
    if (!length) continue
    const direction = reflectPoint({ x: dx / length, y: dy / length },
      { ...bisector.equation.line, c: 0 })!
    const a = -direction.y, b = direction.x
    lines.push({ a, b, c: a * vertex.x + b * vertex.y })
  }
  const conjugate = concurrentPoint(lines)
  if (!conjugate) return undefined
  const result = { x: origin.x + scale * conjugate.x, y: origin.y + scale * conjugate.y }
  return Number.isFinite(result.x) && Number.isFinite(result.y) ? result : undefined
}
