/*
 * Intersects implicit lines and quadratic curves in world coordinates.
 * intersectionPoints() decomposes degenerate conics, intersects component pairs,
 * applies segment and ray inequalities and deduplicates points while preserving solver root order;
 * null denotes infinitely many points, including segments and rays with positive-length overlap.
 * components() shares empty sets, singleton points, and real line factors with tangents.
 * intersect() dispatches component pairs; lineConic() substitutes a line parameter;
 * conicConic() eliminates y with a quartic resultant after a conditioning rotation.
 * rotate() changes coordinates; contains() validates real candidate points;
 * multiply()/subtract() perform the small polynomial operations for elimination.
 */
import type { Conic, Equation, Line, Point } from './types'
import { clipLine, restrictedBounds, withinRange } from './lines'
import { invertPoint, sameInversion, withinImage } from './inversion'
import { realRoots } from './polynomial-roots'
import { arcSharesCircle, sameCircle, coincidentArcPoints, withinArc } from './arcs'
import { centeredRhs, hasParabolicTerm, parallelRoots, reduceConic, sameSign, toWorld } from './conic-analysis'
import { conditionTolerance } from './conditions'

const epsilon = 128 * Number.EPSILON
const pointTolerance = 1e-8

type Component = Equation | { kind: 'point'; point: Point }

function normalized(q: Conic): Conic {
  const scale = Math.max(...Object.values(q).map(Math.abs)) * Math.sign(q.a || q.b || q.c || q.d || q.e || q.f)
  return { a: q.a / scale, b: q.b / scale, c: q.c / scale, d: q.d / scale, e: q.e / scale, f: q.f / scale }
}

function compareConics(p: Conic, q: Conic): number {
  return p.a - q.a || p.b - q.b || p.c - q.c || p.d - q.d || p.e - q.e || p.f - q.f
}

export function intersectionPoints(first: Equation, second: Equation): Point[] | null {
  if (first.image && second.image && sameInversion(first.image.inversion, second.image.inversion)) {
    const original = intersectionPoints(first.image.source, second.image.source)
    return original?.flatMap(point => {
      const image = invertPoint(point, first.image!.inversion)
      return image ? [image] : []
    }) ?? null
  }
  const points: Point[] = []
  const firstRange = first.kind === 'line' ? first.inequality : undefined
  const secondRange = second.kind === 'line' ? second.inequality : undefined
  const firstArc = first.kind === 'conic' ? first.arc : undefined
  const secondArc = second.kind === 'conic' ? second.arc : undefined
  const sharedCircle = firstArc && secondArc ? sameCircle(firstArc, secondArc) :
    firstArc && second.kind === 'conic' ? arcSharesCircle(firstArc, second.conic) :
    secondArc && first.kind === 'conic' ? arcSharesCircle(secondArc, first.conic) : false
  const componentSets = [components(first), components(second)]
  // Canonical traversal also keeps pairs of degenerate conics ordered on argument swaps.
  if (first.kind === 'conic' && second.kind === 'conic' &&
    compareConics(normalized(first.conic), normalized(second.conic)) > 0) componentSets.reverse()
  for (const a of componentSets[0]) {
    for (const b of componentSets[1]) {
      let found = sharedCircle ? (firstArc && secondArc ? coincidentArcPoints(firstArc, secondArc) : null) : intersect(a, b)
      if (found === null && a.kind === 'conic' && b.kind === 'conic' && firstArc && secondArc) {
        found = coincidentArcPoints(firstArc, secondArc)
      }
      if (found === null) {
        if (a.kind !== 'line' || (!firstRange && !secondRange)) return null
        const bounds = restrictedBounds(restrictedBounds({
          left: -Infinity, right: Infinity, bottom: -Infinity, top: Infinity,
        }, firstRange), secondRange)
        const overlap = clipLine(a.line, bounds)
        if (!overlap) continue
        if (overlap[0].x !== overlap[1].x || overlap[0].y !== overlap[1].y) return null
        found = [overlap[0]]
      }
      points.push(...found.filter(point => withinRange(point, firstRange) && withinRange(point, secondRange) &&
        withinArc(point, firstArc) && withinArc(point, secondArc) && withinImage(first, point) && withinImage(second, point)))
    }
  }
  // The solvers emit ascending roots; keep that order through filtering and deduplication.
  const anchor = points.reduce((first, point) =>
    point.x < first.x || (point.x === first.x && point.y < first.y) ? point : first, points[0])
  // Cluster relative to the intersection set's size. A world offset alone must
  // not merge distinct roots; only coordinate roundoff grows with that offset.
  const extent = points.reduce((size, point) => Math.max(size,
    Math.hypot(point.x - anchor.x, point.y - anchor.y)), 0)
  return points.filter((point, index) => points.slice(0, index).every(other =>
    Math.hypot(point.x - other.x, point.y - other.y) > pointTolerance * extent + epsilon *
      Math.max(Math.hypot(point.x, point.y), Math.hypot(other.x, other.y))))
}

export function components(equation: Equation): Component[] {
  if (equation.kind === 'line') return [equation]
  const q = equation.conic
  const axes = reduceConic(equation.conic)
  return classify(axes.local, axes.cos, axes.sin, q, axes.epsilon)
}

function classify(q: Conic, cos: number, sin: number, original: Conic, rankTolerance: number): Component[] {
  const world = (x: number, y: number): Point => ({ x: cos * x - sin * y, y: sin * x + cos * y })
  const line = (a: number, b: number, c: number): Component => ({
    kind: 'line', line: { a: cos * a - sin * b, b: sin * a + cos * b, c },
  })
  const x = -q.d / (2 * q.a)
  if (Math.abs(q.c) <= rankTolerance) {
    if (hasParabolicTerm(q.d, q.e)) {
      return [{ kind: 'conic', conic: original }]
    }
    const roots = parallelRoots(q)
    return roots.map(root => line(1, 0, root))
  }
  const y = -q.e / (2 * q.c)
  const rhs = centeredRhs(q.f, q.d * x / 2, q.e * y / 2)
  if (rhs === 0) {
    if (sameSign(q.a, q.c)) return [{ kind: 'point', point: world(x, y) }]
    const slope = Math.sqrt(-q.a / q.c)
    return [line(slope, 1, slope * x + y), line(-slope, 1, -slope * x + y)]
  }
  if (sameSign(q.a, q.c) && !sameSign(rhs, q.a)) return []
  return [{ kind: 'conic', conic: original }]
}

function contains(component: Component, p: Point): boolean {
  if (component.kind === 'point') return Math.hypot(component.point.x - p.x, component.point.y - p.y) <=
    epsilon * Math.max(Math.hypot(component.point.x, component.point.y), Math.hypot(p.x, p.y))
  if (component.kind === 'line') {
    const { a, b, c } = component.line
    return Math.abs(a * p.x + b * p.y - c) <= epsilon *
      (Math.hypot(a, b) * Math.hypot(p.x, p.y) + Math.abs(c))
  }
  const terms = [component.conic.a * p.x * p.x, component.conic.b * p.x * p.y, component.conic.c * p.y * p.y,
    component.conic.d * p.x, component.conic.e * p.y, component.conic.f]
  return Math.abs(terms.reduce((a, b) => a + b, 0)) <= 1e-9 * terms.reduce((sum, value) => sum + Math.abs(value), 0)
}

function intersect(a: Component, b: Component): Point[] | null {
  if (a.kind === 'point') return contains(b, a.point) ? [a.point] : []
  if (b.kind === 'point') return contains(a, b.point) ? [b.point] : []
  if (a.kind === 'line' && b.kind === 'line') {
    const p = a.line, q = b.line
    const determinant = p.a * q.b - p.b * q.a
    if (Math.abs(determinant) <= epsilon * Math.hypot(p.a, p.b) * Math.hypot(q.a, q.b)) {
      const origin = Math.abs(p.a) > Math.abs(p.b) ? { x: p.c / p.a, y: 0 } : { x: 0, y: p.c / p.b }
      const offset = q.a * origin.x + q.b * origin.y - q.c
      const magnitude = Math.abs(q.a * origin.x) + Math.abs(q.b * origin.y) + Math.abs(q.c)
      return Math.abs(offset) <= epsilon * magnitude ? null : []
    }
    return [{ x: (p.c * q.b - p.b * q.c) / determinant, y: (p.a * q.c - p.c * q.a) / determinant }]
  }
  if (a.kind === 'line' && b.kind === 'conic') return lineConic(a.line, b.conic)
  if (a.kind === 'conic' && b.kind === 'line') return lineConic(b.line, a.conic)
  return conicConic((a as Extract<Component, { kind: 'conic' }>).conic, (b as Extract<Component, { kind: 'conic' }>).conic)
}

function lineConic(line: Line, q: Conic): Point[] {
  // Solve near the conic's center/vertex, avoiding a false tangent caused by
  // subtracting large world-coordinate terms in the quadratic discriminant.
  const axes = reduceConic(q)
  const { a, c, d, e, f } = axes.local
  const parabolic = Math.abs(c) <= axes.epsilon
  const cx = -d / (2 * a)
  const cy = parabolic ? -(f + d * cx / 2) / e : -e / (2 * c)
  // Carry completing-square roundoff into the double-root test below, rather
  // than treating the resulting constant as an exact polynomial coefficient.
  const constantTerms = parabolic ? [0] : [f, d * cx / 2, e * cy / 2]
  const constant = -centeredRhs(...constantTerms)
  const linearY = parabolic ? e : 0
  const quadraticY = parabolic ? 0 : c
  const la = line.a * axes.cos + line.b * axes.sin
  const lb = -line.a * axes.sin + line.b * axes.cos
  const norm = Math.hypot(line.a, line.b)
  const u = -lb / norm, v = la / norm
  const distance = (la * cx + lb * cy - line.c) / norm
  const x = -la / norm * distance, y = -lb / norm * distance
  const coefficients = [
    -centeredRhs(a * x * x, quadraticY * y * y, linearY * y, constant),
    -centeredRhs(2 * a * x * u, 2 * quadraticY * y * v, linearY * v),
    -centeredRhs(a * u * u, quadraticY * v * v),
  ]
  const scale = Math.max(...coefficients.map(Math.abs))
  const [c0, c1, c2] = coefficients.map(value => value / scale)
  const constantError = 8 * Number.EPSILON * constantTerms.reduce((sum, term) => sum + Math.abs(term), 0) / scale
  const doubleRoot = c2 !== 0 && Math.abs(c1 * c1 - 4 * c2 * c0) <= 4 * Math.abs(c2) * constantError
  const roots = doubleRoot ? [-c1 / (2 * c2)] : realRoots(coefficients)
  return roots.map(t => toWorld(axes, cx + x + t * u, cy + y + t * v))
}

function rotate(q: Conic, cos: number, sin: number): Conic {
  return {
    a: q.a * cos * cos + q.b * cos * sin + q.c * sin * sin,
    b: 2 * (q.c - q.a) * cos * sin + q.b * (cos * cos - sin * sin),
    c: q.a * sin * sin - q.b * cos * sin + q.c * cos * cos,
    d: q.d * cos + q.e * sin, e: -q.d * sin + q.e * cos, f: q.f,
  }
}

function multiply(a: number[], b: number[]): number[] {
  const result = Array(a.length + b.length - 1).fill(0) as number[]
  a.forEach((x, i) => b.forEach((y, j) => { result[i + j] += x * y }))
  return result
}

function subtract(a: number[], b: number[]): number[] {
  return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] ?? 0) - (b[i] ?? 0))
}

// A solved tangency can retain a small accepted residual. Testing the center
// distance avoids amplifying that error in a quartic double root, which
// can otherwise disappear or split into two visibly less accurate contacts.
function circleContact(first: Conic, second: Conic): Point | undefined {
  const circles = [first, second].map(q => {
    if (q.b !== 0 || q.a !== q.c || !q.a) return undefined
    const { a, d, e, f } = reduceConic(q).local
    const x = -d / (2 * a), y = -e / (2 * a)
    const radius = Math.sqrt(centeredRhs(f, d * x / 2, e * y / 2) / a)
    return radius > 0 && Number.isFinite(radius) ? { x, y, radius } : undefined
  })
  const [a, b] = circles
  if (!a || !b) return undefined
  const dx = b.x - a.x, dy = b.y - a.y, distance = Math.hypot(dx, dy)
  if (!distance || !Number.isFinite(distance)) return undefined
  const scale = Math.max(distance, a.radius, b.radius)
  const externalGap = distance / scale - a.radius / scale - b.radius / scale
  const difference = Math.abs(a.radius - b.radius)
  // Using the center separation here keeps nearly concentric equal circles
  // from becoming a spurious internal tangency merely because both are large.
  const internalGap = (distance - difference) / Math.max(distance, difference)
  // Match IsTangent's smooth combination of the external and internal gaps.
  // A restriction accepted within its tolerance must yield a contact here too.
  const magnitude = Math.hypot(externalGap, internalGap)
  if (magnitude && Math.abs(externalGap * internalGap) / magnitude > conditionTolerance) return undefined
  const external = Math.abs(externalGap) <= Math.abs(internalGap)
  const sign = external || a.radius > b.radius ? 1 : -1
  const firstRadius = sign * a.radius, secondRadius = external ? -b.radius : sign * b.radius
  const x = (a.x + dx / distance * firstRadius) / 2 + (b.x + dx / distance * secondRadius) / 2
  const y = (a.y + dy / distance * firstRadius) / 2 + (b.y + dy / distance * secondRadius) / 2
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : undefined
}

function conicConic(first: Conic, second: Conic): Point[] | null {
  // Canonical input order keeps the numerical calculation identical on argument swaps.
  const [a, b] = [normalized(first), normalized(second)].sort(compareConics)
  const av = Object.values(a), bv = Object.values(b)
  if ([1, -1].some(sign => av.every((value, i) => Math.abs(value - sign * bv[i]) <=
    epsilon * Math.max(Math.abs(value), Math.abs(bv[i]))))) return null
  const contact = circleContact(a, b)
  if (contact) return [contact]
  // Keep both y² coefficients away from zero before forming the resultant.
  const angle = [0, Math.PI / 8, Math.PI / 4, 3 * Math.PI / 8].reduce((best, candidate) => {
    const score = (t: number) => Math.min(Math.abs(rotate(a, Math.cos(t), Math.sin(t)).c), Math.abs(rotate(b, Math.cos(t), Math.sin(t)).c))
    return score(candidate) > score(best) ? candidate : best
  }, 0)
  const cos = Math.cos(angle), sin = Math.sin(angle)
  const p = rotate(a, cos, sin), q = rotate(b, cos, sin)
  const A = [p.c], B = [p.e, p.b], C = [p.f, p.d, p.a]
  const D = [q.c], E = [q.e, q.b], F = [q.f, q.d, q.a]
  const afcd = subtract(multiply(A, F), multiply(C, D))
  const aebd = subtract(multiply(A, E), multiply(B, D))
  const bfce = subtract(multiply(B, F), multiply(C, E))
  const resultant = subtract(multiply(afcd, afcd), multiply(aebd, bfce))
  const points: Point[] = []
  for (const x of realRoots(resultant)) {
    for (const y of realRoots([p.a * x * x + p.d * x + p.f, p.b * x + p.e, p.c])) {
      const point = { x: cos * x - sin * y, y: sin * x + cos * y }
      if (contains({ kind: 'conic', conic: a }, point) && contains({ kind: 'conic', conic: b }, point)) points.push(point)
    }
  }
  return points
}
