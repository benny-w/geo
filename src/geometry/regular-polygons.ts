/* Regular polygons from a directed side or a center and initial vertex. */
import type { Point } from './types'

export const maximumPolygonSides = 1000

export function polygonDirection(first: Point, second: Point, target: Point): -1 | 1 | undefined {
  const dx = second.x - first.x, dy = second.y - first.y
  const tx = target.x - first.x, ty = target.y - first.y
  const lineScale = Math.max(Math.abs(dx), Math.abs(dy)), targetScale = Math.max(Math.abs(tx), Math.abs(ty))
  if (!lineScale || !targetScale || !Number.isFinite(lineScale) || !Number.isFinite(targetScale)) return undefined
  const side = dx / lineScale * (ty / targetScale) - dy / lineScale * (tx / targetScale)
  return side > 0 ? 1 : side < 0 ? -1 : undefined
}

export function regularPolygon(first: Point, second: Point, sides: number, direction: number,
  byCenter = false): Point[] | undefined {
  if (!Number.isInteger(sides) || sides < 3 || sides > maximumPolygonSides ||
    direction !== 1 && direction !== -1) return undefined
  const dx = second.x - first.x, dy = second.y - first.y
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || dx === 0 && dy === 0) return undefined
  const step = direction * 2 * Math.PI / sides
  const offset = byCenter ? { x: dx, y: dy } : {
    x: dx / 2 - dy / (2 * Math.tan(step / 2)),
    y: dy / 2 + dx / (2 * Math.tan(step / 2)),
  }
  return Array.from({ length: sides }, (_, index) => {
    if (byCenter && index === 0) return second
    if (!byCenter && index < 2) return index === 0 ? first : second
    const angle = step * index, sin = Math.sin(angle), cos = Math.cos(angle)
    // Express the side construction relative to A, avoiding subtraction of
    // a distant center for its first two (exactly retained) vertices.
    return byCenter ? {
      x: first.x + offset.x * cos - offset.y * sin,
      y: first.y + offset.x * sin + offset.y * cos,
    } : {
      x: first.x + offset.x * (1 - cos) + offset.y * sin,
      y: first.y + offset.y * (1 - cos) - offset.x * sin,
    }
  })
}
