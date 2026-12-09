/* Crop overlay and edge gestures in the fitted export preview's CSS coordinates. */
import type { Bounds } from '../../geometry/types'
import type { ObjectDrag } from '../interaction'
import { toScreen, toWorld, type ScreenPoint, type View } from '../view'
import { drawResizeFrame, hitResizeHandle, rectangleHandles, resizeHitRadius } from '../rendering/resize-handles'
export { resizeCursor as cropCursor } from '../rendering/resize-handles'

type Side = keyof Bounds

export function cropRectangle(bounds: Bounds, view: View) {
  const a = toScreen({ x: bounds.left, y: bounds.top }, view), b = toScreen({ x: bounds.right, y: bounds.bottom }, view)
  return { left: a.x, top: a.y, right: b.x, bottom: b.y }
}

export function cropSides(bounds: Bounds, view: View, point: ScreenPoint): Side[] {
  return rectangleHandles(cropRectangle(bounds, view)).find(handle => hitResizeHandle(point, handle))?.sides ?? []
}

export function cropEdge(bounds: Bounds, view: View, point: ScreenPoint): boolean {
  const r = cropRectangle(bounds, view), d = resizeHitRadius
  return point.x >= r.left - d && point.x <= r.right + d && point.y >= r.top - d && point.y <= r.bottom + d &&
    (Math.min(Math.abs(point.x - r.left), Math.abs(point.x - r.right), Math.abs(point.y - r.top), Math.abs(point.y - r.bottom)) <= d)
}

export function startCropDrag(bounds: Bounds, limits: Bounds, view: View, pointer: ScreenPoint, change: (bounds: Bounds) => void): ObjectDrag | undefined {
  const sides = cropSides(bounds, view, pointer)
  if (!sides.length) return
  const before = { ...bounds }, start = toWorld(pointer, view)
  return {
    move(pointer) {
      const position = toWorld(pointer, view), next = { ...before }
      for (const side of sides) {
        const horizontal = side === 'left' || side === 'right'
        const gap = Math.min(20 / view.scale, horizontal ? before.right - before.left : before.top - before.bottom)
        const delta = horizontal ? position.x - start.x : position.y - start.y
        const low = horizontal ? 'left' : 'bottom', high = horizontal ? 'right' : 'top'
        const center = (before[low] + before[high]) / 2
        const positive = side === high
        const min = positive ? center + gap / 2 : Math.max(limits[low], 2 * center - limits[high])
        const max = positive ? Math.min(limits[high], 2 * center - limits[low]) : center - gap / 2
        next[side] = Math.max(min, Math.min(max, before[side] + delta))
        next[positive ? low : high] = 2 * center - next[side]
      }
      change(next)
    },
    finish(cancelled) { if (cancelled) change(before) },
  }
}

export function drawCropBox(ctx: CanvasRenderingContext2D, view: View, bounds: Bounds) {
  const rect = cropRectangle(bounds, view), { left, right, top, bottom } = rect
  ctx.save()
  ctx.fillStyle = '#34405420'
  ctx.fillRect(0, 0, view.width, top)
  ctx.fillRect(0, bottom, view.width, view.height - bottom)
  ctx.fillRect(0, top, left, bottom - top)
  ctx.fillRect(right, top, view.width - right, bottom - top)
  ctx.restore()
  drawResizeFrame(ctx, rect, rectangleHandles(rect), true)
}
