/* Connected regions of a curve's complement, with continuous solver residuals. */
import type { ConditionResidual, Curve, Point } from './types'
import { centeredRhs, reduceConic, toLocal } from './conic-analysis'
import { conditionTolerance, liesOn } from './conditions'

// Negative exactly when both nonzero coordinates have opposite signs.
const opposite = (a: number, b: number) => Math.max(Math.min(a, b), -Math.max(a, b))

function side(p: Point, origin: Point, direction: Point): number {
  const length = Math.hypot(direction.x, direction.y)
  return (p.x - origin.x) * (-direction.y / length) + (p.y - origin.y) * (direction.x / length)
}

export function separatedByCurve(a: Point, b: Point, curve: Curve): ConditionResidual[] {
  const frame = curve.parameterization
  const result = (value: number): ConditionResidual[] => [{
    value: value + 2 * conditionTolerance, relation: 'lessEqual', strict: true,
  }]
  if (frame.kind === 'empty') return result(1)
  // An open arc does not disconnect the plane.
  if (curve.equation.kind === 'conic' && curve.equation.arc && Math.abs(curve.equation.arc.sweep) < 2 * Math.PI - 1e-12) return result(1)
  if (frame.kind === 'line') {
    const length = Math.hypot(frame.direction.x, frame.direction.y)
    // Segments and rays use the entire supporting line.
    return result(length ? opposite(side(a, frame.origin, frame.direction), side(b, frame.origin, frame.direction)) : 1)
  }
  if (frame.kind === 'parallel' || frame.kind === 'crossing') {
    const lines = frame.kind === 'crossing' ? [
      { origin: frame.center, direction: frame.u }, { origin: frame.center, direction: frame.v },
    ] : [-1, 1].map(sign => ({ origin: { x: frame.center.x + sign * frame.offset.x, y: frame.center.y + sign * frame.offset.y }, direction: frame.direction }))
    const distances = lines.map(line => [side(a, line.origin, line.direction), side(b, line.origin, line.direction)])
    // A point on either component is on the curve, even if another separates it.
    const clearance = Math.min(...distances.flat().map(Math.abs))
    return result(Math.max(-clearance, Math.min(...distances.map(([x, y]) => opposite(x, y)))))
  }
  if (!frame.l || curve.equation.kind !== 'conic') return result(1) // A singleton cannot separate points.
  // Use the Cartesian conic sign even for an inverted circle; projection's
  // inverse-domain residual is a displacement, which has no inside/outside sign.
  const implicit: Curve = { equation: { kind: 'conic', conic: curve.equation.conic }, parameterization: frame }
  const first = liesOn(a, implicit)[0].value, second = liesOn(b, implicit)[0].value
  let value = opposite(first, second)
  const axes = reduceConic(curve.equation.conic), q = axes.local
  if (Math.abs(q.c) > axes.epsilon && Math.sign(q.a) !== Math.sign(q.c)) {
    const x = -q.d / (2 * q.a), y = -q.e / (2 * q.c)
    const rhs = centeredRhs(q.f, q.d * x / 2, q.e * y / 2)
    const p = toLocal(axes, a), r = toLocal(axes, b)
    const axial = rhs / q.a > 0 ? [p.x - x, r.x - x] : [p.y - y, r.y - y]
    // The two focus-containing hyperbola lobes are separate regions too.
    value = Math.min(value, Math.max(-first * Math.sign(rhs), -second * Math.sign(rhs), opposite(axial[0], axial[1])))
  }
  return result(value)
}
