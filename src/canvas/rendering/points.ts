/*
 * Shares point path construction between drawing and picking.
 * tracePoint() builds a circle with a CSS-pixel radius; drawPoint() fills the point
 * and adds a filled selection glow when requested.
 */
import { defaultAttributes, selectionColor, type ObjectAttributes } from '../../presentation/attributes'
import type { Point } from '../../geometry/types'
import { toScreen, type View } from '../view'
import { pointMarker } from '../../presentation/point-style'

export function tracePoint(ctx: CanvasRenderingContext2D, view: View, point: Point, radius: number) {
  const screen = toScreen(point, view)
  ctx.beginPath()
  ctx.arc(screen.x, screen.y, radius, 0, 2 * Math.PI)
}

export function drawPoint(ctx: CanvasRenderingContext2D, view: View, point: Point, selected: boolean, attributes: ObjectAttributes = defaultAttributes, highlighted = false, incidentWidth = 0, constructionColor?: string) {
  ctx.save()
  if (constructionColor) {
    tracePoint(ctx, view, point, Math.max(12, attributes.size / 2 + 8))
    ctx.fillStyle = `${constructionColor}40`
    ctx.fill()
    tracePoint(ctx, view, point, Math.max(12, attributes.size / 2 + 8))
    ctx.strokeStyle = constructionColor
    ctx.lineWidth = 2
    ctx.stroke()
  } else if (selected) {
    tracePoint(ctx, view, point, Math.max(12, attributes.size / 2 + 8))
    ctx.fillStyle = selectionColor(attributes.color)
    ctx.fill()
  } else if (highlighted) {
    tracePoint(ctx, view, point, attributes.size / 2 + 3)
    ctx.fillStyle = `${attributes.color}20`
    ctx.fill()
  }
  const marker = pointMarker(attributes, incidentWidth)
  if (marker.visible) {
    tracePoint(ctx, view, point, marker.radius)
    ctx.fillStyle = attributes.color
    ctx.fill()
    if (marker.innerRadius) {
      tracePoint(ctx, view, point, marker.innerRadius)
      ctx.fillStyle = '#ffffff'
      ctx.fill()
    }
  }
  ctx.restore()
}
