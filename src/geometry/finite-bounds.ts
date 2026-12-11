import { realAffinePoint } from './projective'
/* Finite diagram bounds for framing previews; unbounded curves do not set the crop. */
import { angleInArc, arcPoint } from './arcs'
import { reduceConic, sameSign } from './conic-analysis'
import { conicPaths } from './conics'
import { clipLine, restrictedBounds } from './lines'
import type { Bounds, Geometry, Point } from './types'

function pointBounds(points: readonly Point[]): Bounds | undefined {
  if (!points.length || points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.cp && !realAffinePoint(p.cp))) return
  return {
    left: Math.min(...points.map(p => p.x)), right: Math.max(...points.map(p => p.x)),
    bottom: Math.min(...points.map(p => p.y)), top: Math.max(...points.map(p => p.y)),
  }
}

export function finiteBounds(geometry: Geometry): Bounds | undefined {
  if (geometry.kind === 'point') return pointBounds([geometry.point])
  if (geometry.kind === 'region') return pointBounds(geometry.points)
  if (geometry.kind === 'angle') return pointBounds([geometry.vertex])
  if (geometry.kind === 'line') {
    const range = geometry.inequality
    if (!range || !Number.isFinite(range.min) || !Number.isFinite(range.max)) return
    const bounds = restrictedBounds({ left: -Infinity, right: Infinity, bottom: -Infinity, top: Infinity }, range)
    return pointBounds(clipLine(geometry.line, bounds) ?? [])
  }
  if (geometry.arc) {
    const arc = geometry.arc
    const angles = [arc.start, arc.start + arc.sweep,
      ...[0, Math.PI / 2, Math.PI, 3 * Math.PI / 2].filter(angle => angleInArc(angle, arc))]
    return pointBounds(angles.map(angle => arcPoint(arc, angle)))
  }
  const axes = reduceConic(geometry.conic)
  if (Math.abs(axes.local.c) <= axes.epsilon || !sameSign(axes.local.a, axes.local.c)) return
  // Ellipse and singleton paths are intrinsic, independent of the clipping rectangle.
  const path = conicPaths(geometry.conic, { left: -1, right: 1, bottom: -1, top: 1 }, 1)[0]
  if (path?.kind === 'point') return pointBounds([path.point])
  if (path?.kind !== 'ellipse') return
  const cos = Math.cos(path.angle), sin = Math.sin(path.angle)
  const x = Math.hypot(path.rx * cos, path.ry * sin), y = Math.hypot(path.rx * sin, path.ry * cos)
  return pointBounds([{ x: path.center.x - x, y: path.center.y - y }, { x: path.center.x + x, y: path.center.y + y }])
}
