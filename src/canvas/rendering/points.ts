/*
 * Shares point path construction between drawing and picking.
 * tracePoint() builds a circle with a CSS-pixel radius; drawPoint() fills the point
 * and adds a filled selection glow when requested.
 */
import { defaultAttributes, selectionColor, type ObjectAttributes } from '../../presentation/attributes'
import type { Point } from '../../geometry/types'
import { toScreen, type View } from '../view'
import { pointMarker } from '../../presentation/point-style'
import { infinityMarkerScreens, pointScreens } from './projective-points'
import { pointClass } from '../../geometry/projective'

export function tracePoint(ctx: CanvasRenderingContext2D, view: View, point: Point, radius: number) {
  ctx.beginPath()
  const screens=pointScreens(point,view)
  for (const screen of screens) { if(screens.length>1)ctx.moveTo(screen.x + radius,screen.y); ctx.arc(screen.x,screen.y,radius,0,2 * Math.PI) }
}

export function drawPoint(ctx: CanvasRenderingContext2D, view: View, point: Point, selected: boolean, attributes: ObjectAttributes = defaultAttributes, highlighted = false, incidentWidth = 0, constructionColors: readonly string[] = []) {
  if (point.cp && pointClass(point.cp) !== 'finite') {
    ctx.save(); ctx.setLineDash([]); ctx.strokeStyle = attributes.color; ctx.lineWidth = selected || highlighted ? 3 : 1.5
    for (const [first,middle,last] of infinityMarkerScreens(point,view)) {
      ctx.beginPath(); ctx.moveTo(first.x,first.y); ctx.lineTo(middle.x,middle.y); ctx.lineTo(last.x,last.y); ctx.stroke()
    }
    ctx.restore(); return
  }
  ctx.save()
  if (constructionColors.length) {
    const screen = toScreen(point, view)
    const angle = 2 * Math.PI / constructionColors.length
    const gap = constructionColors.length > 1 ? Math.min(0.16, angle / 4) : 0
    ctx.lineWidth = 1.5
    ctx.setLineDash([])
    constructionColors.forEach((color, index) => {
      const start = -Math.PI / 2 + index * angle
      ctx.beginPath()
      ctx.arc(screen.x, screen.y, attributes.size / 2 + 3, start + gap, start + angle - gap)
      ctx.strokeStyle = color
      ctx.stroke()
    })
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
