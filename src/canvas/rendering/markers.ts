/* Equality decorations in world space, with dimensions fixed in CSS pixels. */
import { lineArrowPaths } from './line-arrows'
import { angleForDisplay, anglePoint } from '../../geometry/angles'
import { clipLine, restrictedBounds } from '../../geometry/lines'
import type { Angle, CurvePath, Geometry, Point } from '../../geometry/types'
import type { ObjectAttributes } from '../../presentation/attributes'
import type { View } from '../view'

export function angleMarkerRadius(angle: Angle, attributes?: ObjectAttributes): number {
  const acute = Math.max(0, 1 - Math.abs(angle.sweep) / (Math.PI / 2))
  const scale = attributes?.markerStyle === 'arcs' ? (attributes.markerSize ?? 10) / 10 : 1
  return (14 + 20 * acute * acute) * scale
}

const arcSpacing = (attributes: ObjectAttributes) => Math.max(4, (attributes.markerSize ?? 10) / 2, attributes.thickness + 2)

export function angleMarkerOuterRadius(angle: Angle, attributes: ObjectAttributes): number {
  const radius = angleMarkerRadius(angle, attributes)
  if (!angle.sweep || !attributes.markerStyle || attributes.markerStyle === 'none') return radius
  return radius + (attributes.markerStyle === 'arcs' ?
    ((attributes.markerCount ?? 1) - 1) * arcSpacing(attributes) : (attributes.markerSize ?? 10) / 2)
}

function strokes(center: Point, along: Point, normal: Point, style: string, size: number): CurvePath[] {
  const directions = style === 'crosses' ? [1, -1] : [style === 'slashes' ? 0.65 : 0]
  return directions.map(slant => {
    const length = size / (2 * Math.hypot(1, slant))
    const dx = (normal.x + slant * along.x) * length
    const dy = (normal.y + slant * along.y) * length
    return { kind: 'polyline', points: [
      { x: center.x - dx, y: center.y - dy }, { x: center.x + dx, y: center.y + dy },
    ] }
  })
}

export function markerPaths(geometry: Geometry, view: View, attributes?: ObjectAttributes): CurvePath[] {
  const arrows = lineArrowPaths(geometry, view, attributes)
  if (arrows.length) return arrows
  const style = attributes?.markerStyle
  if (!attributes || !style || style === 'none') return []
  const count = attributes.markerCount ?? 1, size = (attributes.markerSize ?? 10) / view.scale
  const spacing = Math.max(attributes.thickness + 2, style === 'crosses' ? size * view.scale * 0.8 : 5) / view.scale
  if (geometry.kind === 'angle') {
    const angle = angleForDisplay(geometry, attributes.angleDisplay === 'directional')
    if (!angle.sweep) return []
    const radius = angleMarkerRadius(angle, attributes) / view.scale
    if (style === 'arcs') return Array.from({ length: count - 1 }, (_, index) => ({
      kind: 'arc', center: angle.vertex, radius: radius + (index + 1) * arcSpacing(attributes) / view.scale,
      start: angle.start, sweep: angle.sweep,
    }))
    const step = Math.min(spacing / radius, Math.abs(angle.sweep) / (count + 1))
    return Array.from({ length: count }, (_, index) => {
      const t = angle.start + angle.sweep / 2 + (index - (count - 1) / 2) * step
      const radial = { x: Math.cos(t), y: Math.sin(t) }
      return strokes(anglePoint({ ...angle, start: t, sweep: 0 }, radius),
        { x: -radial.y, y: radial.x }, radial, style, size)
    }).flat()
  }
  if (style === 'arcs' || geometry.kind !== 'line' || geometry.image || !geometry.inequality ||
    !Number.isFinite(geometry.inequality.min) || !Number.isFinite(geometry.inequality.max)) return []
  // Use the actual endpoints, so clipping and panning never move the midpoint mark.
  const endpoints = clipLine(geometry.line, restrictedBounds({
    left: -Infinity, right: Infinity, bottom: -Infinity, top: Infinity,
  }, geometry.inequality))
  if (!endpoints) return []
  const [a, b] = endpoints, dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy)
  if (!length || !Number.isFinite(length)) return []
  const along = { x: dx / length, y: dy / length }, normal = { x: -along.y, y: along.x }
  const step = Math.min(spacing, length * 0.6 / Math.max(1, count - 1))
  return Array.from({ length: count }, (_, index) => {
    const offset = (index - (count - 1) / 2) * step
    return strokes({ x: a.x / 2 + b.x / 2 + offset * along.x, y: a.y / 2 + b.y / 2 + offset * along.y }, along, normal, style, size)
  }).flat()
}
