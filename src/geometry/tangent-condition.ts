/* Finite tangency tests. Lines and circles retain smooth residuals for solving;
 * other conics compare the two contacts of their common tangent lines. Shared
 * components, singleton points, empty curves, and asymptotes are not tangencies. */
import { coincidentArcPoints, sameCircle, withinArc } from './arcs'
import { circleFrame } from './circles'
import { commonTangentLines } from './common-tangents'
import { components } from './intersections'
import { withinRange } from './lines'
import { polePoint } from './polarity'
import { polarPoint } from './polar-conics'
import type { Curve, Equation, Point, PolarConic } from './types'

function inBounds(curve: Curve, point: Point): boolean {
  return curve.equation.kind === 'line' ? withinRange(point, curve.equation.inequality) : withinArc(point, curve.equation.arc)
}

function lineTangency(line: Extract<Equation, { kind: 'line' }>, conic: Curve, frame: PolarConic): number {
  if (!frame.l) return 1
  const { a, b, c } = line.line
  const norm = Math.hypot(a, b), nx = a / norm, ny = b / norm
  const u = nx * frame.u.x + ny * frame.u.y, v = nx * frame.v.x + ny * frame.v.y
  const offset = c / norm - nx * frame.focus.x - ny * frame.focus.y
  const scale = Math.max(Math.abs(offset), Math.abs(frame.l))
  const k = offset / scale, l = frame.l / scale
  const eScale = Math.max(1, frame.eccentricity)
  const x = l / eScale * u - frame.eccentricity / eScale * k
  const y = l / eScale * v, z = k / eScale
  // The dual conic: (l*n.U-e*k)^2 + (l*n.V)^2 = k^2.
  const magnitude = x * x + y * y + z * z
  if (!magnitude || !offset) return 1
  const contact = polarPoint(frame, Math.atan2(y / k, x / k))
  if (!contact || !withinRange(contact, line.inequality) || !inBounds(conic, contact)) return 1
  return (x * x + y * y - z * z) / magnitude
}

function circleTangency(first: Curve, second: Curve, a: PolarConic, b: PolarConic): number {
  const firstArc = first.equation.kind === 'conic' ? first.equation.arc : undefined
  const secondArc = second.equation.kind === 'conic' ? second.equation.arc : undefined
  if (firstArc && secondArc && sameCircle(firstArc, secondArc)) {
    return coincidentArcPoints(firstArc, secondArc)?.length ? 0 : 1
  }
  const dx = b.focus.x - a.focus.x, dy = b.focus.y - a.focus.y
  const distance = Math.hypot(dx, dy)
  if (!a.l || !b.l || !distance) return 1
  const scale = Math.max(distance, a.l, b.l)
  const external = distance / scale - a.l / scale - b.l / scale
  // Internal contact depends on the centers' separation, not the circle size.
  // Scaling by the radii would make distinct, nearly coincident circles look
  // arbitrarily tangent and attract numerical solves toward the excluded limit.
  const difference = Math.abs(a.l - b.l)
  const internal = (distance - difference) / Math.max(distance, difference)
  const externalContact = { x: a.focus.x + dx / distance * a.l, y: a.focus.y + dy / distance * a.l }
  const sign = a.l > b.l ? 1 : -1
  const internalContact = { x: a.focus.x + sign * dx / distance * a.l, y: a.focus.y + sign * dy / distance * a.l }
  const candidates = [
    inBounds(first, externalContact) && inBounds(second, externalContact) ? external : 1,
    inBounds(first, internalContact) && inBounds(second, internalContact) ? internal : 1,
  ]
  // Both contact types are roots. A smooth combination avoids a flat nearest-
  // branch residual (for example, incircles sharing an angle have a constant
  // relative internal gap), so corrections can still reach external contact.
  const magnitude = Math.hypot(...candidates)
  return magnitude ? candidates[0] * candidates[1] / magnitude : 0
}

export function tangentResidual(first: Curve, second: Curve): number {
  if (first.parameterization.kind === 'empty' || second.parameterization.kind === 'empty') return 1
  if (first.equation.kind === 'line' && second.parameterization.kind === 'conic') {
    return lineTangency(first.equation, second, second.parameterization)
  }
  if (second.equation.kind === 'line' && first.parameterization.kind === 'conic') {
    return lineTangency(second.equation, first, first.parameterization)
  }
  // A degenerate conic can contribute real supporting-line components, in
  // either argument order. Coincident line components are overlapping curves.
  if (first.parameterization.kind !== 'conic' || second.parameterization.kind !== 'conic') {
    const proper = first.parameterization.kind === 'conic' ? first : second
    const other = proper === first ? second : first
    const frame = proper.parameterization
    if (frame.kind !== 'conic' || !frame.l) return 1
    const residuals = components(other.equation).flatMap(part =>
      part.kind === 'line' ? [lineTangency(part, proper, frame)] : [])
    return residuals.reduce((best, value) => Math.abs(value) < Math.abs(best) ? value : best, 1)
  }
  const a = circleFrame(first), b = circleFrame(second)
  if (a && b) return circleTangency(first, second, a, b)
  if (first.equation.kind !== 'conic' || second.equation.kind !== 'conic') return 1
  const scale = Math.max(Math.abs(first.parameterization.l), Math.abs(second.parameterization.l))
  if (!scale) return 1
  let residual = 1
  for (const { contact, curve } of commonTangentLines(first, second) ?? []) {
    const other = polePoint(curve.equation.line, second.equation.conic)
    if (!other || !inBounds(first, contact) || !inBounds(second, other)) continue
    residual = Math.min(residual, Math.hypot(contact.x - other.x, contact.y - other.y) / scale)
  }
  return residual
}
