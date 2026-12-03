/* Fills the current Canvas path with solid color or clipped, screen-space patterns. */
import { hasFill, regionColor, type ObjectAttributes } from '../../presentation/attributes'
import type { View } from '../view'

export function fillPath(ctx: CanvasRenderingContext2D, view: View, attributes: ObjectAttributes, rule: CanvasFillRule = 'nonzero') {
  if (!hasFill(attributes)) return
  ctx.save()
  ctx.fillStyle = regionColor(attributes)
  ctx.globalAlpha = attributes.opacity
  if (!attributes.fillStyle || attributes.fillStyle === 'solid') ctx.fill(rule)
  else {
    ctx.clip(rule)
    ctx.beginPath()
    ctx.strokeStyle = regionColor(attributes)
    ctx.lineWidth = 1.5
    ctx.setLineDash([])
    if (attributes.fillStyle === 'dotted') {
      ctx.lineCap = 'round'
      ctx.lineWidth = 2.4
      ctx.setLineDash([0, 8])
      for (let y = 4; y < view.height; y += 8) {
        ctx.moveTo(4, y)
        ctx.lineTo(view.width, y)
      }
      ctx.stroke()
    } else {
      for (let x = -view.height; x < view.width; x += 8) {
        ctx.moveTo(x, view.height)
        ctx.lineTo(x + view.height, 0)
        if (attributes.fillStyle === 'crosshatched') {
          ctx.moveTo(x, 0)
          ctx.lineTo(x + view.height, view.height)
        }
      }
      ctx.stroke()
    }
  }
  ctx.restore()
  ctx.globalAlpha = 1
}
