/* Crop overlay and edge gestures in the fitted export preview's CSS coordinates. */
import type { Bounds } from '../../geometry/types'
import type { ObjectDrag } from '../interaction'
import { toScreen, toWorld, type ScreenPoint, type View } from '../view'

type Side = keyof Bounds

function rectangle(bounds: Bounds, view: View) {
  const a = toScreen({ x: bounds.left, y: bounds.top }, view), b = toScreen({ x: bounds.right, y: bounds.bottom }, view)
  return { left: a.x, top: a.y, right: b.x, bottom: b.y }
}

export function cropSides(bounds: Bounds, view: View, point: ScreenPoint): Side[] {
  const rect = rectangle(bounds, view), sides: Side[] = [], distance = 7
  if (point.y >= rect.top - distance && point.y <= rect.bottom + distance) {
    for (const side of ['left', 'right'] as const) if (Math.abs(point.x - rect[side]) <= distance) sides.push(side)
  }
  if (point.x >= rect.left - distance && point.x <= rect.right + distance) {
    for (const side of ['top', 'bottom'] as const) if (Math.abs(point.y - rect[side]) <= distance) sides.push(side)
  }
  return sides
}

export function cropCursor(sides: readonly Side[]): string | undefined {
  if (sides.length === 2) return sides.includes('left') === sides.includes('top') ? 'nwse' : 'nesw'
  if (sides.length) return sides[0] === 'left' || sides[0] === 'right' ? 'horizontal' : 'vertical'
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
        const min = side === 'right' ? before.left + gap : side === 'top' ? before.bottom + gap : limits[side]
        const max = side === 'left' ? before.right - gap : side === 'bottom' ? before.top - gap : limits[side]
        next[side] = Math.max(min, Math.min(max, before[side] + delta))
      }
      change(next)
    },
    finish(cancelled) { if (cancelled) change(before) },
  }
}

export function drawCropBox(ctx: CanvasRenderingContext2D, view: View, bounds: Bounds) {
  const { left, right, top, bottom } = rectangle(bounds, view)
  ctx.save()
  ctx.fillStyle = '#34405455'
  ctx.fillRect(0, 0, view.width, top)
  ctx.fillRect(0, bottom, view.width, view.height - bottom)
  ctx.fillRect(0, top, left, bottom - top)
  ctx.fillRect(right, top, view.width - right, bottom - top)
  ctx.strokeStyle = '#426b9b'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4])
  ctx.strokeRect(left, top, right - left, bottom - top)
  ctx.setLineDash([]); ctx.fillStyle = '#ffffff'
  for (const x of [left, (left + right) / 2, right]) for (const y of [top, (top + bottom) / 2, bottom]) {
    if (x === (left + right) / 2 && y === (top + bottom) / 2) continue
    ctx.fillRect(x - 4, y - 4, 8, 8); ctx.strokeRect(x - 4, y - 4, 8, 8)
  }
  ctx.restore()
}
