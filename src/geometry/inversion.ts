/* Circle inversion, including analytic boundaries and inverse-image domains. */
import type { Angle, Curve, Equation, Inversion, Point, Region } from './types'
import { circleRadius } from './circles'
import { parameterizeEquation } from './parameterization'
import { directedAngle } from './angles'
import { withinArc } from './arcs'

export function invertPoint(point: Point, { center, power }: Inversion): Point | undefined {
  const x = point.x - center.x, y = point.y - center.y
  const distance = Math.hypot(x, y)
  if (!distance) return undefined
  const factor = power / distance
  const result = { x: center.x + factor * (x / distance), y: center.y + factor * (y / distance) }
  return Number.isFinite(result.x) && Number.isFinite(result.y) ? result : undefined
}

export function sameInversion(a: Inversion, b: Inversion): boolean {
  return a.power === b.power && a.center.x === b.center.x && a.center.y === b.center.y
}

export function invertEquation(source: Equation, inversion: Inversion): Equation | undefined {
  if (source.image && sameInversion(source.image.inversion, inversion)) return source.image.source
  const { center: o, power: k } = inversion
  let a: number, d: number, e: number, f: number
  if (source.kind === 'line') {
    a = 0; d = source.line.a; e = source.line.b; f = d * o.x + e * o.y - source.line.c
    if (Math.abs(f) <= 16 * Number.EPSILON * (Math.abs(d * o.x) + Math.abs(e * o.y) + Math.abs(source.line.c))) f = 0
  } else {
    const q = source.conic, scale = Math.max(Math.abs(q.a), Math.abs(q.b), Math.abs(q.c))
    if (!scale || Math.abs(q.a - q.c) > 256 * Number.EPSILON * scale || Math.abs(q.b) > 256 * Number.EPSILON * scale) return undefined
    a = (q.a + q.c) / 2; d = 2 * a * o.x + q.d; e = 2 * a * o.y + q.e
    f = (a * o.x + q.d) * o.x + (a * o.y + q.e) * o.y + q.f
    const cancellation = Math.abs(a * o.x * o.x) + Math.abs(q.d * o.x) + Math.abs(a * o.y * o.y) + Math.abs(q.e * o.y) + Math.abs(q.f)
    if (Math.abs(f) <= 16 * Number.EPSILON * cancellation) f = 0
  }
  // Substitute o + k*(p-o)/|p-o|² and cancel the common |p-o|² factor.
  const ld = k * d, le = k * e, constant = a * k * k
  let equation: Equation
  if (!f) {
    if (!ld && !le) return undefined
    equation = { kind: 'line', line: { a: ld, b: le, c: ld * o.x + le * o.y - constant } }
  } else {
    equation = { kind: 'conic', conic: { a: f, b: 0, c: f,
      d: ld - 2 * f * o.x, e: le - 2 * f * o.y,
      f: f * (o.x * o.x + o.y * o.y) - ld * o.x - le * o.y + constant } }
  }
  const coefficients = equation.kind === 'line' ? equation.line : equation.conic
  const scale = Math.max(...Object.values(coefficients).map(Math.abs))
  if (!scale || !Number.isFinite(scale)) return undefined
  for (const key of Object.keys(coefficients) as (keyof typeof coefficients)[]) coefficients[key] /= scale
  return { ...equation, image: { source, inversion } }
}

export function invertCurve(source: Curve, inversion: Inversion): Curve | undefined {
  if (source.equation.kind === 'conic' && circleRadius(source) === undefined) return undefined
  const equation = invertEquation(source.equation, inversion)
  return equation && { equation, parameterization: parameterizeEquation(equation) }
}

// Domain membership is pulled back, so open poles, arc bounds and disconnected
// images of segments retain their meaning instead of becoming supporting curves.
export function withinImage(equation: Equation, point: Point): boolean {
  if (!equation.image) return true
  const { source, inversion } = equation.image
  const original = invertPoint(point, inversion)
  if (!original || !withinImage(source, original)) return false
  if (source.kind === 'line' && source.inequality) {
    const { axis, min, max } = source.inequality
    const tolerance = 64 * Number.EPSILON * Math.max(1, Math.abs(original[axis]), Math.abs(min === -Infinity ? 0 : min), Math.abs(max === Infinity ? 0 : max))
    return original[axis] >= min - tolerance && original[axis] <= max + tolerance
  }
  return source.kind !== 'conic' || !source.arc || withinArc(original, source.arc)
}

export function domainEndpoints(equation: Equation): Point[] {
  if (equation.image) return [...domainEndpoints(equation.image.source).flatMap(point => {
    const image = invertPoint(point, equation.image!.inversion)
    return image ? [image] : []
  }), ...(equation.image.source.kind === 'line' ? [equation.image.inversion.center] : [])]
  if (equation.kind === 'conic') {
    const arc = equation.arc
    return arc ? [arc.start, arc.start + arc.sweep].map(t => ({ x: arc.center.x + arc.radius * Math.cos(t), y: arc.center.y + arc.radius * Math.sin(t) })) : []
  }
  const range = equation.inequality
  if (!range) return []
  const { a, b, c } = equation.line
  return [range.min, range.max].filter(Number.isFinite).map(t => range.axis === 'x' ? { x: t, y: (c - a * t) / b } : { x: (c - b * t) / a, y: t })
}

export function invertRegion(source: Region, inversion: Inversion): Region {
  return source.image && sameInversion(source.image.inversion, inversion) ? source.image.source :
    { kind: 'region', points: source.points, image: { source, inversion } }
}

export function invertAngle(angle: Angle, inversion: Inversion): Angle | undefined {
  const vertex = invertPoint(angle.vertex, inversion)
  if (!vertex) return undefined
  const axis = Math.atan2(angle.vertex.y - inversion.center.y, angle.vertex.x - inversion.center.x)
  // The derivative is a reflection in the perpendicular to the radial direction.
  const image = { ...angle, vertex, start: 2 * axis + Math.PI - angle.start + (inversion.power < 0 ? Math.PI : 0), sweep: -angle.sweep }
  return angle.directed ? directedAngle(image) : image
}
