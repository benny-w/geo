/*
 * Shares conic normalization, principal axes, and degeneracy decisions between
 * drawing, projection, parameterization, and intersections. reduceConic() removes
 * the mixed term; toLocal()/toWorld() rotate points; centeredRhs() bounds only the
 * rounding in completing squares; parallelRoots() handles real parallel components.
 */
import type { Conic, ConicAxes, Point } from './types'

export function reduceConic(q: Conic): ConicAxes {
  const magnitude = Math.max(...Object.values(q).map(Math.abs))
  // A power-of-two scale avoids rounding the input coefficients before rotation.
  const exponent = Math.min(1023, Math.floor(Math.log2(magnitude || 1)))
  const scale = 2 ** exponent * Math.sign(q.a || q.b || q.c || q.d || q.e || q.f) || 1
  const a = q.a / scale, b = q.b / scale, c = q.c / scale
  let angle = Math.atan2(b || 0, a - c) / 2
  const spread = Math.hypot(a - c, b)
  let u = (a + c + spread) / 2, v = (a + c - spread) / 2
  // Circles have equal eigenvalues and no distinguished axis. Refining one
  // through the determinant can introduce roundoff and an arbitrary 90° swap.
  if (spread !== 0) {
    // The constant term can dwarf the quadratic matrix. Scale that matrix again
    // before its determinant so large real conics do not underflow into line pairs.
    const quadraticScale = 2 ** Math.floor(Math.log2(Math.max(Math.abs(a), Math.abs(b), Math.abs(c)))) || 1
    const qa = a / quadraticScale, qb = b / quadraticScale, qc = c / quadraticScale
    const determinant = qa * qc - qb * qb / 4
    if (Math.abs(u) > Math.abs(v)) v = determinant * (quadraticScale / u) * quadraticScale
    else if (v) u = determinant * (quadraticScale / v) * quadraticScale
  }
  if (Math.abs(u) < Math.abs(v)) {
    angle += Math.PI / 2
    const previous = u
    u = v
    v = previous
  }
  const cos = Math.cos(angle), sin = Math.sin(angle)
  return {
    local: { a: u, b: 0, c: v, d: (q.d * cos + q.e * sin) / scale, e: (-q.d * sin + q.e * cos) / scale, f: q.f / scale },
    angle, cos, sin, epsilon: 32 * Number.EPSILON * Math.max(Math.abs(u), Math.abs(v)),
  }
}

export function toLocal(axes: ConicAxes, point: Point): Point {
  return { x: axes.cos * point.x + axes.sin * point.y, y: -axes.sin * point.x + axes.cos * point.y }
}

export function toWorld(axes: ConicAxes, x: number, y: number): Point {
  return { x: axes.cos * x - axes.sin * y, y: axes.sin * x + axes.cos * y }
}

export function centeredRhs(...terms: number[]): number {
  const sum = terms.reduce((sum, term) => sum + term, 0)
  const roundoff = 8 * Number.EPSILON * terms.reduce((sum, term) => sum + Math.abs(term), 0)
  return Math.abs(sum) <= roundoff ? 0 : -sum
}

export function hasParabolicTerm(d: number, e: number): boolean {
  return Math.abs(e) > 128 * Number.EPSILON * Math.hypot(d, e)
}

export function parallelRoots(q: Conic): number[] {
  const center = -q.d / (2 * q.a)
  const radiusSquared = centeredRhs(q.f, q.d * center / 2) / q.a
  if (radiusSquared < 0) return []
  if (radiusSquared === 0) return [center]
  const radius = Math.sqrt(radiusSquared)
  return [center - radius, center + radius]
}

// Compare signs without multiplying tiny coefficients into an underflowed zero.
export function sameSign(a: number, b: number): boolean {
  return a > 0 && b > 0 || a < 0 && b < 0
}
