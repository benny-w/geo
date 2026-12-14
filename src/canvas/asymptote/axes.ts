/* Shared printed axis geometry and labels for the preview and source generator. */
import type { Bounds, Point } from '../../geometry/types'
import { axisArrowSizeBp, type AsymptoteAxes, type AsymptoteSettings } from '../../presentation/asymptote'
import { toScreen, type View } from '../view'
import { measureLabelText } from '../rendering/label-text'
import { drawLabelRun, measureLatexLabel } from '../rendering/latex-label'

// World offsets are converted from print units by both Asymptote source modes.
export const axisMetrics = {
  maxIntervals: 400, tick: 2.5, numberGap: 6, labelInset: 10, xLabelLift: 14, yLabelGap: 8,
}

interface AxisLine { a: Point; b: Point; grid?: boolean; arrow?: boolean; tick?: boolean }
interface AxisLabel { point: Point; text: string; align: 'S' | 'W' }
export function axisLayout(bounds: Bounds, axes: AsymptoteAxes, unitSizeCm: number) {
  const lines: AxisLine[] = [], labels: AxisLabel[] = []
  const { origin: o } = axes
  const pt = 2.54 / 72 / unitSizeCm, tick = axisMetrics.tick * pt
  const values = (low: number, high: number, origin: number, step: number) => {
    // Bound the work even for a tiny interval or very large clipping rectangle.
    step *= Math.max(1, Math.ceil((high - low) / step / axisMetrics.maxIntervals))
    const values: number[] = []
    for (let i = Math.ceil((low - origin) / step); i <= Math.floor((high - origin) / step) && values.length <= axisMetrics.maxIntervals; i++) values.push(i * step)
    return values
  }
  const scale = (axes.scalePercent ?? 100) / 100
  const xs = values(bounds.left, bounds.right, o.x, axes.stepX * scale), ys = values(bounds.bottom, bounds.top, o.y, axes.stepY * scale)
  const horizontal = o.y >= bounds.bottom && o.y <= bounds.top, vertical = o.x >= bounds.left && o.x <= bounds.right
  if (axes.grid) {
    for (const x of xs) lines.push({ a: { x: x + o.x, y: bounds.bottom }, b: { x: x + o.x, y: bounds.top }, grid: true })
    for (const y of ys) lines.push({ a: { x: bounds.left, y: y + o.y }, b: { x: bounds.right, y: y + o.y }, grid: true })
  }
  if (horizontal) lines.push({ a: { x: bounds.left, y: o.y }, b: { x: bounds.right, y: o.y }, arrow: axes.style === 'arrows' })
  if (vertical) lines.push({ a: { x: o.x, y: bounds.bottom }, b: { x: o.x, y: bounds.top }, arrow: axes.style === 'arrows' })
  for (const [axis, values, visible] of [['x', xs, horizontal], ['y', ys, vertical]] as const) {
    if (!visible) continue
    for (const value of values) {
      const x = o.x + (axis === 'x' ? value : 0), y = o.y + (axis === 'y' ? value : 0)
      if (axes.ticks) lines.push({ a: { x: x - (axis === 'y' ? tick : 0), y: y - (axis === 'x' ? tick : 0) },
        b: { x: x + (axis === 'y' ? tick : 0), y: y + (axis === 'x' ? tick : 0) }, tick: true })
      if (axes.numbers && Math.abs(value) > 1e-12) labels.push({ text: String(Number((value / scale).toPrecision(5))),
        point: { x: x - (axis === 'y' ? axisMetrics.numberGap * pt : 0), y: y - (axis === 'x' ? axisMetrics.numberGap * pt : 0) }, align: axis === 'x' ? 'S' : 'W' })
    }
  }
  if (horizontal && axes.labelX) labels.push({ point: { x: bounds.right - axisMetrics.labelInset * pt, y: o.y + axisMetrics.xLabelLift * pt }, text: axes.labelX, align: 'S' })
  if (vertical && axes.labelY) labels.push({ point: { x: o.x - axisMetrics.yLabelGap * pt, y: bounds.top - axisMetrics.labelInset * pt }, text: axes.labelY, align: 'W' })
  return { lines, labels }
}

export function axisHit(point: Point, view: View, bounds: Bounds, axes?: AsymptoteAxes): ('x' | 'y')[] {
  if (!axes?.visible || point.x < bounds.left || point.x > bounds.right || point.y < bounds.bottom || point.y > bounds.top) return []
  const hits: ('x' | 'y')[] = []
  if (axes.origin.y >= bounds.bottom && axes.origin.y <= bounds.top && Math.abs(point.y - axes.origin.y) * view.scale < 7) hits.push('x')
  if (axes.origin.x >= bounds.left && axes.origin.x <= bounds.right && Math.abs(point.x - axes.origin.x) * view.scale < 7) hits.push('y')
  return hits
}

export function drawExportAxes(ctx: CanvasRenderingContext2D, view: View, bounds: Bounds, settings: AsymptoteSettings) {
  const { axes, unitSizeCm: unit } = settings
  if (!axes?.visible) return
  const { lines, labels } = axisLayout(bounds, axes, unit), px = view.scale * 2.54 / 72 / unit
  ctx.save()
  for (const line of lines) {
    const a = toScreen(line.a, view), b = toScreen(line.b, view)
    ctx.strokeStyle = line.grid ? '#dddddd' : '#555555'; ctx.fillStyle = '#555555'
    ctx.lineWidth = (line.grid ? 0.3 : 0.6) * px
    ctx.setLineDash(!line.grid && !line.tick && axes.style === 'dashed' ? [3 * px, 2 * px] : [])
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke()
    if (line.arrow) {
      const angle = Math.atan2(b.y - a.y, b.x - a.x)
      const length = axisArrowSizeBp(settings) * px
      ctx.beginPath(); ctx.moveTo(b.x, b.y)
      ctx.lineTo(b.x - length * Math.cos(angle - 0.4), b.y - length * Math.sin(angle - 0.4))
      ctx.lineTo(b.x - length * Math.cos(angle + 0.4), b.y - length * Math.sin(angle + 0.4)); ctx.closePath(); ctx.fill()
    }
  }
  ctx.fillStyle = '#555555'; ctx.textBaseline = 'alphabetic'
  for (const label of labels) {
    const text = /[$\\]/.test(label.text) ? label.text : `$${label.text}$`
    const size = axes.fontSizePt * px
    const measured = measureLatexLabel(ctx, text, size, true) ?? measureLabelText(ctx, text, size), p = toScreen(label.point, view)
    // Asymptote adds align*labelmargin(p) after aligning the measured text box.
    const margin = (0.28 * axes.fontSizePt + 0.3) * px
    const x = p.x - (label.align === 'S' ? measured.width / 2 : measured.width + margin)
    const y = p.y + (label.align === 'S' ? margin - measured.bounds.top : -(measured.bounds.top + measured.bounds.bottom) / 2)
    for (const run of measured.runs) drawLabelRun(ctx, run, x, y, false)
  }
  ctx.restore()
}
