/* Temporary, non-interactive degree annotations in CSS pixels. */
import { labelAnchor } from './labels'
import type { DiagramObject } from './renderer'
import type { View } from '../view'

export function drawDegreeBadges(ctx: CanvasRenderingContext2D, view: View, objects: readonly DiagramObject[]) {
  const annotated = objects.filter(object => object.degreeBadge !== undefined && !object.attributes?.hidden)
  if (!annotated.length) return
  ctx.save()
  ctx.font = '12px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 1
  ctx.setLineDash([])
  for (const object of annotated) {
    const geometry = object.equation
    if (geometry.kind !== 'point' && geometry.kind !== 'line' && geometry.kind !== 'conic') continue
    const anchor = labelAnchor(geometry, view)
    if (!anchor || !Number.isFinite(anchor.x) || !Number.isFinite(anchor.y) ||
      anchor.x < 0 || anchor.x > view.width || anchor.y < 0 || anchor.y > view.height) continue
    const text = object.degreeBadge!, width = Math.max(22, ctx.measureText(text).width + 10)
    const x = Math.max(width / 2 + 2, Math.min(view.width - width / 2 - 2, anchor.x - 16))
    const y = Math.max(12, Math.min(view.height - 12, anchor.y + 18))
    ctx.fillStyle = '#f5f3ff'
    ctx.strokeStyle = '#a79cda'
    ctx.fillRect(x - width / 2, y - 10, width, 20)
    ctx.strokeRect(x - width / 2, y - 10, width, 20)
    ctx.fillStyle = '#5146a4'
    ctx.fillText(text, x, y)
  }
  ctx.restore()
}
