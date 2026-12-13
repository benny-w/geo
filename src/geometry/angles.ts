/* Constructs ordinary and modulo-pi angles with shared display marker paths. */
import type { Angle, CurvePath, LineCurve, Point } from './types'

function unit(vector: Point): Point | undefined {
  const scale = Math.max(Math.abs(vector.x), Math.abs(vector.y))
  if (!scale || !Number.isFinite(scale)) return undefined
  const x = vector.x / scale, y = vector.y / scale
  const length = Math.hypot(x, y)
  return { x: x / length, y: y / length }
}

const cross = (u: Point, v: Point) => u.x * v.y - u.y * v.x
const delta = (p: Point, q: Point): Point => ({ x: p.x - q.x, y: p.y - q.y })

function fromArms(vertex: Point, first: Point, second: Point): Angle | null {
  const u = unit(first), v = unit(second)
  if (!u || !v || !Number.isFinite(vertex.x) || !Number.isFinite(vertex.y)) return null
  // Canonicalize signed zero so straight angles choose the same semicircle.
  const sweep = Math.atan2(cross(u, v) || 0, u.x * v.x + u.y * v.y)
  return { kind: 'angle', vertex, start: Math.atan2(u.y || 0, u.x || 0), sweep }
}

export function angleThroughPoints(first: Point, vertex: Point, third: Point): Angle | null {
  return fromArms(vertex, delta(first, vertex), delta(third, vertex))
}

export function angleBetweenLines(first: LineCurve, second: LineCurve, directed = false): Angle | null {
  const { origin: p, direction: a } = first.parameterization
  const { origin: q, direction: b } = second.parameterization
  const u = unit(a), v = unit(b)
  if (!u || !v) return null
  const offset = delta(q, p), determinant = cross(u, v)
  if (!Number.isFinite(offset.x) || !Number.isFinite(offset.y)) return null
  let vertex = q
  if (determinant === 0) {
    // Coincident supports and directed parallel angles use the second origin.
    const tolerance = 64 * Number.EPSILON * Math.max(Math.abs(offset.x), Math.abs(offset.y))
    if (!directed && Math.abs(cross(offset, u)) > tolerance) return null
  } else {
    const t = cross(offset, v) / determinant
    vertex = { x: p.x + t * u.x, y: p.y + t * u.y }
  }
  return fromArms(vertex, { x: -u.x, y: -u.y }, v)
}

function normalize(sweep: number, period: number): number {
  const remainder = sweep % period
  const result = remainder < 0 ? remainder + period : remainder
  return result === period ? 0 : result || 0
}

export function directedAngle(angle: Angle): Angle {
  return { ...angle, directed: true, sweep: normalize(angle.sweep, Math.PI) }
}

export function angleDegrees(angle: Angle): number {
  return (angle.directed ? normalize(angle.sweep, Math.PI) : Math.abs(angle.sweep)) * 180 / Math.PI
}

// Presentation chooses a sweep without changing the angle's mathematical value.
export function angleForDisplay(angle: Angle, directional = false): Angle {
  if (!directional) return angle
  return { ...angle, sweep: normalize(angle.sweep, angle.directed ? Math.PI : 2 * Math.PI) }
}

export function anglePoint(angle: Angle, radius: number, fraction = 0.5): Point {
  const t = angle.start + fraction * angle.sweep
  return { x: angle.vertex.x + radius * Math.cos(t), y: angle.vertex.y + radius * Math.sin(t) }
}

export function anglePaths(angle: Angle, radius: number, arrow = !!angle.directed, arrowScale = 1): CurvePath[] {
  if (!angle.sweep) return [{ kind: 'point', point: anglePoint(angle, radius) }]
  if (Math.abs(Math.abs(angle.sweep) - Math.PI / 2) < 1e-10) {
    // Keep the outer corner at the same radius as an ordinary arc.
    const first = anglePoint(angle, radius / Math.SQRT2, 0)
    const last = anglePoint(angle, radius / Math.SQRT2, 1)
    return [{ kind: 'polyline', points: [first, {
      x: first.x + last.x - angle.vertex.x, y: first.y + last.y - angle.vertex.y,
    }, last] }]
  }
  const paths: CurvePath[] = [{ kind: 'arc', center: angle.vertex, radius, start: angle.start, sweep: angle.sweep }]
  if (arrow) {
    const tip = anglePoint(angle, radius, 1), end = angle.start + angle.sweep
    const length = radius * Math.min(0.22, angle.sweep / 2) * arrowScale, width = length / 2
    const tail = { x: tip.x + length * Math.sin(end), y: tip.y - length * Math.cos(end) }
    paths.push({ kind: 'polyline', points: [
      { x: tail.x + width * Math.cos(end), y: tail.y + width * Math.sin(end) }, tip,
      { x: tail.x - width * Math.cos(end), y: tail.y - width * Math.sin(end) },
    ] })
  }
  return paths
}
