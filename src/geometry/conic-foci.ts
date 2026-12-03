/* Extracts distinct foci from a conic's retained focus-angle frame. */
import type { Curve, Point } from './types'

export function conicFoci(curve: Curve): readonly Point[] {
  const frame = curve.parameterization
  if (curve.equation.kind !== 'conic' || frame.kind !== 'conic') return []
  if (!frame.eccentricity || !frame.oneMinusE) return [{ ...frame.focus }]
  // The center is F - le/((1-e)(1+e)) U. Retaining 1-e avoids
  // cancellation for conics whose eccentricity rounds to one.
  const offset = -2 * (frame.l / frame.oneMinusE) * (frame.eccentricity / (1 + frame.eccentricity))
  return [{ ...frame.focus }, {
    x: frame.focus.x + offset * frame.u.x,
    y: frame.focus.y + offset * frame.u.y,
  }]
}
