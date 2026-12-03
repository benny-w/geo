/* Common tangents of real conics. A focus-angle frame gives tangent normals
 * (e+cos(t))U+sin(t)V with offset l from the focus. Substitution in the second
 * conic's dual equation yields a quartic in tan(t/2). The omitted angle pi is
 * checked separately. Only tangents with finite real contacts on both survive. */
import { centeredRhs } from './conic-analysis'
import { circleFrame, isExternalTangent } from './circles'
import { angleInArc, arcFromFrame, sameCircle, coincidentArcPoints } from './arcs'
import { components, intersectionPoints } from './intersections'
import { parameterizeEquation } from './parameterization'
import { polarLine } from './polarity'
import { polarPoint } from './polar-conics'
import { realRoots } from './polynomial-roots'
import { tangentLine } from './tangents'
import type { Curve, Equation, Line, Point, PolarConic, Tangency } from './types'

const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y

function squareTerms(p: readonly number[], coefficient: number): number[] {
  return p.flatMap((value, i) => coefficient - i >= 0 && coefficient - i < p.length
    ? [value * p[coefficient - i]] : [])
}

function properTangents(first: PolarConic, second: PolarConic): Tangency[] | null {
  const firstArc = arcFromFrame(first), secondArc = arcFromFrame(second)
  if ((firstArc || secondArc) && !first.eccentricity && !second.eccentricity &&
    sameCircle({ center: first.focus, radius: first.l }, { center: second.focus, radius: second.l })) {
    if (!firstArc || !secondArc) return null
    const contacts = coincidentArcPoints(firstArc, secondArc)
    return contacts?.flatMap(contact => {
      const curve = tangentLine(contact, { a: contact.x - first.focus.x, b: contact.y - first.focus.y, c: 0 })
      return curve ? [{ contact, curve }] : []
    }) ?? null
  }
  const delta = { x: first.focus.x - second.focus.x, y: first.focus.y - second.focus.y }
  const scale = Math.max(Math.abs(first.l), Math.abs(second.l), Math.hypot(delta.x, delta.y))
  const eScale = Math.max(1, second.eccentricity), nScale = Math.max(1, first.eccentricity)
  const l1 = first.l / scale / nScale, l2 = second.l / scale / eScale
  const e2 = second.eccentricity / eScale
  const x = [(2 - first.oneMinusE) * first.u.x / nScale, 2 * first.v.x / nScale, -first.oneMinusE * first.u.x / nScale]
  const y = [(2 - first.oneMinusE) * first.u.y / nScale, 2 * first.v.y / nScale, -first.oneMinusE * first.u.y / nScale]
  const k = x.map((value, i) => value * (delta.x / scale) + y[i] * (delta.y / scale) + (i === 1 ? 0 : l1))
  const r = x.map((value, i) => l2 * (value * second.u.x + y[i] * second.u.y) - e2 * k[i])
  const s = x.map((value, i) => l2 * (value * second.v.x + y[i] * second.v.y))
  const w = k.map(value => value / eScale)
  const polynomial = Array.from({ length: 5 }, (_, i) => -centeredRhs(
    ...squareTerms(r, i), ...squareTerms(s, i), ...squareTerms(w, i).map(value => -value)))
  if (polynomial.every(value => value === 0)) return null
  const angles = [...realRoots(polynomial).map(t => 2 * Math.atan(t)), Math.PI]
  const results: Tangency[] = []
  for (const angle of angles) {
    if (first.range && !angleInArc(angle, first.range)) continue
    const contact = polarPoint(first, angle)
    if (!contact) continue
    const halfCos = angle === Math.PI ? 0 : Math.cos(angle / 2)
    const sin = 2 * Math.sin(angle / 2) * halfCos
    const u = (2 * halfCos * halfCos - first.oneMinusE) / nScale, v = sin / nScale
    const normal = { x: first.u.x * u + first.v.x * v, y: first.u.y * u + first.v.y * v }
    const offset = dot(normal, { x: delta.x / scale, y: delta.y / scale }) + l1
    const a = l2 * dot(normal, second.u) - e2 * offset
    const b = l2 * dot(normal, second.v), c = offset / eScale
    if (Math.abs(a * a + b * b - c * c) > 512 * Number.EPSILON * (a * a + b * b + c * c)) continue
    if (!offset) continue
    const cos2 = second.l / scale * dot(normal, second.u) / offset - second.eccentricity
    const sin2 = second.l / scale * dot(normal, second.v) / offset
    // Dual solutions at hyperbola poles are asymptotes, with no finite contact.
    const secondAngle = Math.atan2(sin2, cos2)
    if (!polarPoint(second, secondAngle) || second.range && !angleInArc(secondAngle, second.range)) continue
    const curve = tangentLine(contact, { a: normal.x, b: normal.y, c: 0 })
    if (curve) results.push({ contact, curve })
  }
  return results
}

function parallel(first: Line, second: Line, tolerance = 1e-7): boolean {
  return Math.abs(first.a * second.b - first.b * second.a) <=
    tolerance * Math.hypot(first.a, first.b) * Math.hypot(second.a, second.b)
}

function componentTangents(line: Line, other: Equation): Tangency[] {
  const parameterization = parameterizeEquation({ kind: 'line', line })
  if (parameterization.kind !== 'line') return []
  if (other.kind === 'line') {
    const origin = parameterization.origin, q = other.line
    if (!parallel(line, q, 128 * Number.EPSILON) || Math.abs(q.a * origin.x + q.b * origin.y - q.c) >
      128 * Number.EPSILON * (Math.hypot(q.a, q.b) * Math.hypot(origin.x, origin.y) + Math.abs(q.c))) return []
    const curve = tangentLine(origin, line)
    return curve ? [{ contact: origin, curve }] : []
  }
  const contacts = intersectionPoints({ kind: 'line', line }, other) ?? []
  return contacts.flatMap(contact => {
    const polar = polarLine(contact, other.conic)
    const curve = polar && parallel(line, polar) ? tangentLine(contact, line) : undefined
    return curve ? [{ contact, curve }] : []
  })
}

export function commonTangentLines(first: Curve, second: Curve): Tangency[] | null {
  const results: Tangency[] = []
  for (const a of components(first.equation)) {
    for (const b of components(second.equation)) {
      if (a.kind === 'point' || b.kind === 'point') continue
      if (a.kind === 'line') results.push(...componentTangents(a.line, b))
      else if (b.kind === 'line') results.push(...componentTangents(b.line, a))
      else if (first.parameterization.kind === 'conic' && second.parameterization.kind === 'conic') {
        const found = properTangents(first.parameterization, second.parameterization)
        if (found === null) return null
        results.push(...found)
      }
    }
  }
  const anchor = results[0]?.contact
  const extent = results.reduce((size, { contact }) => Math.max(size,
    Math.hypot(contact.x - anchor.x, contact.y - anchor.y)), 0)
  const unique = results.filter((item, i) => results.slice(0, i).every(previous => {
    const a = item.curve.equation.line, b = previous.curve.equation.line
    if (!parallel(a, b)) return true
    const p = item.contact, q = previous.contact
    const separation = Math.abs(a.a * (p.x - q.x) + a.b * (p.y - q.y))
    return separation > 1e-7 * extent + 128 * Number.EPSILON *
      Math.max(Math.hypot(p.x, p.y), Math.hypot(q.x, q.y))
  }))
  const a = circleFrame(first), b = circleFrame(second)
  // Seed branch tracking with external circle tangents first, preserving order within each subset.
  if (a && b) unique.sort((x, y) => Number(isExternalTangent(y.curve, a, b)) - Number(isExternalTangent(x.curve, a, b)))
  return unique
}
