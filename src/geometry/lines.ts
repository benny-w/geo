/*
 * Constructs and clips lines and restricts them to coordinate inequalities in world space.
 * lineThroughPoints(), parallelLine(), perpendicularLine(), perpendicularBisector(),
 * and angleBisector() construct lines; degenerate point constructions return null.
 * clipLine() returns the visible endpoints or null; its at() helper converts a line
 * parameter into a world-space point. restrictedBounds() intersects clipping ranges;
 * withinRange() tests an inclusive inequality with floating-point tolerance.
 */
import type { Bounds, CoordinateRange, CurvePath, Line, LineCurve, Point } from './types'
import { midpoint } from './points'

export function lineThroughPoints(first: Point, second: Point): Line | null {
  const dx = second.x - first.x
  const dy = second.y - first.y
  const magnitude = Math.max(Math.abs(dx), Math.abs(dy))
  if (magnitude === 0) return null
  const a = dy / magnitude
  const b = -dx / magnitude
  return { a, b, c: a * first.x + b * first.y }
}

// Use the dominant direction coordinate so restrictions remain stable for steep lines.
export function lineRange(origin: Point, direction: Point, ray = false): CoordinateRange {
  const axis = Math.abs(direction.x) >= Math.abs(direction.y) ? 'x' : 'y'
  const end = origin[axis] + direction[axis]
  return {
    axis,
    min: ray ? (direction[axis] > 0 ? origin[axis] : -Infinity) : Math.min(origin[axis], end),
    max: ray ? (direction[axis] > 0 ? Infinity : origin[axis]) : Math.max(origin[axis], end),
  }
}

export function parallelLine(point: Point, source: LineCurve): LineCurve {
  const { a, b } = source.equation.line
  return {
    equation: { kind: 'line', line: { a, b, c: a * point.x + b * point.y } },
    parameterization: { kind: 'line', origin: point, direction: source.parameterization.direction },
  }
}

export function perpendicularLine(point: Point, source: LineCurve): LineCurve {
  const { a, b } = source.equation.line
  const { x, y } = source.parameterization.direction
  return {
    equation: { kind: 'line', line: { a: -b, b: a, c: -b * point.x + a * point.y } },
    parameterization: { kind: 'line', origin: point, direction: { x: -y, y: x } },
  }
}

export function perpendicularBisector(first: Point, second: Point): LineCurve | null {
  const line = lineThroughPoints(first, second)
  if (!line) return null
  return perpendicularLine(midpoint(first, second), {
    equation: { kind: 'line', line },
    parameterization: { kind: 'line', origin: first, direction: { x: second.x - first.x, y: second.y - first.y } },
  })
}

export function angleBisector(first: Point, vertex: Point, third: Point): LineCurve | null {
  const unit = (point: Point): Point | null => {
    const x = point.x - vertex.x, y = point.y - vertex.y
    const scale = Math.max(Math.abs(x), Math.abs(y))
    if (!scale) return null
    const norm = Math.hypot(x / scale, y / scale)
    return { x: (x / scale) / norm, y: (y / scale) / norm }
  }
  const u = unit(first), v = unit(third)
  if (!u || !v) return null
  // For obtuse (including straight) angles, use the difference as the normal.
  // This avoids cancellation in the direction u+v near a straight angle.
  const obtuse = u.x * v.x + u.y * v.y < 0
  const normal = obtuse ?
    { a: u.x - v.x, b: u.y - v.y, c: 0 } :
    { a: -(u.y + v.y), b: u.x + v.x, c: 0 }
  const scale = Math.max(Math.abs(normal.a), Math.abs(normal.b))
  const a = normal.a / scale, b = normal.b / scale
  const norm = Math.hypot(a, b)
  // Point along the internal bisector; at a straight angle choose the positive
  // perpendicular to the first arm. Use the stable normal for nearly straight arms.
  const sign = obtuse ? (u.x * v.y - u.y * v.x < 0 ? -1 : 1) : -1
  return {
    equation: { kind: 'line', line: { a, b, c: a * vertex.x + b * vertex.y } },
    parameterization: { kind: 'line', origin: vertex, direction: { x: -sign * b / norm, y: sign * a / norm } },
  }
}

// The external bisector is perpendicular to the internal bisector at the vertex.
export function externalAngleBisector(first: Point, vertex: Point, third: Point): LineCurve | null {
  const internal = angleBisector(first, vertex, third)
  return internal ? perpendicularLine(vertex, internal) : null
}

// Clip an infinite parametric line to a world-space rectangle.
export function clipLine(line: Line, bounds: Bounds): [Point, Point] | null {
  if (bounds.left > bounds.right || bounds.bottom > bounds.top) return null
  const { a, b, c } = line
  const origin = Math.abs(a) >= Math.abs(b) ? { x: c / a, y: 0 } : { x: 0, y: c / b }
  const direction = { x: -b, y: a }
  let start = -Infinity
  let end = Infinity
  for (const [position, delta, min, max] of [
    [origin.x, direction.x, bounds.left, bounds.right],
    [origin.y, direction.y, bounds.bottom, bounds.top],
  ]) {
    if (delta === 0) {
      if (position < min || position > max) return null
    } else {
      const t1 = (min - position) / delta
      const t2 = (max - position) / delta
      start = Math.max(start, Math.min(t1, t2))
      end = Math.min(end, Math.max(t1, t2))
    }
  }
  if (start > end) return null
  const at = (t: number): Point => ({ x: origin.x + t * direction.x, y: origin.y + t * direction.y })
  return [at(start), at(end)]
}

// Restrict a clipping rectangle by an optional inclusive coordinate inequality.
export function restrictedBounds(bounds: Bounds, inequality?: CoordinateRange): Bounds {
  if (!inequality) return bounds
  if (inequality.axis === 'x') return {
    ...bounds, left: Math.max(bounds.left, inequality.min), right: Math.min(bounds.right, inequality.max),
  }
  return { ...bounds, bottom: Math.max(bounds.bottom, inequality.min), top: Math.min(bounds.top, inequality.max) }
}

// Measure clipped strokes from a fixed endpoint, or the perpendicular foot of
// the world origin on an infinite line. Keep clipLine's direction unchanged.
export function linePath(points: [Point, Point], inequality?: CoordinateRange): CurvePath {
  const [a, b] = points
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  if (!length) return { kind: 'polyline', points }
  const dx = (b.x - a.x) / length, dy = (b.y - a.y) / length
  let dashOffset = a.x * dx + a.y * dy
  if (inequality) {
    const direction = inequality.axis === 'x' ? dx : dy
    const endpoint = direction > 0 ? inequality.min : inequality.max
    if (direction && Number.isFinite(endpoint)) dashOffset = (a[inequality.axis] - endpoint) / direction
  }
  return { kind: 'polyline', points, dashOffset }
}

export function withinRange(point: Point, inequality?: CoordinateRange): boolean {
  if (!inequality) return true
  const value = point[inequality.axis]
  const tolerance = 128 * Number.EPSILON * Math.max(Math.abs(value),
    Number.isFinite(inequality.min) ? Math.abs(inequality.min) : 0,
    Number.isFinite(inequality.max) ? Math.abs(inequality.max) : 0)
  return value >= inequality.min - tolerance && value <= inequality.max + tolerance
}
