/* Rotates/translates world geometry and explicit curve frames together. */
import { lineRange } from './lines'
import { parameterizeEquation } from './parameterization'
import { arcFromFrame } from './arcs'
import type { Angle, Conic, Curve, CurveParameterization, Point, RigidTransform } from './types'

export function rotation(degrees: number, center: Point): RigidTransform {
  const angle = degrees % 360
  const radians = angle * Math.PI / 180
  // Exact quarter turns preserve horizontal/vertical bounds and large coordinates.
  const cos = angle % 90 === 0 ? [1, 0, -1, 0][((angle / 90) % 4 + 4) % 4] : Math.cos(radians)
  const sin = angle % 90 === 0 ? [0, 1, 0, -1][((angle / 90) % 4 + 4) % 4] : Math.sin(radians)
  return { origin: center, target: center, cos, sin }
}

export function translation(vector: Point): RigidTransform {
  return { origin: { x: 0, y: 0 }, target: vector, cos: 1, sin: 0 }
}

function transformVector(vector: Point, { cos, sin }: RigidTransform): Point {
  return { x: cos * vector.x - sin * vector.y, y: sin * vector.x + cos * vector.y }
}

export function transformPoint(point: Point, transform: RigidTransform): Point {
  if (transform.cos === 1 && transform.sin === 0) return {
    x: point.x + (transform.target.x - transform.origin.x),
    y: point.y + (transform.target.y - transform.origin.y),
  }
  const delta = transformVector({ x: point.x - transform.origin.x, y: point.y - transform.origin.y }, transform)
  return { x: transform.target.x + delta.x, y: transform.target.y + delta.y }
}

function transformFrame(frame: CurveParameterization, transform: RigidTransform): CurveParameterization {
  if (frame.kind === 'empty') return frame
  if (frame.kind === 'line') return {
    ...frame, origin: transformPoint(frame.origin, transform), direction: transformVector(frame.direction, transform),
  }
  if (frame.kind === 'conic') return {
    ...frame, focus: transformPoint(frame.focus, transform), u: transformVector(frame.u, transform), v: transformVector(frame.v, transform),
  }
  const center = transformPoint(frame.center, transform)
  return frame.kind === 'parallel' ?
    { ...frame, center, offset: transformVector(frame.offset, transform), direction: transformVector(frame.direction, transform) } :
    { ...frame, center, u: transformVector(frame.u, transform), v: transformVector(frame.v, transform) }
}

function transformConic(q: Conic, transform: RigidTransform): Conic {
  // Substitute the inverse rigid map p = u*x + v*y + t into the source equation.
  const { cos, sin, origin, target } = transform
  const u = { x: cos, y: -sin }, v = { x: sin, y: cos }
  const t = { x: origin.x - cos * target.x - sin * target.y, y: origin.y + sin * target.x - cos * target.y }
  const dx = 2 * q.a * t.x + q.b * t.y + q.d
  const dy = q.b * t.x + 2 * q.c * t.y + q.e
  const circle = q.a === q.c && q.b === 0
  return {
    a: circle ? q.a : q.a * u.x * u.x + q.b * u.x * u.y + q.c * u.y * u.y,
    b: circle ? 0 : 2 * q.a * u.x * v.x + q.b * (u.x * v.y + u.y * v.x) + 2 * q.c * u.y * v.y,
    c: circle ? q.c : q.a * v.x * v.x + q.b * v.x * v.y + q.c * v.y * v.y,
    d: u.x * dx + u.y * dy,
    e: v.x * dx + v.y * dy,
    f: (q.a * t.x + q.b * t.y + q.d) * t.x + (q.c * t.y + q.e) * t.y + q.f,
  }
}

function transformCurveBase(curve: Curve, transform: RigidTransform): Curve | undefined {
  const parameterization = transformFrame(curve.parameterization, transform)
  if (curve.equation.kind === 'conic') {
    const arc = parameterization.kind === 'conic' ? arcFromFrame(parameterization) : undefined
    return { equation: { kind: 'conic', conic: transformConic(curve.equation.conic, transform), ...(arc ? { arc } : {}) }, parameterization }
  }
  if (parameterization.kind !== 'line') return undefined
  const normal = transformVector({ x: curve.equation.line.a, y: curve.equation.line.b }, transform)
  const { origin, direction } = parameterization
  const line = { a: normal.x, b: normal.y, c: normal.x * origin.x + normal.y * origin.y }
  return { equation: { kind: 'line', line, ...(curve.equation.inequality ?
    { inequality: lineRange(origin, direction, parameterization.ray) } : {}) }, parameterization }
}

export function transformAngle(angle: Angle, transform: RigidTransform): Angle {
  return { ...angle, vertex: transformPoint(angle.vertex, transform), start: angle.start + Math.atan2(transform.sin, transform.cos) }
}

export function transformCurve(curve: Curve, transform: RigidTransform): Curve | undefined {
  const mapped = transformCurveBase(curve, transform), image = curve.equation.image
  if (!mapped || !image) return mapped
  const source = transformCurve({ equation: image.source, parameterization: parameterizeEquation(image.source) }, transform)
  const center = transformPoint(image.inversion.center, transform)
  if (!source || !center) return undefined
  return { ...mapped, equation: { ...mapped.equation, image: { source: source.equation, inversion: { ...image.inversion, center } } } }
}
