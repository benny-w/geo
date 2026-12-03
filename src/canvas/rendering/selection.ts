/* Draws a screen-space selection rectangle independently of diagram geometry. */
import type { ScreenRect } from '../view'

export function drawSelectionBox(ctx: CanvasRenderingContext2D, rect: ScreenRect) {
  ctx.save()
  ctx.fillStyle = 'rgba(53, 101, 176, 0.08)'
  ctx.strokeStyle = '#3565b0'
  ctx.lineWidth = 1
  const width = rect.right - rect.left, height = rect.bottom - rect.top
  ctx.fillRect(rect.left, rect.top, width, height)
  ctx.strokeRect(rect.left, rect.top, width, height)
  ctx.restore()
}
