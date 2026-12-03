/* Ordered boundary measurements; interior angles include concave vertices. */
import type { Point } from './types'
import { cross, dot, unitVector } from './vectors'

export function signedPolygonArea(points: readonly Point[]): number {
  const origin = points[0]
  let area = 0
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1]
    area += ((a.x - origin.x) * (b.y - origin.y) - (a.y - origin.y) * (b.x - origin.x)) / 2
  }
  return area
}

export function polygonPerimeter(points: readonly Point[]): number {
  return points.reduce((sum, a, index) => {
    const b = points[(index + 1) % points.length]
    return sum + Math.hypot(b.x - a.x, b.y - a.y)
  }, 0)
}

export function polygonInteriorAngles(points: readonly Point[]): number[] | undefined {
  const origin = points[0], offsets = points.map(p => ({ x: p.x - origin.x, y: p.y - origin.y }))
  const scale = Math.max(...offsets.flatMap(p => [Math.abs(p.x), Math.abs(p.y)]))
  if (!scale || !Number.isFinite(scale)) return undefined
  points = offsets.map(p => ({ x: p.x / scale, y: p.y / scale }))
  if (!simpleBoundary(points)) return undefined
  const winding = Math.sign(signedPolygonArea(points))
  if (!winding) return undefined
  const angles: number[] = []
  for (let i = 0; i < points.length; i++) {
    const a = points[(i + points.length - 1) % points.length], b = points[i], c = points[(i + 1) % points.length]
    const incoming = unitVector({ x: b.x - a.x, y: b.y - a.y })
    const outgoing = unitVector({ x: c.x - b.x, y: c.y - b.y })
    if (!incoming || !outgoing) return undefined
    angles.push((Math.PI - winding * Math.atan2(cross(incoming, outgoing), dot(incoming, outgoing))) * 180 / Math.PI)
  }
  return angles
}

function simpleBoundary(points: readonly Point[]): boolean {
  const side = (a: Point, b: Point, p: Point) => cross({ x: b.x - a.x, y: b.y - a.y }, { x: p.x - a.x, y: p.y - a.y })
  const on = (a: Point, b: Point, p: Point) => side(a, b, p) === 0 &&
    p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y)
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length]
    if (a.x === b.x && a.y === b.y) return false
    const previous = points[(i + points.length - 1) % points.length]
    if (side(previous, a, b) === 0 && dot({ x: previous.x - a.x, y: previous.y - a.y }, { x: b.x - a.x, y: b.y - a.y }) > 0) return false
    for (let j = i + 1; j < points.length; j++) {
      if (j === i + 1 || i === 0 && j === points.length - 1) continue
      const c = points[j], d = points[(j + 1) % points.length]
      if (on(a, b, c) || on(a, b, d) || on(c, d, a) || on(c, d, b) ||
        Math.sign(side(a, b, c)) * Math.sign(side(a, b, d)) < 0 &&
        Math.sign(side(c, d, a)) * Math.sign(side(c, d, b)) < 0) return false
    }
  }
  return true
}
