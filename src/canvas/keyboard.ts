/* Spatial keyboard controls use CSS pixels, with Shift for fine adjustment. */
import type { Point } from '../geometry/types'
import type { ScreenPoint, View } from './view'
import { homogeneous, pointClass, projectivePoint, realCoordinates } from '../geometry/projective'

export function keyboardDelta(key: string, fine = false): ScreenPoint | undefined {
  const step = fine ? 1 : 10
  switch (key) {
    case 'ArrowLeft': return { x: -step, y: 0 }
    case 'ArrowRight': return { x: step, y: 0 }
    case 'ArrowUp': return { x: 0, y: -step }
    case 'ArrowDown': return { x: 0, y: step }
  }
}

export function nudgeWorldPoint(point: Point, view: Pick<View, 'scale' | 'rotation'>, delta: ScreenPoint): Point {
  const cos = Math.cos(view.rotation ?? 0), sin = Math.sin(view.rotation ?? 0)
  if(point.cp && pointClass(point.cp)==='infinite') {
    const [x,y]=realCoordinates(point.cp)!
    return projectivePoint(homogeneous(x+(cos*delta.x-sin*delta.y)/600,y-(sin*delta.x+cos*delta.y)/600,0))
  }
  return { x: point.x + (cos * delta.x - sin * delta.y) / view.scale,
    y: point.y - (sin * delta.x + cos * delta.y) / view.scale }
}
