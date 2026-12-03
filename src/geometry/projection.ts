/*
 * Finds the nearest world-space point on a line, ray, segment, or conic.
 * closestPoint() dispatches lines and diagonalizes conics; conicCandidates()
 * handles canonical conic families, solving stationarity polynomials for all
 * branches. nearest() chooses among finite candidates; linePoint() clamps segments and rays.
 */
import type { Conic, Equation, Point } from './types'
import { domainEndpoints, withinImage } from './inversion'
import { realRoots } from './polynomial-roots'
import { closestArcPoint } from './arcs'
import { centeredRhs, hasParabolicTerm, parallelRoots, reduceConic, sameSign, toLocal, toWorld } from './conic-analysis'

const epsilon = 128 * Number.EPSILON

function nearest(points: Point[], target: Point): Point | undefined {
  return points.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y)).reduce<Point | undefined>(
    (best, p) => !best || Math.hypot(p.x - target.x, p.y - target.y) <
      Math.hypot(best.x - target.x, best.y - target.y) ? p : best, undefined)
}

function linePoint(equation: Extract<Equation, { kind: 'line' }>, target: Point): Point | undefined {
  const { a, b, c } = equation.line
  const norm = Math.hypot(a, b)
  if (!norm) return undefined
  const nx = a / norm, ny = b / norm
  const distance = nx * target.x + ny * target.y - c / norm
  const onLine = Math.abs(distance) <= epsilon * (Math.abs(nx * target.x) + Math.abs(ny * target.y) + Math.abs(c / norm))
  const point = onLine ? { ...target } : { x: target.x - nx * distance, y: target.y - ny * distance }
  const range = equation.inequality
  if (range) {
    if (range.min > range.max) return undefined
    if (point[range.axis] >= range.min && point[range.axis] <= range.max) return point
    const value = Math.max(range.min, Math.min(range.max, point[range.axis]))
    if (range.axis === 'x' && b) return { x: value, y: (c - a * value) / b }
    if (range.axis === 'y' && a) return { x: (c - b * value) / a, y: value }
    if (point[range.axis] < range.min || point[range.axis] > range.max) return undefined
  }
  return point
}

export function closestPoint(equation: Equation, target: Point): Point | undefined {
  if (equation.image) {
    const projected = closestPoint({ ...equation, image: undefined }, target)
    return nearest([...(projected && withinImage(equation, projected) ? [projected] : []),
      ...domainEndpoints(equation).filter(p => withinImage(equation, p))], target)
  }
  if (equation.kind === 'line') {
    const point = linePoint(equation, target)
    return point && nearest([point], target)
  }
  if (equation.arc) return nearest([closestArcPoint(equation.arc, target)], target)
  const axes = reduceConic(equation.conic)
  const candidates = conicCandidates(axes.local, toLocal(axes, target), axes.epsilon).map(p => toWorld(axes, p.x, p.y))
  const projected = nearest(candidates, target)
  // Keep stored positions stable when only roundoff separates them from the curve.
  if (projected && Math.hypot(projected.x - target.x, projected.y - target.y) <=
    epsilon * Math.max(Math.hypot(target.x, target.y), Math.hypot(projected.x, projected.y))) return { ...target }
  return projected
}

function conicCandidates(q: Conic, p: Point, rankTolerance: number): Point[] {
  const { a, c, d, e, f } = q
  if (!a) {
    const point = linePoint({ kind: 'line', line: { a: d, b: e, c: -f } }, p)
    return point ? [point] : []
  }
  const x = -d / (2 * a)
  const constant = f + d * x / 2
  if (Math.abs(c) <= rankTolerance) {
    if (!hasParabolicTerm(d, e)) {
      return parallelRoots(q).map(x => ({ x, y: p.y }))
    }
    const k = -a / e, y = -constant / e
    // Parameter t is the displacement from the parabola's vertex along its x axis.
    return realRoots([x - p.x, 1 + 2 * k * (y - p.y), 0, 2 * k * k])
      .map(t => ({ x: x + t, y: y + k * t * t }))
  }
  const y = -e / (2 * c)
  const rhs = centeredRhs(f, d * x / 2, e * y / 2)
  if (rhs === 0) {
    if (sameSign(a, c)) return [{ x, y }]
    const slope = Math.sqrt(-a / c)
    return [-slope, slope].map(s => linePoint({ kind: 'line', line: { a: -s, b: 1, c: y - s * x } }, p)!)
  }
  const r1 = rhs / a, r2 = rhs / c
  if (r1 < 0 && r2 < 0) return []
  if (r1 > 0 && r2 > 0) {
    const rx = Math.sqrt(r1), ry = Math.sqrt(r2)
    const px = p.x - x, py = p.y - y
    if (rx === ry) {
      const distance = Math.hypot(px, py)
      return [{ x: x + rx * (distance ? px / distance : 1), y: y + ry * (distance ? py / distance : 0) }]
    }
    const difference = r2 - r1
    // t = tan(angle/2); include the omitted pole at angle pi.
    return [{ x: x - rx, y }, ...realRoots([
      -ry * py, 2 * (difference + rx * px), 0, 2 * (rx * px - difference), ry * py,
    ]).map(t => {
      const angle = 2 * Math.atan(t)
      return { x: x + rx * Math.cos(angle), y: y + ry * Math.sin(angle) }
    })]
  }
  // Swap axes for a vertical hyperbola; solve both branches with t = exp(parameter).
  if (r1 < 0) return conicCandidates({ ...q, a: c, c: a, d: e, e: d }, { x: p.y, y: p.x }, rankTolerance).map(p => ({ x: p.y, y: p.x }))
  const rx = Math.sqrt(r1), ry = Math.sqrt(-r2), sum = r1 - r2
  const px = p.x - x, py = p.y - y
  return [-1, 1].flatMap(sign => [
    { x: x + sign * rx, y },
    ...realRoots([-sum, 2 * (sign * rx * px - ry * py), 0, -2 * (sign * rx * px + ry * py), sum])
      .filter(t => t > 0).map(t => ({ x: x + sign * rx * (t + 1 / t) / 2, y: y + ry * (t - 1 / t) / 2 })),
  ])
}
