/* Outermost-line extensions and arrowheads shared by drawing, picking, and export. */
import { clipLine, restrictedBounds } from '../../geometry/lines'
import type { CurvePath, Equation, Geometry } from '../../geometry/types'
import type { ObjectAttributes } from '../../presentation/attributes'
import { decorationPixels } from '../../presentation/asymptote'
import type { View } from '../view'

export function outermostLine(geometry: Geometry, view: View, attributes?: ObjectAttributes) {
  if (geometry.kind !== 'line' || geometry.image || attributes?.lineExtent?.mode !== 'outermost' ||
    !geometry.inequality || !Number.isFinite(geometry.inequality.min) || !Number.isFinite(geometry.inequality.max)) return
  const endpoints = clipLine(geometry.line, restrictedBounds({ left: -Infinity, right: Infinity, bottom: -Infinity, top: Infinity }, geometry.inequality))
  if (!endpoints) return
  const [a, b] = endpoints, length = Math.hypot(b.x - a.x, b.y - a.y)
  if (!length) return
  const along = { x: (b.x - a.x) / length, y: (b.y - a.y) / length }
  const start = attributes?.lineExtent?.startExtension ?? 14 / view.scale
  const end = attributes?.lineExtent?.endExtension ?? 14 / view.scale
  return {
    a: { x: a.x - along.x * start, y: a.y - along.y * start },
    b: { x: b.x + along.x * end, y: b.y + along.y * end }, along,
    start, end,
  }
}

export function extendedLineGeometry(geometry: Equation, view: View, attributes?: ObjectAttributes): Equation {
  const line = outermostLine(geometry, view, attributes)
  if (!line || geometry.kind !== 'line' || !geometry.inequality) return geometry
  const axis = geometry.inequality.axis
  return { ...geometry, inequality: { axis, min: Math.min(line.a[axis], line.b[axis]), max: Math.max(line.a[axis], line.b[axis]) } }
}

export function lineArrowPaths(geometry: Geometry, view: View, attributes?: ObjectAttributes): CurvePath[] {
  if (attributes?.lineExtent?.arrows === false) return []
  const line = outermostLine(geometry, view, attributes)
  if (!line) return []
  const stroke = (attributes?.thickness ?? 1) / (view.decorations?.pixelsPerAppPixel ?? 1)
  const size = decorationPixels(view.decorations, 'arrow', Math.max(7, stroke * 2 + 4)) / view.scale
  return [line.a, line.b].map((tip, index) => {
    const sign = index === 0 ? 1 : -1
    const dx = line.along.x * size * sign, dy = line.along.y * size * sign
    return { kind: 'polyline', points: [
      { x: tip.x + dx - dy * 0.45, y: tip.y + dy + dx * 0.45 }, tip,
      { x: tip.x + dx + dy * 0.45, y: tip.y + dy - dx * 0.45 },
    ] }
  })
}
