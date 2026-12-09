/* Shared CSS-pixel resize affordances for images and the export clipping frame. */
import type { ScreenPoint, ScreenRect } from '../view'

export const resizeHandleSize = 8
export const resizeHitRadius = 9
const resizeColor = '#426b9b'
const resizeCursors = ['horizontal', 'nwse', 'vertical', 'nesw'] as const

interface ResizeHandle extends ScreenPoint { sides: (keyof ScreenRect)[] }

export function rectangleHandles(rect: ScreenRect): ResizeHandle[] {
  const { left, right, top, bottom } = rect
  const middleX = (left + right) / 2, middleY = (top + bottom) / 2
  return [
    { x: left, y: top, sides: ['left', 'top'] },
    { x: left, y: middleY, sides: ['left'] },
    { x: left, y: bottom, sides: ['left', 'bottom'] },
    { x: middleX, y: top, sides: ['top'] },
    { x: middleX, y: bottom, sides: ['bottom'] },
    { x: right, y: top, sides: ['right', 'top'] },
    { x: right, y: middleY, sides: ['right'] },
    { x: right, y: bottom, sides: ['right', 'bottom'] },
  ]
}

export function hitResizeHandle(pointer: ScreenPoint, handle: ScreenPoint): boolean {
  return Math.abs(pointer.x - handle.x) <= resizeHitRadius && Math.abs(pointer.y - handle.y) <= resizeHitRadius
}

export function resizeCursor(sides: readonly (keyof ScreenRect)[], rotation = 0): typeof resizeCursors[number] | undefined {
  if (!sides.length) return
  const horizontal = sides.includes('left') || sides.includes('right')
  const vertical = sides.includes('top') || sides.includes('bottom')
  const angle = horizontal && vertical ? (sides.includes('left') === sides.includes('top') ? Math.PI / 4 : -Math.PI / 4) :
    horizontal ? 0 : Math.PI / 2
  const direction = Math.round((angle - rotation) / (Math.PI / 4))
  return resizeCursors[(direction % 4 + 4) % 4]
}

export function drawResizeFrame(ctx: CanvasRenderingContext2D, rect: ScreenRect, handles: readonly ScreenPoint[], dashed = false) {
  ctx.save()
  ctx.strokeStyle = resizeColor
  ctx.lineWidth = 1.5
  ctx.setLineDash(dashed ? [6, 4] : [])
  ctx.strokeRect(rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top)
  ctx.setLineDash([])
  ctx.fillStyle = '#ffffff'
  for (const { x, y } of handles) {
    ctx.fillRect(x - resizeHandleSize / 2, y - resizeHandleSize / 2, resizeHandleSize, resizeHandleSize)
    ctx.strokeRect(x - resizeHandleSize / 2, y - resizeHandleSize / 2, resizeHandleSize, resizeHandleSize)
  }
  ctx.restore()
}
