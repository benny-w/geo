/* Signed geometric tests shared by predicate values and restriction searches. */
import type { ConditionResidual, Curve, Line, Point } from './types'
import { centeredRhs, hasParabolicTerm, reduceConic, toLocal } from './conic-analysis'
import { closestPoint } from './projection'
import { closestArcPoint } from './arcs'
import { conicFocusContains } from './conic-fill'

export const conditionTolerance = 2e-8
export const restrictionPrecision = 1e-12
const acceptanceTolerance = (residuals: readonly ConditionResidual[], tolerance: number) =>
  residuals.some(row => row.strict) ? Math.min(tolerance, 1e-10) : tolerance

export function conditionSatisfaction(residuals: readonly ConditionResidual[]): number {
  if (!residuals.length || residuals.some(row => !Number.isFinite(row.value))) return 0
  if (residuals.some(row => row.discrete && row.satisfied === false)) return 0
  const error = Math.max(...residuals.map(({ value, relation, discrete, satisfied }) =>
    discrete && satisfied ? 0 : relation === 'equal' ? Math.abs(value) : Math.max(0, value)))
  const tolerance = acceptanceTolerance(residuals, conditionTolerance)
  if (!Number.isFinite(error) || error >= tolerance) return 0
  // Reserve 100% for an exact residual, including an inequality's feasible interior.
  return error === 0 ? 100 : Math.min(100 - Number.EPSILON * 100, 100 * (1 - error / tolerance))
}

export function coincidentPoints(a: Point, b: Point): ConditionResidual[] {
  const roundoff = 32 * Number.EPSILON * Math.max(Math.abs(a.x), Math.abs(a.y), Math.abs(b.x), Math.abs(b.y))
  const scale = 1 + roundoff / conditionTolerance
  const x = (a.x - b.x) / scale, y = (a.y - b.y) / scale
  // The norm preserves the radial truth tolerance, but its cusp at coincidence
  // must not add an artificial normal to the smooth coordinate equations.
  return [
    ...[x, y].map(value => ({ value, relation: 'equal' as const, normalization: scale })),
    { value: Math.hypot(x, y), relation: 'equal', normalization: scale, validationOnly: true },
  ]
}

// Separating-axis test on two closed segments. Signed gaps remain continuous
// while the segments move, so the predicate is also useful inside restrictions.
export function intersectingSegments(a: Point, b: Point, c: Point, d: Point): ConditionResidual[] {
  const scale = Math.max(Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(d.x - c.x, d.y - c.y)) || 1
  const axes = [{ x: 1, y: 0 }, { x: 0, y: 1 },
    { x: -(b.y - a.y), y: b.x - a.x }, { x: -(d.y - c.y), y: d.x - c.x }]
  return axes.filter(axis => Math.hypot(axis.x, axis.y) > 0).map(axis => {
    const length = Math.hypot(axis.x, axis.y)
    const project = (p: Point) => (p.x - a.x) * (axis.x / length) + (p.y - a.y) * (axis.y / length)
    const first = [0, project(b)], second = [project(c), project(d)]
    const gap = Math.max(Math.min(...first) - Math.max(...second), Math.min(...second) - Math.max(...first))
    return { value: gap / scale, relation: 'lessEqual', normalization: scale }
  })
}

export function conditionsHold(residuals: readonly ConditionResidual[], tolerance = conditionTolerance): boolean {
  tolerance = acceptanceTolerance(residuals, tolerance)
  return residuals.length > 0 && residuals.every(({ value, relation, discrete, satisfied }) =>
    Number.isFinite(value) && (discrete && satisfied !== undefined ? satisfied :
      (relation === 'equal' ? Math.abs(value) : value) <= tolerance))
}

export function distinctResiduals(points: readonly Point[], sensitivity = 0): ConditionResidual[] {
  const tolerance = 2 * 10 ** (sensitivity - 8)
  return points.flatMap((a, i) => points.slice(0, i).map(b => {
    const roundoff = 32 * Number.EPSILON * Math.max(Math.abs(a.x), Math.abs(a.y), Math.abs(b.x), Math.abs(b.y))
    const distance = Math.hypot(a.x - b.x, a.y - b.y), margin = tolerance + roundoff
    const scale = Math.max(1, distance, margin)
    return { value: Number.isFinite(margin) ? (2 * (margin / scale) - distance / scale) : 1,
      complement: Number.isFinite(margin) ? distance / scale - 0.5 * (margin / scale) : -1,
      relation: 'lessEqual' as const, satisfied: distance > margin, discrete: true as const, strict: true as const }
  }))
}

export function distinctPoints(points: readonly Point[], sensitivity = 0): boolean {
  // Each sensitivity unit widens the coincidence distance tenfold. Shift the
  // exponent before taking the power so large finite settings do not overflow early.
  const tolerance = 2 * 10 ** (sensitivity - 8)
  for (let i = 1; i < points.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = points[i], b = points[j]
      // Independent solves of the same root need not have identical last bits.
      // Keep the distance tolerance local to each pair. Only the roundoff
      // allowance grows with coordinate magnitude.
      const roundoff = 32 * Number.EPSILON * Math.max(Math.abs(a.x), Math.abs(a.y), Math.abs(b.x), Math.abs(b.y))
      if (Math.hypot(a.x - b.x, a.y - b.y) <= tolerance + roundoff) return false
    }
  }
  return true
}

export function collinear(a: Point, b: Point, c: Point): number {
  const x = b.x - a.x, y = b.y - a.y, u = c.x - a.x, v = c.y - a.y
  const scale = Math.max(Math.hypot(x, y), Math.hypot(u, v)) || 1
  return (x / scale) * (v / scale) - (y / scale) * (u / scale)
}

// Divide out the repeated-point and collinear factors that attract determinant
// solves to triangle vertices. A separate truth gate excludes the singular limit.
export function cyclic(points: readonly Point[]): ConditionResidual[] {
  let base = 3, closest = Infinity
  for (const [i, a] of points.entries()) for (let j = i + 1; j < points.length; j++) {
    const distance = Math.hypot(a.x - points[j].x, a.y - points[j].y)
    if (distance < closest) { closest = distance; base = j }
  }
  const d = points[base], ordered = [...points.filter((_, i) => i !== base), d]
  const scale = Math.max(...points.map(p => Math.hypot(p.x - d.x, p.y - d.y)))
  const local = ordered.map(p => ({ x: (p.x - d.x) / (scale || 1), y: (p.y - d.y) / (scale || 1) }))
  const area = (a: Point, b: Point) => a.x * b.y - a.y * b.x
  const [a, b, c] = local
  const spread = Math.max(Math.abs(area(a, b)), Math.abs(area(b, c)), Math.abs(area(c, a)),
    Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)))
  const separation = Math.min(...local.flatMap((p, i) => local.slice(0, i).map(q => Math.hypot(p.x - q.x, p.y - q.y))))
  const determinant = (a.x * a.x + a.y * a.y) * area(b, c) -
    (b.x * b.x + b.y * b.y) * area(a, c) + (c.x * c.x + c.y * c.y) * area(a, b)
  const divisor = separation * spread
  return [
    { value: divisor ? (base % 2 ? 1 : -1) * determinant / divisor : 0,
      relation: 'equal', normalization: scale || 1, power: 1 },
    { value: 1e-6 - separation, complement: separation - 1e-8, relation: 'lessEqual', discrete: true, strict: true, satisfied: separation > 2e-8 },
    { value: 1e-6 - spread, complement: spread - 5e-13, relation: 'lessEqual', discrete: true, satisfied: spread > 1e-12 },
  ]
}

export function negateResiduals(rows: readonly ConditionResidual[]): ConditionResidual[] {
  const satisfied = !rows.every(row => row.satisfied ?? conditionsHold([row]))
  // Not(all clauses) is a union of their complements. Its nearest boundary is
  // the minimum complement residual, preserving useful gradients on both sides.
  const value = Math.min(...rows.map(row => row.complement ?? (row.relation === 'equal' ?
    2 * conditionTolerance - Math.abs(row.value) : 2 * conditionTolerance - row.value)))
  const complement = Math.max(...rows.map(row => row.relation === 'equal' ? Math.abs(row.value) : row.value))
  return [{ value, complement, relation: 'lessEqual', discrete: true, satisfied,
    ...(rows.some(row => row.strict) ? { strict: true as const } : {}) }]
}

export function concurrent(lines: readonly Line[]): ConditionResidual {
  const normalized = lines.map(({ a, b, c }) => {
    const length = Math.hypot(a, b)
    return { a: a / length, b: b / length, c: c / length }
  })
  const first = normalized[0]
  const origin = { x: first.a * first.c, y: first.b * first.c }
  const local = normalized.map(line => ({ ...line, c: line.c - line.a * origin.x - line.b * origin.y }))
  const [a, b, c] = local
  const cross = (a: Line, b: Line) => a.a * b.b - a.b * b.a
  const scale = Math.max(1, ...local.map(line => Math.abs(line.c)))
  const spread = Math.max(Math.abs(cross(a, b)), Math.abs(cross(b, c)), Math.abs(cross(c, a)))
  if (spread < 1e-12) {
    return { value: Math.hypot(...local.map(line => line.c)), relation: 'equal', discrete: true,
      satisfied: Math.max(...local.map(line => Math.abs(line.c))) <= 1e-12 * scale }
  }
  return { value: (a.a * (b.b * c.c - b.c * c.b) - a.b * (b.a * c.c - b.c * c.a) +
    a.c * cross(b, c)) / scale / spread, relation: 'equal' }
}

export function parallel(first: Line, second: Line): number | undefined {
  const normals = [first, second].map(({ a, b }) => {
    const scale = Math.max(Math.abs(a), Math.abs(b))
    const norm = Math.hypot(a / scale, b / scale)
    return { x: a / scale / norm, y: b / scale / norm }
  })
  const [a, b] = normals
  const value = a.x * b.y - a.y * b.x
  return Number.isFinite(value) ? value : undefined
}

export function liesOn(point: Point, curve: Curve): ConditionResidual[] {
  const equal = (value: number): ConditionResidual => ({ value, relation: 'equal' })
  if (curve.parameterization.kind === 'empty') return [equal(1)]
  if (curve.equation.image) {
    const nearest = closestPoint(curve.equation, point)
    return nearest ? [equal(point.x - nearest.x), equal(point.y - nearest.y)] : [equal(1)]
  }
  if (curve.equation.kind === 'conic' && curve.equation.arc) {
    const arc = curve.equation.arc, nearest = closestArcPoint(arc, point)
    return [equal((point.x - nearest.x) / arc.radius), equal((point.y - nearest.y) / arc.radius)]
  }
  if (curve.equation.kind === 'line') {
    const { a, b, c } = curve.equation.line
    const frame = curve.parameterization
    const scale = frame.kind === 'line' ? Math.hypot(frame.direction.x, frame.direction.y) || 1 : 1
    const residuals = [equal((a * point.x + b * point.y - c) / Math.hypot(a, b) / scale)]
    const range = curve.equation.inequality
    if (range) {
      if (Number.isFinite(range.min)) residuals.push({ value: (range.min - point[range.axis]) / scale, relation: 'lessEqual' })
      if (Number.isFinite(range.max)) residuals.push({ value: (point[range.axis] - range.max) / scale, relation: 'lessEqual' })
    }
    return residuals
  }
  // Complete squares using the same axis reduction and degeneracy tests as projection.
  const axes = reduceConic(curve.equation.conic)
  const p = toLocal(axes, point)
  const { a, c, d, e, f } = axes.local
  const x = a ? -d / (2 * a) : 0
  const dx = p.x - x
  let terms: number[]
  if (Math.abs(c) > axes.epsilon) {
    const y = -e / (2 * c), dy = p.y - y
    terms = [a * dx * dx, c * dy * dy, -centeredRhs(f, d * x / 2, e * y / 2)]
  } else if (hasParabolicTerm(d, e) && e) {
    terms = [a * dx * dx, e * (p.y + (f + d * x / 2) / e)]
  } else {
    terms = [a * dx * dx, d && !a ? d * p.x : 0, e * p.y, -centeredRhs(f, d * x / 2)]
  }
  // A fixed coefficient scale avoids treating an arbitrary near-zero point as on a singleton.
  const scale = Math.max(Math.abs(a), Math.abs(c), Math.abs(d), Math.abs(e), ...terms.map(Math.abs)) || 1
  const residual = equal(terms.reduce((sum, value) => sum + value, 0) / scale)
  residual.normalization = scale / (Math.max(Math.abs(a), Math.abs(c)) || Math.hypot(d, e) || 1)
  residual.power = 2
  return [residual]
}

export function containedByCurve(point: Point, curve: Curve): ConditionResidual[] {
  const residuals = liesOn(point, curve)
  // Bounded arcs and degenerate curves keep their existing membership test.
  if (curve.equation.kind !== 'conic' || curve.equation.arc ||
    curve.parameterization.kind !== 'conic' || !curve.parameterization.l) return residuals
  const inside = conicFocusContains(curve.equation.conic, point)
  return residuals.map(residual => ({ ...residual,
    value: (inside ? -1 : 1) * Math.abs(residual.value), relation: 'lessEqual',
  }))
}
