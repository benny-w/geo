/* Collects finite extents and representative points of infinite curves for Fit all. */
import { finiteBounds } from '../geometry/finite-bounds'
import { pointAt } from '../geometry/parameterization'
import type { CurveParameterization, Geometry, Point } from '../geometry/types'
import type { CanvasImage } from '../document/images'

export function framingPoints(objects: readonly { equation: Geometry; parameterization?: CurveParameterization; attributes?: { hidden?: boolean } }[], images: readonly CanvasImage[] = []): Point[] {
  const points: Point[] = []
  for (const object of objects) {
    if (object.attributes?.hidden) continue
    const bounds = finiteBounds(object.equation)
    if (bounds) {
      for (const x of [bounds.left, bounds.right]) for (const y of [bounds.bottom, bounds.top]) points.push({ x, y })
      continue
    }
    const frame = object.parameterization
    if (!frame || frame.kind === 'empty') continue
    const values = frame.kind === 'conic' ? [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2] : [-1, 0, 1]
    for (const value of values) for (const branch of [-1, 1] as const) {
      const point = pointAt(frame, { value, branch })
      if (point && Number.isFinite(point.x) && Number.isFinite(point.y)) points.push(point)
    }
  }
  for (const image of images) for (const x of [-1, 1]) for (const y of [-1, 1]) {
    points.push({ x: image.center.x + x * image.width / 2, y: image.center.y + y * image.height / 2 })
  }
  return points
}
