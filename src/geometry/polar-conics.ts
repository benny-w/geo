/*
 * Supplies a shared focus-based angular parameterization for all proper conics.
 * centeredConic() converts ellipse/hyperbola axes; parabolicConic() converts vertex
 * form. polarPoint() evaluates finite angles, rejecting poles; polarAngle() inverts
 * signed radii so a hyperbola needs only one angle, without a stored branch sign.
 */
import type { Point, PolarConic } from './types'

export function centeredConic(center: Point, u: Point, v: Point, hyperbola = false): PolarConic {
  let a = Math.hypot(u.x, u.y), b = Math.hypot(v.x, v.y)
  if (!hyperbola && b > a) {
    const previousU = u
    u = v
    v = previousU
    const previousA = a
    a = b
    b = previousA
  }
  if (!a) return { kind: 'conic', focus: center, u: { x: 1, y: 0 }, v: { x: 0, y: 1 }, l: 0, eccentricity: 0, oneMinusE: 1 }
  const ratio = b / a
  const eccentricity = hyperbola ? Math.hypot(1, ratio) : Math.sqrt(Math.max(0, (1 - ratio) * (1 + ratio)))
  const oneMinusE = (hyperbola ? -1 : 1) * ratio * (ratio / (1 + eccentricity))
  const axis = { x: u.x / a, y: u.y / a }
  const focusOffset = (hyperbola ? -1 : 1) * a * eccentricity
  return {
    kind: 'conic', focus: { x: center.x + axis.x * focusOffset, y: center.y + axis.y * focusOffset },
    u: axis, v: { x: v.x / b, y: v.y / b }, l: b * ratio, eccentricity, oneMinusE,
  }
}

export function parabolicConic(vertex: Point, tangent: Point, quadratic: Point): PolarConic {
  const k = Math.hypot(quadratic.x, quadratic.y)
  const u = { x: -quadratic.x / k, y: -quadratic.y / k }
  return {
    kind: 'conic', focus: { x: vertex.x - u.x / (4 * k), y: vertex.y - u.y / (4 * k) },
    u, v: tangent, l: 1 / (2 * k), eccentricity: 1, oneMinusE: 0,
  }
}

export function polarPoint(frame: PolarConic, angle: number): Point | undefined {
  if (!Number.isFinite(angle)) return undefined
  if (!frame.l) return { ...frame.focus }
  let t = angle % (2 * Math.PI)
  if (t > Math.PI) t -= 2 * Math.PI
  if (t < -Math.PI) t += 2 * Math.PI
  // Make the far vertex exact even when 1-e is smaller than cos(pi/2)'s roundoff.
  const halfCos = Math.abs(t) === Math.PI ? 0 : Math.cos(t / 2)
  // 1+e*cos(t) = (1-e)+2e*cos(t/2)^2 is stable near t=pi.
  const term = 2 * frame.eccentricity * halfCos * halfCos
  const denominator = frame.oneMinusE + term
  const tolerance = 16 * Number.EPSILON
  if (frame.oneMinusE === 0 && Math.abs(halfCos) <= tolerance) return undefined
  if (frame.oneMinusE < 0 && Math.abs(denominator) <= tolerance * (Math.abs(frame.oneMinusE) + term)) return undefined
  const radius = frame.l / denominator
  const cos = Math.cos(t), sin = 2 * Math.sin(t / 2) * halfCos
  const point = {
    x: frame.focus.x + radius * (frame.u.x * cos + frame.v.x * sin),
    y: frame.focus.y + radius * (frame.u.y * cos + frame.v.y * sin),
  }
  return Number.isFinite(point.x) && Number.isFinite(point.y) ? point : undefined
}

export function polarAngle(frame: PolarConic, point: Point): number {
  const dx = point.x - frame.focus.x, dy = point.y - frame.focus.y
  const x = dx * frame.u.x + dy * frame.u.y
  const y = dx * frame.v.x + dy * frame.v.y
  // r = l-e*x. Negative r reverses the vector from the focus on the other branch.
  const sign = frame.oneMinusE < 0 && x > frame.l / frame.eccentricity ? -1 : 1
  return Math.atan2(sign * y, sign * x)
}
