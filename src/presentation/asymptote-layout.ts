/* Printed frame dimensions are in centimeters; diagram centers remain in world units. */
import type { Bounds, Point } from '../geometry/types'
import type { AsymptoteSettings } from './asymptote'

export interface AsymptoteLayout {
  frame: Bounds
  center: Point
  paperScale?: number
  paperOffset?: Point
}

export function frameCenter(frame: Bounds): Point {
  return { x: (frame.left + frame.right) / 2, y: (frame.bottom + frame.top) / 2 }
}

export function diagramBounds(settings: AsymptoteSettings): Bounds {
  const { frame, center } = settings.layout!
  const x = (frame.right - frame.left) / (2 * settings.unitSizeCm), y = (frame.top - frame.bottom) / (2 * settings.unitSizeCm)
  return { left: center.x - x, right: center.x + x, bottom: center.y - y, top: center.y + y }
}
