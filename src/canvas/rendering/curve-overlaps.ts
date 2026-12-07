/* Splits shared curve paths into stroke runs. Only coincident supports are grouped;
 * crossings and nearby curves retain ordinary drawing order and geometry. */
import type { CurvePath, Point } from '../../geometry/types'
import { defaultAttributes, lineDash, type ObjectAttributes } from '../../presentation/attributes'
import type { CurveOverlapStyle } from '../../settings/model'
import { toScreen, type View } from '../view'
import { strokeCurve } from './paths'
import type { DiagramObject } from './renderer'

interface Span { start: number; end: number; index: number }
interface Track {
  key: number[]
  kind: 'line' | 'circle' | 'conic'
  spans: Span[]
  path: (start: number, end: number) => CurvePath
  // One representative path avoids fringes from independently rounded paths.
  originals: { path: CurvePath; index: number }[]
}
export interface CurveStrokeRun {
  path: CurvePath
  indices: number[]
  sources?: readonly { path: CurvePath; index: number }[]
  caps?: { start: boolean; end: boolean }
  support?: CurvePath // One continuous path across connected, clipped stroke runs.
}

const tau = 2 * Math.PI
const mod = (angle: number) => ((angle % tau) + tau) % tau
const near = (a: number, b: number, tolerance: number) => Math.abs(a - b) <= tolerance

// Coefficients alone lose spatial resolution far from the origin. Check visible
// path witnesses too, so distinct translated conics cannot be mistaken for aliases.
function sameConicPath(a: CurvePath, b: CurvePath, tolerance: number): boolean {
  const witnesses = (path: CurvePath): Point[] => {
    if (path.kind === 'ellipse') return [path.center,
      { x: path.rx * Math.cos(path.angle), y: path.rx * Math.sin(path.angle) },
      { x: -path.ry * Math.sin(path.angle), y: path.ry * Math.cos(path.angle) }]
    if (path.kind === 'quadratic') return [path.start, path.control, path.end]
    if (path.kind === 'polyline') return [path.points[0], path.points[Math.floor(path.points.length / 2)], path.points.at(-1)!]
    if (path.kind === 'point') return [path.point]
    return []
  }
  if (a.kind !== b.kind) return false
  const first = witnesses(a), second = witnesses(b)
  return first.length === second.length && first.every((point, i) => Math.hypot(point.x - second[i].x, point.y - second[i].y) <= tolerance)
}

export function curveStrokeRuns(objects: readonly DiagramObject[], paths: readonly CurvePath[][], view: View): CurveStrokeRun[] {
  const tracks: Track[] = []
  const separate: CurveStrokeRun[] = []
  const tolerance = 1e-7 / view.scale
  function track(kind: Track['kind'], key: number[], path: Track['path'], conicPath?: CurvePath): Track {
    const existing = tracks.find(item => item.kind === kind && item.key.length === key.length &&
      item.key.every((value, i) => near(value, key[i], kind === 'conic' || kind === 'line' && i === 0 ? 1e-12 : tolerance)) &&
      (!conicPath || sameConicPath(item.originals[0].path, conicPath, 1e-5 / view.scale)))
    if (existing) return existing
    const added: Track = { kind, key, path, spans: [], originals: [] }
    tracks.push(added)
    return added
  }
  paths.forEach((curves, index) => curves.forEach((path, part) => {
    const geometry = objects[index].equation
    if (geometry.kind !== 'line' && geometry.kind !== 'conic') {
      separate.push({ path, indices: [index] })
      return
    }
    let item: Track
    let intervals: [number, number][]
    if (path.kind === 'polyline' && path.points.length === 2) {
      const [a, b] = path.points
      const length = Math.hypot(b.x - a.x, b.y - a.y)
      if (!length) { separate.push({ path, indices: [index] }); return }
      const sign = Math.abs(b.x - a.x) > length * 1e-12 ? Math.sign(b.x - a.x) : Math.sign(b.y - a.y)
      const dx = (b.x - a.x) / length * sign, dy = (b.y - a.y) / length * sign
      const offset = -dy * a.x + dx * a.y
      const at = (t: number): Point => ({ x: dx * t - dy * offset, y: dy * t + dx * offset })
      // Unit directions need an angular tolerance independent of zoom.
      const direction = Math.atan2(dy, dx)
      item = track('line', [direction, offset], (start, end) => ({ kind: 'polyline', points: [at(start), at(end)] }))
      const first = dx * a.x + dy * a.y, last = dx * b.x + dy * b.y
      intervals = [[Math.min(first, last), Math.max(first, last)]]
    } else if (path.kind === 'arc' || path.kind === 'ellipse' && near(path.rx, path.ry, tolerance)) {
      const { center } = path
      const radius = path.kind === 'arc' ? path.radius : path.rx
      item = track('circle', [center.x, center.y, radius], (start, end) => ({ kind: 'arc', center, radius, start, sweep: end - start }))
      if (path.kind === 'ellipse' || Math.abs(path.sweep) >= tau - 1e-12) intervals = [[0, tau]]
      else {
        const start = mod(path.sweep < 0 ? path.start + path.sweep : path.start)
        const end = start + Math.abs(path.sweep)
        intervals = end <= tau ? [[start, end]] : [[start, tau], [0, end - tau]]
      }
    } else if (geometry.kind === 'conic' && !geometry.arc && !geometry.image) {
      const q = geometry.conic
      const values = [q.a, q.b, q.c, q.d, q.e, q.f]
      const scale = Math.max(...values.map(Math.abs)) * Math.sign(values.find(value => value !== 0) ?? 1)
      if (!scale) { separate.push({ path, indices: [index] }); return }
      item = track('conic', [...values.map(value => value / scale), part], () => path, path)
      intervals = [[0, 1]]
    } else {
      separate.push({ path, indices: [index] })
      return
    }
    item.originals.push({ path, index })
    for (const [start, end] of intervals) if (end > start) item.spans.push({ start, end, index })
  }))
  for (const item of tracks) {
    const events = item.spans.flatMap(span => [{ at: span.start, index: span.index, delta: 1 }, { at: span.end, index: span.index, delta: -1 }])
      .sort((a, b) => a.at - b.at)
    const active = new Map<number, number>()
    const runs: CurveStrokeRun[] = []
    let overlaps = false
    for (let i = 0; i < events.length;) {
      const start = events[i].at
      do {
        const event = events[i++]
        const count = (active.get(event.index) ?? 0) + event.delta
        if (count) active.set(event.index, count)
        else active.delete(event.index)
      } while (i < events.length && events[i].at === start)
      if (!active.size || i === events.length) continue
      const end = events[i].at
      const indices = [...active.keys()].sort((a, b) => a - b)
      overlaps ||= indices.length > 1
      const before = start === 0 && item.kind === 'circle' ? tau : start
      const after = end === tau && item.kind === 'circle' ? 0 : end
      runs.push({ path: item.path(start, end), indices, sources: item.originals,
        caps: { start: !item.spans.some(span => span.start < before && span.end >= before),
          end: !item.spans.some(span => span.start <= after && span.end > after) } })
    }
    if (overlaps && item.kind === 'line') {
      let first = 0
      for (let i = 0; i < runs.length; i++) {
        const start = runs[first].path, end = runs[i].path, next = runs[i + 1]?.path
        if (start.kind !== 'polyline' || end.kind !== 'polyline') continue
        if (next?.kind === 'polyline' && end.points[1].x === next.points[0].x && end.points[1].y === next.points[0].y) continue
        const support: CurvePath = { kind: 'polyline', points: [start.points[0], end.points[1]] }
        for (let j = first; j <= i; j++) runs[j].support = support
        first = i + 1
      }
    }
    // Preserve original path direction and dash phase when nothing coincides.
    separate.push(...(overlaps ? runs : item.originals.map(({ path, index }) => ({ path, indices: [index] }))))
  }
  return separate.sort((a, b) => a.indices.at(-1)! - b.indices.at(-1)!)
}

// Repeated aliases of the same color must not keep widening or tinting the band.
function runColors(run: CurveStrokeRun, objects: readonly DiagramObject[]): (ObjectAttributes & { index: number })[] {
  const colors = new Map<string, ObjectAttributes & { index: number }>()
  for (const index of run.indices) {
    const attributes = objects[index].attributes ?? defaultAttributes
    const key = attributes.color.toLowerCase()
    const previous = colors.get(key)
    colors.set(key, { ...attributes, index, thickness: Math.max(previous?.thickness ?? 0, attributes.thickness) })
  }
  return [...colors.values()]
}

export function curveRunThickness(run: CurveStrokeRun, objects: readonly DiagramObject[]): number {
  return runColors(run, objects).reduce((sum, color) => sum + color.thickness, 0)
}

// Keep dashes anchored to each original curve even when an overlap splits it.
function strokeRun(ctx: CanvasRenderingContext2D, view: View, run: CurveStrokeRun, index: number, style?: ObjectAttributes['lineStyle']) {
  const original = run.sources?.find(source => source.index === index)?.path
  let path = run.support ?? run.path
  const phased = style === 'dashed' || style === 'dotted'
  ctx.lineDashOffset = phased && (path.kind === 'polyline' || path.kind === 'quadratic') ? (path.dashOffset ?? 0) * view.scale : 0
  if (phased && original?.kind === 'polyline' && path.kind === 'polyline' && original.points.length === 2 && path.points.length === 2) {
    const [a, b] = original.points, [p, q] = path.points
    const reverse = (b.x - a.x) * (q.x - p.x) + (b.y - a.y) * (q.y - p.y) < 0
    if (reverse) path = { ...path, points: [q, p] }
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    ctx.lineDashOffset = ((original.dashOffset ?? 0) + ((path.points[0].x - a.x) * (b.x - a.x) + (path.points[0].y - a.y) * (b.y - a.y)) / length) * view.scale
  } else if (phased && path.kind === 'arc' && (original?.kind === 'arc' || original?.kind === 'ellipse')) {
    const origin = original.kind === 'arc' ? original.start : original.angle
    const reverse = original.kind === 'ellipse' || original.sweep < 0
    if (reverse) path = { ...path, start: path.start + path.sweep, sweep: -path.sweep }
    ctx.lineDashOffset = mod(reverse ? origin - path.start : path.start - origin) * path.radius * view.scale
  }
  ctx.save()
  clipRunCaps(ctx, view, run)
  strokeCurve(ctx, view, path)
  ctx.restore()
}

// Split boundaries are cross-sections of one continuous stroke, not new round
// endpoints. Clip only those caps; the original endpoints and dash caps stay round.
function clipRunCaps(ctx: CanvasRenderingContext2D, view: View, run: CurveStrokeRun) {
  if (!run.caps || run.caps.start && run.caps.end) return
  const path = run.path, margin = ctx.lineWidth / 2 + 2
  // Adjacent antialiased clip edges otherwise leave a translucent hairline.
  // One backing-store pixel of overlap joins them without extending round caps.
  const seam = view.width / Math.max(1, ctx.canvas.width)
  if (path.kind === 'polyline' && path.points.length === 2) {
    const a = toScreen(path.points[0], view), b = toScreen(path.points[1], view)
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (!length) return
    const dx = (b.x - a.x) / length, dy = (b.y - a.y) / length
    const start = run.caps.start ? -margin : -seam, end = length + (run.caps.end ? margin : seam)
    ctx.beginPath()
    for (const [i, [along, across]] of [[start, -margin], [end, -margin], [end, margin], [start, margin]].entries()) {
      const x = a.x + along * dx - across * dy, y = a.y + along * dy + across * dx
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.closePath()
    ctx.clip()
  } else if (path.kind === 'arc') {
    const radius = path.radius * view.scale, center = toScreen(path.center, view)
    const extra = Math.asin(Math.min(1, margin / radius))
    const start = path.start - (run.caps.start ? extra : seam / radius)
    const end = path.start + path.sweep + (run.caps.end ? extra : seam / radius)
    if (end - start >= tau - 1e-12) return
    ctx.beginPath()
    ctx.moveTo(center.x, center.y)
    ctx.arc(center.x, center.y, radius + margin, -start - (view.rotation ?? 0), -end - (view.rotation ?? 0), true)
    ctx.closePath()
    ctx.clip()
  }
}

function bandGradient(ctx: CanvasRenderingContext2D, view: View, path: CurvePath, width: number): CanvasGradient | undefined {
  if (path.kind === 'polyline' && path.points.length === 2) {
    const a = toScreen(path.points[0], view), b = toScreen(path.points[1], view)
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (!length) return
    const x = -(b.y - a.y) * width / (2 * length), y = (b.x - a.x) * width / (2 * length)
    return ctx.createLinearGradient(a.x - x, a.y - y, a.x + x, a.y + y)
  }
  if (path.kind === 'arc' && path.radius * view.scale > width / 2) {
    const center = toScreen(path.center, view), radius = path.radius * view.scale
    return ctx.createRadialGradient(center.x, center.y, radius - width / 2, center.x, center.y, radius + width / 2)
  }
}

function drawBands(ctx: CanvasRenderingContext2D, view: View, run: CurveStrokeRun,
  colors: (ObjectAttributes & { index: number })[]): boolean {
  const width = colors.reduce((sum, color) => sum + color.thickness, 0)
  const gradient = bandGradient(ctx, view, run.path, width)
  if (!gradient) return false
  // A single painted silhouette prevents the lower colors' antialiasing from
  // leaking around an upper stroke. Hard stops divide it into adjacent color strips.
  const uniform = colors.every(color => !color.lineStyle || color.lineStyle === 'solid')
  for (const chosen of uniform ? [undefined] : colors) {
    const paint = chosen ? bandGradient(ctx, view, run.path, width)! : gradient
    let offset = 0
    for (const color of colors) {
      const value = !chosen || color === chosen ? color.color : '#00000000'
      paint.addColorStop(offset / width, value)
      offset += color.thickness
      paint.addColorStop(Math.min(1, offset / width), value)
    }
    const source = chosen ?? colors.at(-1)!
    ctx.strokeStyle = paint
    ctx.lineWidth = width
    ctx.setLineDash(lineDash(source))
    strokeRun(ctx, view, run, source.index, source.lineStyle)
  }
  return true
}

export function drawCurveStrokeRuns(ctx: CanvasRenderingContext2D, view: View, runs: readonly CurveStrokeRun[], objects: readonly DiagramObject[], style: CurveOverlapStyle) {
  for (const run of runs) {
    if (style === 'layered') {
      const index = run.indices.at(-1)!, attributes = objects[index].attributes ?? defaultAttributes
      ctx.strokeStyle = attributes.color
      ctx.lineWidth = attributes.thickness
      ctx.setLineDash(lineDash(attributes))
      strokeRun(ctx, view, run, index, attributes.lineStyle)
      continue
    }
    const colors = runColors(run, objects)
    if (style === 'bands' && colors.length > 1 && drawBands(ctx, view, run, colors)) continue
    if (style === 'blend' && colors.length > 1) {
      const channels = [1, 3, 5].map(start => Math.round(colors.reduce((sum, color) => sum + parseInt(color.color.slice(start, start + 2), 16), 0) / colors.length))
      ctx.strokeStyle = `#${channels.map(value => value.toString(16).padStart(2, '0')).join('')}`
      ctx.lineWidth = Math.max(...colors.map(color => color.thickness))
      ctx.setLineDash(lineDash(colors.at(-1)!))
      strokeRun(ctx, view, run, colors.at(-1)!.index, colors.at(-1)!.lineStyle)
    } else {
      let width = colors.reduce((sum, color) => sum + color.thickness, 0)
      for (const color of colors) {
        ctx.strokeStyle = color.color
        ctx.lineWidth = width
        ctx.setLineDash(lineDash(color))
        strokeRun(ctx, view, run, color.index, color.lineStyle)
        width -= color.thickness
      }
    }
  }
}
