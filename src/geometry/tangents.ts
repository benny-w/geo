/* Tangent contacts are conic/polar intersections. Real line components contribute
 * their supporting line only when it passes through the supplied point. Isolated
 * points and empty curves have no tangent direction. All results are infinite lines. */
import { components, intersectionPoints } from './intersections'
import { lineThroughPoints } from './lines'
import { polarLine } from './polarity'
import { withinArc } from './arcs'
import type { Curve, Line, LineCurve, Point, Tangency } from './types'

export function tangentLine(point: Point, normal: Line): LineCurve | undefined {
  const scale = Math.hypot(normal.a, normal.b)
  if (!scale || !Number.isFinite(scale)) return undefined
  const a = normal.a / scale, b = normal.b / scale
  return {
    equation: { kind: 'line', line: { a, b, c: a * point.x + b * point.y } },
    parameterization: { kind: 'line', origin: point, direction: { x: -b, y: a } },
  }
}

export function tangentLines(point: Point, source: Curve): Tangency[] {
  const results: Tangency[] = []
  for (const part of components(source.equation)) {
    if (part.kind === 'point') continue
    if (part.kind === 'line') {
      const { a, b, c } = part.line
      if (Math.abs(a * point.x + b * point.y - c) > 128 * Number.EPSILON *
        (Math.hypot(a, b) * Math.hypot(point.x, point.y) + Math.abs(c))) continue
      const curve = tangentLine(point, part.line)
      if (curve) results.push({ contact: point, curve })
      continue
    }
    const q = part.conic
    const polar = polarLine(point, q)
    if (!polar) continue
    const terms = [q.a * point.x * point.x, q.b * point.x * point.y,
      q.c * point.y * point.y, q.d * point.x, q.e * point.y, q.f]
    if (Math.abs(terms.reduce((sum, term) => sum + term, 0)) <=
      128 * Number.EPSILON * terms.reduce((sum, term) => sum + Math.abs(term), 0)) {
      // On the conic, the polar is already the tangent. Avoid splitting a double
      // contact into two nearby roots through coordinate roundoff.
      const curve = tangentLine(point, polar)
      if (curve) results.push({ contact: point, curve })
      continue
    }
    const contacts = intersectionPoints(part, { kind: 'line', line: polar }) ?? []
    for (const contact of contacts) {
      // Joining the contact to P avoids amplifying contact roundoff in the gradient.
      const normal = lineThroughPoints(point, contact)
      const curve = normal && tangentLine(point, normal)
      if (curve) results.push({ contact, curve })
    }
  }
  const arc = source.equation.kind === 'conic' ? source.equation.arc : undefined
  return results.filter(item => withinArc(item.contact, arc))
}
