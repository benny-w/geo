/* Circular arc construction, inclusive angular bounds, and nearest arc points. */
import { circleFrame, circleThroughPoints } from './circles'
import type { AngularRange, CircularArc, Conic, Curve, Point, PolarConic } from './types'

const turn = 2 * Math.PI
const epsilon = 64 * Number.EPSILON

export type ArcKind = 'Arc' | 'ComplementArc' | 'MinorArc' | 'MajorArc'

function positive(angle: number): number {
  const value = angle % turn
  return value < 0 ? value + turn : value
}

export function angleInArc(angle: number, range: AngularRange): boolean {
  const distance = positive(Math.sign(range.sweep) * (angle - range.start))
  return distance <= Math.abs(range.sweep) + epsilon || distance >= turn - epsilon
}

export function clampArcAngle(angle: number, range: AngularRange): number {
  if (angleInArc(angle, range)) return angle
  const end = range.start + range.sweep
  const distance = (a: number) => Math.abs(Math.atan2(Math.sin(angle - a), Math.cos(angle - a)))
  return distance(range.start) <= distance(end) ? range.start : end
}

export function arcPoint(arc: CircularArc, angle: number): Point {
  return { x: arc.center.x + arc.radius * Math.cos(angle), y: arc.center.y + arc.radius * Math.sin(angle) }
}

function selectArcRange({ start, sweep }: AngularRange, kind: ArcKind): AngularRange {
  const semicircle = Math.abs(Math.abs(sweep) - Math.PI) <= epsilon
  const complement = kind === 'ComplementArc' ||
    kind === 'MinorArc' && (semicircle || Math.abs(sweep) > Math.PI) ||
    kind === 'MajorArc' && (semicircle || Math.abs(sweep) < Math.PI)
  return { start, sweep: complement ? sweep - Math.sign(sweep) * turn : sweep }
}

export function arcMidpoint(arc: CircularArc, kind: ArcKind = 'Arc'): Point {
  const range = selectArcRange(arc, kind)
  return arcPoint(arc, range.start + range.sweep / 2)
}

// The caller already knows that the point is on the supporting circle.
export function withinArc(point: Point, arc?: CircularArc): boolean {
  return !arc || angleInArc(Math.atan2(point.y - arc.center.y, point.x - arc.center.x), arc)
}

export function closestArcPoint(arc: CircularArc, target: Point): Point {
  const angle = Math.atan2(target.y - arc.center.y, target.x - arc.center.x)
  return arcPoint(arc, clampArcAngle(angle, arc))
}

export function arcFromFrame(frame: PolarConic): CircularArc | undefined {
  if (!frame.range) return undefined
  const orientation = Math.sign(frame.u.x * frame.v.y - frame.u.y * frame.v.x)
  return { center: frame.focus, radius: frame.l,
    start: Math.atan2(frame.u.y, frame.u.x) + orientation * frame.range.start,
    sweep: orientation * frame.range.sweep }
}

export function sameCircle(first: Pick<CircularArc, 'center' | 'radius'>, second: Pick<CircularArc, 'center' | 'radius'>): boolean {
  const radius = Math.max(first.radius, second.radius)
  const scale = Math.max(radius, Math.hypot(first.center.x, first.center.y), Math.hypot(second.center.x, second.center.y))
  return Math.hypot(first.center.x - second.center.x, first.center.y - second.center.y) <= epsilon * scale &&
    Math.abs(first.radius - second.radius) <= epsilon * radius
}

export function arcSharesCircle(arc: CircularArc, q: Conic): boolean {
  if (!q.a || q.a !== q.c || q.b) return false
  const center = { x: -q.d / q.a / 2, y: -q.e / q.a / 2 }
  if (!sameCircle(arc, { center, radius: arc.radius })) return false
  const squared = center.x * center.x + center.y * center.y
  const constant = q.f / q.a, radiusSquared = arc.radius * arc.radius
  // Include completing-square roundoff, just as in conic axis reduction.
  return Math.abs(constant - squared + radiusSquared) <= epsilon * (Math.abs(constant) + squared + radiusSquared)
}

export function arcThroughPoints(first: Point, middle: Point, last: Point, kind: ArcKind): Curve | undefined {
  const circle = circleThroughPoints(first, middle, last)
  const frame = circle && circleFrame(circle)
  if (!circle || circle.equation.kind !== 'conic' || !frame || !frame.l) return undefined
  const angle = (point: Point) => Math.atan2(point.y - frame.focus.y, point.x - frame.focus.x)
  const start = angle(first), end = positive(angle(last) - start)
  const sweep = positive(angle(middle) - start) < end ? end : end - turn
  const range = selectArcRange({ start, sweep }, kind)
  return {
    equation: { ...circle.equation, arc: { ...range, center: frame.focus, radius: frame.l } },
    parameterization: { ...frame, range },
  }
}

// Supporting circles coincide: positive-length overlap is infinite; isolated
// shared endpoints remain finite intersections of the two closed arcs.
export function coincidentArcPoints(first: CircularArc, second: CircularArc): Point[] | null {
  const angles = [first.start, first.start + first.sweep, second.start, second.start + second.sweep]
    .map(positive).sort((a, b) => a - b)
  for (let i = 0; i < angles.length; i++) {
    const end = i + 1 < angles.length ? angles[i + 1] : angles[0] + turn
    if (end - angles[i] > epsilon && [first, second].every(arc => angleInArc((angles[i] + end) / 2, arc))) return null
  }
  return angles.filter(angle => angleInArc(angle, first) && angleInArc(angle, second))
    .map(angle => arcPoint(first, angle))
}
