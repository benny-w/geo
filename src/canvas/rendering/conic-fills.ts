/* Shares focus-side conic fill paths between drawing and picking. */
import type { ConicFillPath } from '../../geometry/conic-fill'
import { inversionFillRegion } from '../../geometry/region-paths'
import { traceRegion } from './regions'
import { conicFillPaths } from '../../geometry/conic-fill'
import { defaultAttributes, hasFill } from '../../presentation/attributes'
import { toScreen, visibleBounds, type View } from '../view'
import { fillPath } from './fills'
import { traceCurve } from './paths'
import type { DiagramObject } from './renderer'

export function traceConicFill(ctx: CanvasRenderingContext2D, view: View, path: ConicFillPath) {
  traceCurve(ctx, view, path.boundary)
  for (const point of path.closing) {
    const screen = toScreen(point, view)
    ctx.lineTo(screen.x, screen.y)
  }
  ctx.closePath()
}

export function drawConicFills(ctx: CanvasRenderingContext2D, view: View, objects: readonly DiagramObject[]) {
  for (const object of objects) {
    const geometry = object.equation
    const attributes = object.attributes ?? defaultAttributes
    if (!hasFill(attributes)) continue
    if (geometry.kind === 'line' || geometry.kind === 'conic') {
      const region = inversionFillRegion(geometry)
      if (region) { traceRegion(ctx, view, region); fillPath(ctx, view, attributes, 'evenodd'); continue }
    }
    if (geometry.kind !== 'conic' || geometry.arc) continue
    for (const path of conicFillPaths(geometry.conic, visibleBounds(view), 0.35 / view.scale)) {
      traceConicFill(ctx, view, path)
      fillPath(ctx, view, attributes)
    }
  }
}
