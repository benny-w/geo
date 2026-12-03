/*
 * Defines the viewport and converts world coordinates to/from CSS pixels.
 * toScreen() maps world points to the canvas; toWorld() reverses that mapping;
 * visibleBounds() returns the viewport rectangle in world units.
 */
import type { Bounds, Point } from '../geometry/types'

// Scale is CSS pixels per world unit; center always stays in world units.
export interface View { center: Point; scale: number; width: number; height: number }
export type ViewState = Pick<View, 'center' | 'scale'>
export interface ScreenPoint { x: number; y: number }
export interface ScreenRect { left: number; top: number; right: number; bottom: number }

export function toScreen(point: Point, view: View): ScreenPoint {
  return {
    x: view.width / 2 + (point.x - view.center.x) * view.scale,
    y: view.height / 2 - (point.y - view.center.y) * view.scale,
  }
}

export function toWorld(point: ScreenPoint, view: View): Point {
  return {
    x: view.center.x + (point.x - view.width / 2) / view.scale,
    y: view.center.y - (point.y - view.height / 2) / view.scale,
  }
}

export function visibleBounds(view: View): Bounds {
  const halfWidth = view.width / (2 * view.scale)
  const halfHeight = view.height / (2 * view.scale)
  return {
    left: view.center.x - halfWidth, right: view.center.x + halfWidth,
    bottom: view.center.y - halfHeight, top: view.center.y + halfHeight,
  }
}

export function viewContainingPoints(points: readonly Point[], view: ViewState, width: number, height: number): ViewState {
  if (!points.length) return view
  const xs = points.map(p => p.x), ys = points.map(p => p.y)
  const left = Math.min(...xs), right = Math.max(...xs), bottom = Math.min(...ys), top = Math.max(...ys)
  const fit = Math.min(right > left ? Math.max(1, width - 80) / (right - left) : Infinity,
    top > bottom ? Math.max(1, height - 80) / (top - bottom) : Infinity)
  return {
    center: { x: left / 2 + right / 2, y: bottom / 2 + top / 2 },
    scale: Math.max(1e-6, Math.min(100_000, Number.isFinite(fit) ? fit : view.scale)),
  }
}
