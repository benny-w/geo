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
import type { ConditionResidual, Conic, Curve, Equation, Point, PolarConic } from './types'
import { conditionTolerance } from './conditions'

function conicContactDefect(first: Conic, second: Conic): number {
  const matrix = (q: Conic) => {
    const scale = Math.max(Math.abs(q.a), Math.abs(q.b), Math.abs(q.c)) || 1
    return [[q.a / scale, q.b / scale / 2, q.d / scale / 2],
      [q.b / scale / 2, q.c / scale, q.e / scale / 2], [q.d / scale / 2, q.e / scale / 2, q.f / scale]]
  }
  const a = matrix(first), b = matrix(second)
  const determinant = (t: number) => {
    const q = a.map((row, i) => row.map((v, j) => v + t * b[i][j]))
    return q[0][0] * (q[1][1] * q[2][2] - q[1][2] * q[2][1]) -
      q[0][1] * (q[1][0] * q[2][2] - q[1][2] * q[2][0]) +
      q[0][2] * (q[1][0] * q[2][1] - q[1][1] * q[2][0])
  }
  const d = determinant(0), plus = determinant(1), minus = determinant(-1)
  const leading = b[0][0] * (b[1][1] * b[2][2] - b[1][2] * b[2][1]) -
    b[0][1] * (b[1][0] * b[2][2] - b[1][2] * b[2][0]) + b[0][2] * (b[1][0] * b[2][1] - b[1][1] * b[2][0])
  const c = (plus - minus) / 2 - leading, quadratic = (plus + minus) / 2 - d
  const [x, y, z, w] = [leading, quadratic, c, d]
  // Repeated roots of det(Q1+t Q2) give a continuous contact defect even when
  // there are no real common tangents yet. Exact finite-contact testing remains
  // the acceptance gate, rejecting coincidences and contacts at infinity.
  const defect = 18 * x * y * z * w - 4 * y ** 3 * w + y * y * z * z - 4 * x * z ** 3 - 27 * x * x * w * w
  return Number.isFinite(defect) ? defect : 1
}

export function tangentCondition(first: Curve, second: Curve): ConditionResidual[] {
  const value = tangentResidual(first, second)
  const a = circleFrame(first), b = circleFrame(second)
  if (a && b && a.l && b.l) {
    const distance = Math.hypot(a.focus.x - b.focus.x, a.focus.y - b.focus.y)
    // Keep the smooth correction guide, but resolve contact on the smaller
    // circle too: shrinking onto the larger circle is not itself tangency.
    return [{ value, relation: 'equal' }, { value: value * Math.max(distance, a.l, b.l) / Math.min(a.l, b.l),
      relation: 'equal', validationOnly: true }]
  }
  if (first.equation.kind !== 'conic' || second.equation.kind !== 'conic' ||
    first.parameterization.kind !== 'conic' || second.parameterization.kind !== 'conic' ||
    a && b) return [{ value, relation: 'equal' }]
  const defect = conicContactDefect(first.equation.conic, second.equation.conic)
  // Near real contact, the contact separation squared resolves corrections that
  // polynomial-discriminant cancellation can otherwise round to zero too early.
  return [{ value: value < 0.1 ? Math.sign(defect || 1) * value * value : defect, relation: 'equal',
    discrete: true, satisfied: Math.abs(value) <= conditionTolerance }]
}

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
