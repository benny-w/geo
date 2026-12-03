/* Finds visible strokes through a point without using construction incidence. */
import { closestPoint } from '../geometry/projection'
import type { Geometry, Point } from '../geometry/types'
import { defaultAttributes, type ObjectAttributes } from './attributes'

// Marker dimensions are in CSS pixels; export paths convert them to world units.
export function pointMarker(attributes: ObjectAttributes, incidentWidth = 0) {
  return { radius: attributes.size / 2,
    innerRadius: attributes.pointStyle === 'ring' ? attributes.size * 0.28 : 0,
    visible: attributes.pointStyle !== 'adaptive' || incidentWidth === 0 }
}

export function incidentThickness(point: Point, objects: readonly { equation: Geometry; attributes?: ObjectAttributes; regionOutline?: boolean }[]): number {
  let thickness = 0
  const tolerance = 1e-7 * Math.max(1, Math.abs(point.x), Math.abs(point.y))
  for (const object of objects) {
    const attributes = object.attributes ?? defaultAttributes
    if (attributes.hidden) continue
    const geometry = object.equation
    if (geometry.kind === 'line' || geometry.kind === 'conic') {
      const projected = closestPoint(geometry, point)
      if (projected && Math.hypot(projected.x - point.x, projected.y - point.y) <= tolerance) thickness = Math.max(thickness, attributes.thickness)
    } else if (geometry.kind === 'region' && object.regionOutline !== false) {
      for (let i = 0; i < geometry.points.length; i++) {
        const a = geometry.points[i], b = geometry.points[(i + 1) % geometry.points.length]
        const dx = b.x - a.x, dy = b.y - a.y
        const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
        if (Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy) <= tolerance) thickness = Math.max(thickness, attributes.thickness)
      }
    }
  }
  return thickness
}
