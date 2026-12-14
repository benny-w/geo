/*
 * Defines the viewport and converts world coordinates to/from CSS pixels.
 * toScreen() maps world points to the canvas; toWorld() reverses that mapping;
 * visibleBounds() returns the world bounding box of the rotated viewport.
 */
import type { Bounds, Point } from '../geometry/types'
import type { ExportDecorations } from '../presentation/asymptote'

// Scale is CSS pixels per world unit; center always stays in world units.
export interface View {
  center: Point; scale: number; width: number; height: number; rotation?: number
  decorations?: ExportDecorations
}
export type ViewState = Pick<View, 'center' | 'scale' | 'rotation'>
export interface ScreenPoint { x: number; y: number }
export interface ScreenRect { left: number; top: number; right: number; bottom: number }

// Positive rotation turns the diagram counterclockwise around the view center.
export function toScreen(point: Point, view: View): ScreenPoint {
  const cos = Math.cos(view.rotation ?? 0), sin = Math.sin(view.rotation ?? 0)
  const x = point.x - view.center.x, y = point.y - view.center.y
  return { x: view.width / 2 + (cos * x - sin * y) * view.scale,
    y: view.height / 2 - (sin * x + cos * y) * view.scale }
}

export function toWorld(point: ScreenPoint, view: View): Point {
  const cos = Math.cos(view.rotation ?? 0), sin = Math.sin(view.rotation ?? 0)
  const x = (point.x - view.width / 2) / view.scale, y = -(point.y - view.height / 2) / view.scale
  return { x: view.center.x + cos * x + sin * y, y: view.center.y - sin * x + cos * y }
}

export function visibleBounds(view: View): Bounds {
  const cos = Math.abs(Math.cos(view.rotation ?? 0)), sin = Math.abs(Math.sin(view.rotation ?? 0))
  const halfWidth = (cos * view.width + sin * view.height) / (2 * view.scale)
  const halfHeight = (sin * view.width + cos * view.height) / (2 * view.scale)
  return { left: view.center.x - halfWidth, right: view.center.x + halfWidth,
    bottom: view.center.y - halfHeight, top: view.center.y + halfHeight }
}

export function viewContainingPoints(points: readonly Point[], view: ViewState, width: number, height: number): ViewState {
  if (!points.length) return view
  const cos = Math.cos(view.rotation ?? 0), sin = Math.sin(view.rotation ?? 0)
  points = points.map(p => ({ x: cos * p.x - sin * p.y, y: sin * p.x + cos * p.y }))
  const xs = points.map(p => p.x), ys = points.map(p => p.y)
  const left = Math.min(...xs), right = Math.max(...xs), bottom = Math.min(...ys), top = Math.max(...ys)
  const fit = Math.min(right > left ? Math.max(1, width - 80) / (right - left) : Infinity,
    top > bottom ? Math.max(1, height - 80) / (top - bottom) : Infinity)
  return {
    ...view,
    center: { x: cos * (left / 2 + right / 2) + sin * (bottom / 2 + top / 2),
      y: -sin * (left / 2 + right / 2) + cos * (bottom / 2 + top / 2) },
    scale: Math.max(0.01, Math.min(100_000, Number.isFinite(fit) ? fit : view.scale)),
  }
}
