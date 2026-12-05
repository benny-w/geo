/* Shares closed polygon paths between even-odd filling and interior picking. */
import type { Region } from '../../geometry/types'
import { defaultAttributes, selectionColor } from '../../presentation/attributes'
import { regionBoundaries, regionFillPaths } from '../../geometry/region-paths'
import { curvePaths } from '../../geometry/curves'
import { visibleBounds } from '../view'
import { traceCurve } from './paths'
import { toScreen, type View } from '../view'
import type { DiagramObject } from './renderer'
import { fillPath } from './fills'

export function traceRegion(ctx: CanvasRenderingContext2D, view: View, region: Region) {
  ctx.beginPath()
  if (region.image) {
    // One path keeps patterned fills continuous across the subpixel spans.
    for (const path of regionFillPaths(region, visibleBounds(view), 0.5 / view.scale)) {
      if (path.kind !== 'polyline') continue
      path.points.forEach((p, i) => { const s = toScreen(p, view); if (i) ctx.lineTo(s.x, s.y); else ctx.moveTo(s.x, s.y) })
      ctx.closePath()
    }
    return
  }
  region.points.forEach((point, index) => {
    const p = toScreen(point, view)
    if (index === 0) ctx.moveTo(p.x, p.y)
    else ctx.lineTo(p.x, p.y)
  })
  ctx.closePath()
}

export function drawRegions(ctx: CanvasRenderingContext2D, view: View, objects: DiagramObject[], selected: ReadonlySet<number>) {
  ctx.save()
  ctx.lineJoin = 'round'
  objects.forEach((object, index) => {
    if (object.equation.kind !== 'region') return
    const attributes = object.attributes ?? defaultAttributes
    traceRegion(ctx, view, object.equation)
    fillPath(ctx, view, attributes, 'evenodd')
    if (object.regionOutline !== false) {
      // Unshaded standalone regions still need a visible boundary.
      traceRegion(ctx, view, object.equation)
      ctx.strokeStyle = attributes.color
      ctx.lineWidth = attributes.thickness
      ctx.setLineDash([])
      if (object.equation.image) strokeBoundary(ctx, view, object.equation)
      else ctx.stroke()
    }
    const color = object.constructionColors?.[0]
    if (color || selected.has(index)) {
      // Stripe filling replaces the current path; highlight only the region boundary.
      traceRegion(ctx, view, object.equation)
      ctx.strokeStyle = color ? `${color}40` : selectionColor(attributes.color)
      ctx.lineWidth = color ? attributes.thickness + 3 : 10
      if (object.equation.image) strokeBoundary(ctx, view, object.equation)
      else ctx.stroke()
    }
  })
  ctx.restore()
}

function strokeBoundary(ctx: CanvasRenderingContext2D, view: View, region: Region) {
  for (const edge of regionBoundaries(region)) for (const path of curvePaths(edge, visibleBounds(view), 0.35 / view.scale)) {
    traceCurve(ctx, view, path)
    ctx.stroke()
  }
}
