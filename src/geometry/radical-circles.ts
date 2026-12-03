/* Equal-power lines and points for real circles, including zero-radius circles.
 * Use stored circle frames and local coordinates to avoid subtracting squared
 * world positions or nearly equal squared radii. */
import { intersectionPoints } from './intersections'
import { midpoint } from './points'
import type { LineCurve, Point, PolarConic } from './types'

export function radicalAxis(first: PolarConic, second: PolarConic): LineCurve | undefined {
  const dx = second.focus.x - first.focus.x, dy = second.focus.y - first.focus.y
  const distance = Math.hypot(dx, dy)
  if (!distance || !Number.isFinite(distance)) return undefined
  const a = dx / distance, b = dy / distance
  const middle = midpoint(first.focus, second.focus)
  const offset = (first.l - second.l) / distance * (first.l / 2 + second.l / 2)
  const origin = { x: middle.x + a * offset, y: middle.y + b * offset }
  const c = a * origin.x + b * origin.y
  if (![origin.x, origin.y, c].every(Number.isFinite)) return undefined
  return {
    equation: { kind: 'line', line: { a, b, c } },
    parameterization: { kind: 'line', origin, direction: { x: -b, y: a } },
  }
}

export function radicalCenter(first: PolarConic, second: PolarConic, third: PolarConic): Point | undefined {
  const local = [first, second, third].map(circle => ({ ...circle, focus: {
    x: circle.focus.x - first.focus.x, y: circle.focus.y - first.focus.y,
  } }))
  const a = radicalAxis(local[0], local[1]), b = radicalAxis(local[0], local[2])
  if (!a || !b) return undefined
  const found = intersectionPoints(a.equation, b.equation)?.[0]
  if (!found) return undefined
  const point = { x: first.focus.x + found.x, y: first.focus.y + found.y }
  return Number.isFinite(point.x) && Number.isFinite(point.y) ? point : undefined
}
