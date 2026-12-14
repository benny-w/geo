/*
 * Shares point path construction between drawing and picking.
 * tracePoint() builds a circle with a CSS-pixel radius; drawPoint() fills the point
 * and adds a filled selection glow when requested.
 */
import { defaultAttributes, selectionColor, type ObjectAttributes } from '../../presentation/attributes'
import type { Point } from '../../geometry/types'
import { toScreen, type View } from '../view'
import { incidentThickness, pointMarker } from '../../presentation/point-style'
import { infinityMarkerScreens, pointScreens } from './projective-points'
import { pointClass } from '../../geometry/projective'
import type { DiagramObject } from './renderer'

export function tracePoint(ctx: CanvasRenderingContext2D, view: View, point: Point, radius: number) {
  ctx.beginPath()
  const screens=pointScreens(point,view)
  for (const screen of screens) { if(screens.length>1)ctx.moveTo(screen.x + radius,screen.y); ctx.arc(screen.x,screen.y,radius,0,2 * Math.PI) }
}

const glowRadius = (size: number) => Math.max(12, size / 2 + 8)

export function drawPoints(ctx: CanvasRenderingContext2D, view: View, objects: readonly DiagramObject[], selected: ReadonlySet<number>, highlighted: ReadonlySet<number>) {
  const overlapping = new Map<number, number>()
  const points = objects.flatMap(({ equation, attributes = defaultAttributes, constructionColors }, index) => {
    if (equation.kind !== 'point') return []
    const { point } = equation
    const incidentWidth = attributes.pointStyle === 'adaptive' ? incidentThickness(point, objects) : 0
    const marker = pointMarker(attributes, incidentWidth)
    const [center, other] = selected.size ? pointScreens(point, view) : []
    return [{ point, attributes, constructionColors, index, incidentWidth, marker, center: other ? undefined : center }]
  })
  for (const item of points) {
    const { point, index, attributes, constructionColors, incidentWidth, marker, center } = item
    const isSelected = selected.has(index)
    let selectionRadius = 0
    if (isSelected && center && !constructionColors?.length) {
      for (const other of points) {
        if (other === item || !other.center || !other.marker.visible || other.attributes.hidden) continue
        const dx = center.x - other.center.x, dy = center.y - other.center.y
        const limit = marker.radius + other.marker.radius
        if (dx * dx + dy * dy >= limit * limit) continue
        selectionRadius = Math.max(selectionRadius, Math.hypot(dx, dy) + other.marker.radius + 6)
      }
      if (selectionRadius) {
        selectionRadius = Math.max(selectionRadius, glowRadius(attributes.size))
        overlapping.set(index, selectionRadius)
      }
    }
    drawPoint(ctx, view, point, isSelected, attributes, highlighted.has(index), incidentWidth, constructionColors, selectionRadius)
  }
  return overlapping
}

export function drawPoint(ctx: CanvasRenderingContext2D, view: View, point: Point, selected: boolean, attributes: ObjectAttributes = defaultAttributes, highlighted = false, incidentWidth = 0, constructionColors: readonly string[] = [], selectionRadius = 0) {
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
    tracePoint(ctx, view, point, selectionRadius || glowRadius(attributes.size))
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
