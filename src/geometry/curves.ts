/*
 * Provides shared world-space paths for curve drawing and picking.
 * curvePaths() preserves circular arc bounds, delegates full conics to
 * conicPaths(), and clips lines into polylines.
 */
import { conicPaths } from './conics'
import { clipLine, restrictedBounds } from './lines'
import type { Bounds, CurvePath, Equation } from './types'
import { domainEndpoints, withinImage } from './inversion'
import { parameterizeEquation } from './parameterization'

// Drawing and hit-testing use the same visible world-space geometry.
export function curvePaths(equation: Equation, bounds: Bounds, tolerance: number): CurvePath[] {
  if (equation.image) return imagePaths(equation, bounds)
  if (equation.kind === 'conic') {
    return equation.arc ? [{ kind: 'arc', ...equation.arc }] : conicPaths(equation.conic, bounds, tolerance)
  }
  const segment = clipLine(equation.line, restrictedBounds(bounds, equation.inequality))
  return segment ? [{ kind: 'polyline', points: segment }] : []
}

function imagePaths(equation: Equation, bounds: Bounds): CurvePath[] {
  const ends = domainEndpoints(equation)
  if (equation.kind === 'line') {
    const clipped = clipLine(equation.line, bounds)
    if (!clipped) return []
    const [a, b] = clipped, dx = b.x - a.x, dy = b.y - a.y, norm = dx * dx + dy * dy
    const levels = [0, 1, ...ends.map(p => ((p.x - a.x) * dx + (p.y - a.y) * dy) / norm).filter(t => t > 0 && t < 1)].sort((a, b) => a - b)
    const at = (t: number) => ({ x: a.x + t * dx, y: a.y + t * dy })
    return levels.slice(1).flatMap((end, index) => withinImage(equation, at((end + levels[index]) / 2)) ?
      [{ kind: 'polyline' as const, points: [at(levels[index]), at(end)] }] : [])
  }
  const frame = parameterizeEquation(equation)
  if (frame.kind !== 'conic' || frame.eccentricity) return []
  if (!frame.l) return withinImage(equation, frame.focus) ? [{ kind: 'point', point: frame.focus }] : []
  const center = frame.focus, radius = frame.l, tau = 2 * Math.PI
  const angles = [0, tau, ...ends.map(p => (Math.atan2(p.y - center.y, p.x - center.x) + tau) % tau)].sort((a, b) => a - b)
  return angles.slice(1).flatMap((end, index) => {
    const start = angles[index], middle = (start + end) / 2
    return end > start && withinImage(equation, { x: center.x + radius * Math.cos(middle), y: center.y + radius * Math.sin(middle) }) ?
      [{ kind: 'arc' as const, center, radius, start, sweep: end - start }] : []
  })
}
