/* Reflects curve equations and their construction frames together, preserving parameters. */
import { reflectPoint } from './points'
import { lineRange } from './lines'
import { directedAngle } from './angles'
import { parameterizeEquation } from './parameterization'
import { arcFromFrame } from './arcs'
import type { Angle, Conic, Curve, CurveParameterization, Point, ReflectionMirror } from './types'

function reflectVector(vector: Point, mirror: ReflectionMirror): Point {
  if ('x' in mirror) return { x: -vector.x, y: -vector.y }
  const norm = Math.hypot(mirror.a, mirror.b)
  const nx = mirror.a / norm, ny = mirror.b / norm
  const distance = nx * vector.x + ny * vector.y
  const dx = nx * distance, dy = ny * distance
  return { x: (vector.x - dx) - dx, y: (vector.y - dy) - dy }
}

function reflectFrame(frame: CurveParameterization, mirror: ReflectionMirror): CurveParameterization | undefined {
  if (frame.kind === 'empty') return frame
  if (frame.kind === 'line') {
    const origin = reflectPoint(frame.origin, mirror)
    return origin && { ...frame, origin, direction: reflectVector(frame.direction, mirror) }
  }
  if (frame.kind === 'conic') {
    const focus = reflectPoint(frame.focus, mirror)
    return focus && { ...frame, focus, u: reflectVector(frame.u, mirror), v: reflectVector(frame.v, mirror) }
  }
  const center = reflectPoint(frame.center, mirror)
  if (!center) return undefined
  return frame.kind === 'parallel' ?
    { ...frame, center, offset: reflectVector(frame.offset, mirror), direction: reflectVector(frame.direction, mirror) } :
    { ...frame, center, u: reflectVector(frame.u, mirror), v: reflectVector(frame.v, mirror) }
}

function reflectConic(q: Conic, mirror: ReflectionMirror): Conic | undefined {
  const u = reflectVector({ x: 1, y: 0 }, mirror)
  const v = reflectVector({ x: 0, y: 1 }, mirror)
  const t = reflectPoint({ x: 0, y: 0 }, mirror)
  if (!t) return undefined
  // A reflection is its own inverse: substitute (u*x + v*y + t) into q.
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

function reflectCurveBase(curve: Curve, mirror: ReflectionMirror): Curve | undefined {
  const parameterization = reflectFrame(curve.parameterization, mirror)
  if (!parameterization) return undefined
  if (curve.equation.kind === 'conic') {
    const conic = reflectConic(curve.equation.conic, mirror)
    const arc = parameterization.kind === 'conic' ? arcFromFrame(parameterization) : undefined
    return conic && { equation: { kind: 'conic', conic, ...(arc ? { arc } : {}) }, parameterization }
  }
  if (parameterization.kind !== 'line') return undefined
  const normal = reflectVector({ x: curve.equation.line.a, y: curve.equation.line.b }, mirror)
  const { origin, direction } = parameterization
  const line = { a: normal.x, b: normal.y, c: normal.x * origin.x + normal.y * origin.y }
  if (!curve.equation.inequality) return { equation: { kind: 'line', line }, parameterization }
  return { equation: { kind: 'line', line, inequality: lineRange(origin, direction, parameterization.ray) }, parameterization }
}

export function reflectAngle(angle: Angle, mirror: ReflectionMirror): Angle | undefined {
  const vertex = reflectPoint(angle.vertex, mirror)
  if (!vertex) return
  const direction = reflectVector({ x: Math.cos(angle.start), y: Math.sin(angle.start) }, mirror)
  const reflected = { ...angle, vertex, start: Math.atan2(direction.y, direction.x), sweep: 'x' in mirror ? angle.sweep : -angle.sweep }
  return angle.directed ? directedAngle(reflected) : reflected
}

export function reflectCurve(curve: Curve, mirror: ReflectionMirror): Curve | undefined {
  const mapped = reflectCurveBase(curve, mirror), image = curve.equation.image
  if (!mapped || !image) return mapped
  const source = reflectCurve({ equation: image.source, parameterization: parameterizeEquation(image.source) }, mirror)
  const center = reflectPoint(image.inversion.center, mirror)
  if (!source || !center) return undefined
  return { ...mapped, equation: { ...mapped.equation, image: { source: source.equation, inversion: { ...image.inversion, center } } } }
}
