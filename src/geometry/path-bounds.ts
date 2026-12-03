/* Tests shared curve paths against world-space selection bounds. */
import { realRoots } from './polynomial-roots'
import type { Bounds, CurvePath, Point } from './types'

export function pointInBounds(point: Point, bounds: Bounds): boolean {
  return point.x >= bounds.left && point.x <= bounds.right &&
    point.y >= bounds.bottom && point.y <= bounds.top
}

function segmentIntersectsBounds(start: Point, end: Point, bounds: Bounds): boolean {
  let enter = 0, leave = 1
  for (const [origin, delta, min, max] of [
    [start.x, end.x - start.x, bounds.left, bounds.right],
    [start.y, end.y - start.y, bounds.bottom, bounds.top],
  ]) {
    if (delta === 0) {
      if (origin < min || origin > max) return false
    } else {
      const a = (min - origin) / delta, b = (max - origin) / delta
      enter = Math.max(enter, Math.min(a, b))
      leave = Math.min(leave, Math.max(a, b))
      if (enter > leave) return false
    }
  }
  return true
}

function arcIntersectsBounds(path: Extract<CurvePath, { kind: 'arc' }>, bounds: Bounds): boolean {
  const { center, radius, start, sweep } = path
  const at = (t: number): Point => ({ x: center.x + radius * Math.cos(t), y: center.y + radius * Math.sin(t) })
  if (pointInBounds(at(start), bounds) || pointInBounds(at(start + sweep), bounds)) return true
  const onArc = (point: Point) => {
    const angle = Math.atan2(point.y - center.y, point.x - center.x)
    const turn = 2 * Math.PI, epsilon = 64 * Number.EPSILON
    const distance = ((Math.sign(sweep) * (angle - start)) % turn + turn) % turn
    return distance <= Math.abs(sweep) + epsilon || distance >= turn - epsilon
  }
  return ([
    ['x', bounds.left, bounds.bottom, bounds.top], ['x', bounds.right, bounds.bottom, bounds.top],
    ['y', bounds.bottom, bounds.left, bounds.right], ['y', bounds.top, bounds.left, bounds.right],
  ] as const).some(([axis, edge, min, max]) => {
    const ratio = (edge - center[axis]) / radius
    if (Math.abs(ratio) > 1) return false
    const other = axis === 'x' ? 'y' : 'x'
    const offset = radius * Math.sqrt(Math.max(0, 1 - ratio * ratio))
    return [center[other] - offset, center[other] + offset].some(value =>
      value >= min && value <= max && onArc(axis === 'x' ? { x: edge, y: value } : { x: value, y: edge }))
  })
}

export function pathIntersectsBounds(path: CurvePath, bounds: Bounds): boolean {
  if (path.kind === 'point') return pointInBounds(path.point, bounds)
  if (path.kind === 'arc') return arcIntersectsBounds(path, bounds)
  if (path.kind === 'polyline') return path.points.some((point, index) => index === 0 ?
    pointInBounds(point, bounds) : segmentIntersectsBounds(path.points[index - 1], point, bounds))

  const sides = [
    ['x', bounds.left, bounds.bottom, bounds.top], ['x', bounds.right, bounds.bottom, bounds.top],
    ['y', bounds.bottom, bounds.left, bounds.right], ['y', bounds.top, bounds.left, bounds.right],
  ] as const
  if (path.kind === 'quadratic') {
    const at = (t: number): Point => ({
      x: (1 - t) ** 2 * path.start.x + 2 * t * (1 - t) * path.control.x + t * t * path.end.x,
      y: (1 - t) ** 2 * path.start.y + 2 * t * (1 - t) * path.control.y + t * t * path.end.y,
    })
    if (pointInBounds(path.start, bounds) || pointInBounds(path.end, bounds)) return true
    return sides.some(([axis, edge, min, max]) => realRoots([
      path.start[axis] - edge, 2 * (path.control[axis] - path.start[axis]),
      path.start[axis] - 2 * path.control[axis] + path.end[axis],
    ]).some(t => {
      if (t < 0 || t > 1) return false
      const value = at(t)[axis === 'x' ? 'y' : 'x']
      return value >= min && value <= max
    }))
  }

  // Intersect the rotated ellipse with each rectangle edge analytically.
  const cos = Math.cos(path.angle), sin = Math.sin(path.angle)
  const u = { x: path.rx * cos, y: path.rx * sin }
  const v = { x: -path.ry * sin, y: path.ry * cos }
  const at = (t: number): Point => ({
    x: path.center.x + u.x * Math.cos(t) + v.x * Math.sin(t),
    y: path.center.y + u.y * Math.cos(t) + v.y * Math.sin(t),
  })
  if (pointInBounds(at(0), bounds)) return true
  return sides.some(([axis, edge, min, max]) => {
    const radius = Math.hypot(u[axis], v[axis])
    const offset = (edge - path.center[axis]) / radius
    if (Math.abs(offset) > 1) return false
    const phase = Math.atan2(v[axis], u[axis]), angle = Math.acos(offset)
    return [phase - angle, phase + angle].some(t => {
      const value = at(t)[axis === 'x' ? 'y' : 'x']
      return value >= min && value <= max
    })
  })
}
