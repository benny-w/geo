/*
 * circleWithRadius() constructs a circle from its center and radius.
 * circleThroughPoints() constructs a circle, a line for collinear points, or null
 * when any two points coincide. Coordinates are shifted and scaled for calculation.
 * circleFrame() recognizes real circles; isExternalTangent() classifies common
 * tangents by whether the centers lie on the same side of the line.
 * circleRadius() also tolerates roundoff from five-point circle fitting.
 */
import type { Curve, LineCurve, Point, PolarConic } from './types'
import { lineThroughPoints } from './lines'
import { centeredConic } from './polar-conics'

export function circleFrame(curve: Curve): PolarConic | undefined {
  const frame = curve.parameterization
  return curve.equation.kind === 'conic' && frame.kind === 'conic' && frame.eccentricity === 0 ? frame : undefined
}

export function circleRadius(curve: Curve): number | undefined {
  const frame = curve.parameterization
  if (curve.equation.kind !== 'conic' || frame.kind !== 'conic') return undefined
  const { a, b, c } = curve.equation.conic
  const magnitude = Math.max(Math.abs(a), Math.abs(b), Math.abs(c))
  // Five-point fitting can perturb an exactly circular quadratic matrix by roundoff.
  if (!magnitude || Math.abs(a / magnitude - c / magnitude) > 128 * Number.EPSILON ||
    Math.abs(b / magnitude) > 128 * Number.EPSILON) return undefined
  return Number.isFinite(frame.l) && frame.l >= 0 ? frame.l : undefined
}

export function isExternalTangent(line: LineCurve, first: PolarConic, second: PolarConic): boolean {
  const { a, b } = line.equation.line, origin = line.parameterization.origin
  const side = (circle: PolarConic) => Math.sign(
    a * (circle.focus.x - origin.x) + b * (circle.focus.y - origin.y))
  // Compare signs rather than multiplying distances, preserving tiny circles.
  return side(first) === side(second)
}

export function circleWithRadius(center: Point, radius: number): Curve {
  return { equation: { kind: 'conic', conic: {
    a: 1, b: 0, c: 1, d: -2 * center.x, e: -2 * center.y,
    f: center.x * center.x + center.y * center.y - radius * radius,
  } }, parameterization: centeredConic(center, { x: radius, y: 0 }, { x: 0, y: radius }) }
}

export function circleThroughPoints(first: Point, second: Point, third: Point): Curve | null {
  if ((first.x === second.x && first.y === second.y) ||
      (first.x === third.x && first.y === third.y) ||
      (second.x === third.x && second.y === third.y)) return null

  const dx = second.x - first.x
  const dy = second.y - first.y
  const ex = third.x - first.x
  const ey = third.y - first.y
  const scale = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(ex), Math.abs(ey))
  const ux = dx / scale
  const uy = dy / scale
  const vx = ex / scale
  const vy = ey / scale
  const cross = ux * vy - uy * vx
  if (cross === 0) return {
    equation: { kind: 'line', line: lineThroughPoints(first, second)! },
    parameterization: { kind: 'line', origin: first, direction: { x: dx, y: dy } },
  }

  // In coordinates relative to the first point: cross*(x²+y²) + d*x + e*y = 0.
  // Keep this implicit form to avoid dividing by a small determinant.
  const uSquared = ux * ux + uy * uy
  const vSquared = vx * vx + vy * vy
  const localD = scale * (uy * vSquared - vy * uSquared)
  const localE = scale * (vx * uSquared - ux * vSquared)
  const d = localD - 2 * cross * first.x
  const e = localE - 2 * cross * first.y
  const f = cross * (first.x * first.x + first.y * first.y) - localD * first.x - localE * first.y
  const magnitude = Math.max(Math.abs(cross), Math.abs(d), Math.abs(e), Math.abs(f))
  const center = { x: first.x - localD / (2 * cross), y: first.y - localE / (2 * cross) }
  const radius = Math.hypot(localD, localE) / (2 * Math.abs(cross))
  return { equation: { kind: 'conic', conic: {
    a: cross / magnitude, b: 0, c: cross / magnitude,
    d: d / magnitude, e: e / magnitude, f: f / magnitude,
  } }, parameterization: centeredConic(center, { x: radius, y: 0 }, { x: 0, y: radius }) }
}
