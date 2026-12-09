/*
 * Resolves stored curve parameters into world points, updating parameters only on
 * point placement or dragging. parameterizeEquation() gives implicit conics deterministic
 * axes; pointOnCurve() preserves parameters across deformation and family changes.
 * parameterAt() inverts each frame; pointAt() evaluates it. Degenerate frames keep
 * existing parameters when the collapsed geometry cannot determine a new one.
 */
import type { Curve, CurveParameterization, CurveParameter, Equation, Point, PointInput } from './types'
import { withinImage } from './inversion'
import { closestPoint } from './projection'
import { centeredRhs, hasParabolicTerm, parallelRoots, reduceConic, sameSign, toWorld } from './conic-analysis'
import { centeredConic, parabolicConic, polarAngle, polarPoint } from './polar-conics'
import { clampArcAngle } from './arcs'

const add = (p: Point, u: Point, t: number): Point => ({ x: p.x + u.x * t, y: p.y + u.y * t })
const delta = (p: Point, q: Point): Point => ({ x: p.x - q.x, y: p.y - q.y })

function coordinate(p: Point, axis: Point): number {
  const length = Math.hypot(axis.x, axis.y)
  return length ? (p.x * (axis.x / length) + p.y * (axis.y / length)) / length : 0
}

export function parameterizeEquation(equation: Equation): CurveParameterization {
  if (equation.kind === 'line') {
    const { a, b, c } = equation.line
    const norm = Math.hypot(a, b) * Math.sign(a || b)
    if (!norm) return { kind: 'empty' }
    const nx = a / norm, ny = b / norm
    return { kind: 'line', origin: { x: nx * c / norm, y: ny * c / norm }, direction: { x: -ny, y: nx } }
  }
  if (equation.arc) {
    const { center, radius, start, sweep } = equation.arc
    return { ...centeredConic(center, { x: radius, y: 0 }, { x: 0, y: radius }), range: { start, sweep } }
  }
  const axes = reduceConic(equation.conic)
  const { a: u, c: v, d, e, f } = axes.local
  const vector = (x: number, y: number) => toWorld(axes, x, y)
  const x = -d / (2 * u)
  const constant = f + d * x / 2
  if (Math.abs(v) <= axes.epsilon) {
    if (hasParabolicTerm(d, e)) {
      return parabolicConic(vector(x, -constant / e), vector(1, 0), vector(0, -u / e))
    }
    const roots = parallelRoots(axes.local)
    if (!roots.length) return { kind: 'empty' }
    const middle = (roots[0] + roots.at(-1)!) / 2
    return { kind: 'parallel', center: vector(middle, 0), offset: vector(roots.at(-1)! - middle, 0), direction: vector(0, 1) }
  }
  const y = -e / (2 * v)
  const rhs = centeredRhs(f, d * x / 2, e * y / 2)
  const center = vector(x, y)
  if (!rhs && !sameSign(u, v)) {
    return { kind: 'crossing', center, u: vector(1, Math.sqrt(-u / v)), v: vector(1, -Math.sqrt(-u / v)) }
  }
  const r1 = rhs / u, r2 = rhs / v
  if (r1 < 0 && r2 < 0) return { kind: 'empty' }
  if (sameSign(u, v)) return centeredConic(center, vector(Math.sqrt(r1), 0), vector(0, Math.sqrt(r2)))
  return r1 > 0
    ? centeredConic(center, vector(Math.sqrt(r1), 0), vector(0, Math.sqrt(-r2)), true)
    : centeredConic(center, vector(0, Math.sqrt(r2)), vector(Math.sqrt(-r1), 0), true)
}

export function parameterAt(frame: Exclude<CurveParameterization, { kind: 'empty' }>, point: Point, previous?: CurveParameter): CurveParameter {
  switch (frame.kind) {
    case 'line': return { kind: 'line', value: coordinate(delta(point, frame.origin), frame.direction) }
    case 'conic': return !frame.l && previous ? previous : { kind: 'conic', value: frame.l ? polarAngle(frame, point) : 0 }
    case 'parallel': {
      const p = delta(point, frame.center)
      const branch = Math.hypot(frame.offset.x, frame.offset.y) ? (coordinate(p, frame.offset) < 0 ? -1 : 1) : previous && 'branch' in previous ? previous.branch : 1
      return { kind: 'parallel', value: coordinate(p, frame.direction), branch }
    }
    case 'crossing': {
      const p = delta(point, frame.center)
      const t1 = coordinate(p, frame.u), t2 = coordinate(p, frame.v)
      const first = add(frame.center, frame.u, t1), second = add(frame.center, frame.v, t2)
      return Math.hypot(point.x - first.x, point.y - first.y) <= Math.hypot(point.x - second.x, point.y - second.y)
        ? { kind: 'crossing', value: t1, branch: 1 } : { kind: 'crossing', value: t2, branch: -1 }
    }
  }
}

export function boundedParameterValue(frame: CurveParameterization, value: number): number {
  if (frame.kind === 'line') return frame.segment ? Math.max(0, Math.min(1, value)) : frame.ray ? Math.max(0, value) : value
  return frame.kind === 'conic' && frame.range ? clampArcAngle(value, frame.range) : value
}

export function pointAt(frame: CurveParameterization, parameter: { value: number; branch?: -1 | 1 }): Point | undefined {
  const t = boundedParameterValue(frame, parameter.value), { branch = 1 } = parameter
  switch (frame.kind) {
    case 'line': return add(frame.origin, frame.direction, t)
    case 'conic': return polarPoint(frame, t)
    case 'parallel': return add(add(frame.center, frame.offset, branch), frame.direction, t)
    case 'crossing': return add(frame.center, branch === 1 ? frame.u : frame.v, t)
    case 'empty': return undefined
  }
}

export function pointOnCurve({ equation, parameterization: frame }: Curve, input: PointInput, target?: Point): PointInput | undefined {
  if (frame.kind === 'empty') return undefined
  const previous = input.parameters?.find(parameter => parameter.kind === frame.kind)
  let parameter = previous
  if (target || !parameter) {
    const projected = closestPoint(equation, target ?? input)
    if (!projected) return undefined
    parameter = parameterAt(frame, projected, previous)
  }
  let point = pointAt(frame, parameter)
  if (point && equation.image && !withinImage(equation, point)) point = closestPoint(equation, point)
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return undefined
  const parameters = target ? [parameter] : previous === parameter ? input.parameters :
    [...(input.parameters ?? []).filter(saved => saved.kind !== frame.kind), parameter]
  return { ...point, parameters }
}
