/*
 * Draws coordinate axes and zoom-dependent tick labels.
 * drawAxes() sets styles and draws visible axes/ticks; tickSpacing() chooses readable
 * spacing; formatTick() removes numeric noise; drawHorizontalTicks() and
 * drawVerticalTicks() draw the corresponding ticks and labels.
 */
import { toScreen, visibleBounds, type View } from '../view'
import { strokeSegment } from './paths'

export function drawAxes(ctx: CanvasRenderingContext2D, view: View) {
  const bounds = visibleBounds(view)
  const origin = toScreen({ x: 0, y: 0 }, view)
  const step = tickSpacing(view.scale)

  ctx.save()
  ctx.strokeStyle = '#b7c1c7'
  ctx.lineWidth = 1
  ctx.font = '11px ui-monospace, monospace'
  ctx.fillStyle = '#76848c'
  strokeSegment(ctx, view, { x: bounds.left, y: 0 }, { x: bounds.right, y: 0 })
  strokeSegment(ctx, view, { x: 0, y: bounds.bottom }, { x: 0, y: bounds.top })

  if (bounds.bottom <= 0 && bounds.top >= 0) drawHorizontalTicks(ctx, view, origin.y, step)
  if (bounds.left <= 0 && bounds.right >= 0) drawVerticalTicks(ctx, view, origin.x, step)
  ctx.restore()
}

export function tickSpacing(scale: number): number {
  const roughStep = 80 / scale
  const power = 10 ** Math.floor(Math.log10(roughStep))
  return [1, 2, 5, 10].find(value => value * power >= roughStep)! * power
}

function formatTick(value: number): string {
  return String(Number(value.toPrecision(10)))
}

function drawHorizontalTicks(ctx: CanvasRenderingContext2D, view: View, axisY: number, step: number) {
  const bounds = visibleBounds(view)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  for (let i = Math.ceil(bounds.left / step); i <= Math.floor(bounds.right / step); i++) {
    const x = toScreen({ x: i * step, y: 0 }, view).x
    ctx.beginPath()
    ctx.moveTo(x, axisY - 4)
    ctx.lineTo(x, axisY + 4)
    ctx.stroke()
    if (i !== 0) ctx.fillText(formatTick(i * step), x, Math.min(view.height - 14, axisY + 9))
  }
}

function drawVerticalTicks(ctx: CanvasRenderingContext2D, view: View, axisX: number, step: number) {
  const bounds = visibleBounds(view)
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  for (let i = Math.ceil(bounds.bottom / step); i <= Math.floor(bounds.top / step); i++) {
    const y = toScreen({ x: 0, y: i * step }, view).y
    ctx.beginPath()
    ctx.moveTo(axisX - 4, y)
    ctx.lineTo(axisX + 4, y)
    ctx.stroke()
    if (i !== 0) ctx.fillText(formatTick(i * step), Math.max(32, axisX - 9), y)
  }
}
