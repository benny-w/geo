/* Apollonius circles via signed distances. Subtracting circle equations leaves
 * linear constraints in (x,y,r), followed by one quadratic. Shift and scale
 * inputs before elimination; only finite, positive-radius circles are returned. */
import { circleWithRadius } from './circles'
import { centeredRhs, hasParabolicTerm, parallelRoots, reduceConic, sameSign, toWorld } from './conic-analysis'
import { realRoots } from './polynomial-roots'
import type { Curve, Line, Point } from './types'

export type ApolloniusObject = { kind: 'circle'; center: Point; radius: number } | { kind: 'line'; line: Line }
export interface ApolloniusCircle { center: Point; radius: number; curve: Curve }
type Vector = number[]
const tolerance = 256 * Number.EPSILON
const lorentz = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] - a[2] * b[2]

// Reduced affine solution space of a small linear system, including parallel and
// coincident constraints. Null means inconsistent, not an infinite family.
function affine(rows: number[][]): { origin: Vector; basis: Vector[] } | null {
  const matrix = rows.map(row => {
    const size = Math.max(...row.slice(0, 3).map(Math.abs)) || 1
    return row.map(v => v / size)
  })
  const pivots: number[] = []
  for (let col = 0; col < 3; col++) {
    let pivot = pivots.length
    for (let i = pivot + 1; i < matrix.length; i++) if (Math.abs(matrix[i][col]) > Math.abs(matrix[pivot]?.[col] ?? 0)) pivot = i
    if (Math.abs(matrix[pivot]?.[col] ?? 0) <= tolerance) continue
    const row = pivots.length
    ;[matrix[row], matrix[pivot]] = [matrix[pivot], matrix[row]]
    const divisor = matrix[row][col]
    matrix[row] = matrix[row].map(v => v / divisor)
    for (let i = 0; i < matrix.length; i++) {
      if (i === row) continue
      const factor = matrix[i][col]
      matrix[i] = matrix[i].map((v, j) => v - factor * matrix[row][j])
    }
    pivots.push(col)
  }
  if (matrix.slice(pivots.length).some(row => Math.abs(row[3]) > tolerance)) return null
  const origin = [0, 0, 0]
  pivots.forEach((col, i) => { origin[col] = matrix[i][3] })
  const basis = [0, 1, 2].filter(col => !pivots.includes(col)).map(col => {
    const v = [0, 0, 0]; v[col] = 1
    pivots.forEach((pivot, i) => { v[pivot] = -matrix[i][col] })
    return v
  })
  return { origin, basis }
}

// A rank-deficient system leaves a conic of centers/radii. Determine whether it
// has positive radii analytically, including empty conics and isolated solutions.
function family(origin: Vector, basis: Vector[], base: Vector): Vector[] | null {
  if (basis.length > 2) return null
  const [u, v] = basis, shifted = origin.map((x, i) => x - base[i])
  const q = { a: lorentz(u, u), b: 2 * lorentz(u, v), c: lorentz(v, v),
    d: 2 * lorentz(u, shifted), e: 2 * lorentz(v, shifted), f: lorentz(shifted, shifted) }
  const axes = reduceConic(q), { a, c, d, e, f } = axes.local
  const p = u[2] * axes.cos + v[2] * axes.sin
  const t = -u[2] * axes.sin + v[2] * axes.cos
  const at = (x: number, y: number) => {
    const world = toWorld(axes, x, y)
    return origin.map((n, i) => n + u[i] * world.x + v[i] * world.y)
  }
  if (!a) {
    if (d || e) {
      const row = Math.abs(d) > Math.abs(e) ? [-f / d, 0] : [0, -f / e]
      const max = Math.abs(p * e - t * d) > tolerance ? Infinity : origin[2] + p * row[0] + t * row[1]
      return max > tolerance ? null : []
    }
    return Math.abs(f) <= tolerance && (p || t || origin[2] > tolerance) ? null : []
  }
  const x = -d / (2 * a)
  if (Math.abs(c) <= axes.epsilon) {
    if (hasParabolicTerm(d, e)) {
      const k = -a / e, y = -(f + d * x / 2) / e
      const quadratic = t * k, linear = p
      const max = quadratic < 0 ? origin[2] + p * x + t * y - linear * linear / (4 * quadratic) :
        quadratic > 0 || linear ? Infinity : origin[2] + t * y
      return max > tolerance ? null : []
    }
    const roots = parallelRoots(axes.local)
    const max = roots.length ? t ? Infinity : Math.max(...roots.map(x => origin[2] + p * x)) : -Infinity
    return max > tolerance ? null : []
  }
  const y = -e / (2 * c), rhs = centeredRhs(f, d * x / 2, e * y / 2)
  const centerRadius = origin[2] + p * x + t * y
  if (sameSign(a, c)) {
    if (rhs / a < 0) return []
    if (!rhs) return centerRadius > tolerance ? [at(x, y)] : []
    const max = centerRadius + Math.hypot(p * Math.sqrt(rhs / a), t * Math.sqrt(rhs / c))
    return max > tolerance ? null : []
  }
  return p || t || centerRadius > tolerance ? null : []
}

export function apolloniusCircles(objects: readonly ApolloniusObject[]): ApolloniusCircle[] | null {
  const anchors = objects.map(object => object.kind === 'circle' ? object.center : (() => {
    const { a, b, c } = object.line, norm = a * a + b * b
    return { x: a * c / norm, y: b * c / norm }
  })())
  const offset = anchors[0]
  const scale = Math.max(...anchors.map(p => Math.hypot(p.x - offset.x, p.y - offset.y)),
    ...objects.map(o => o.kind === 'circle' ? o.radius : 0)) || 1
  const local = objects.map(object => {
    if (object.kind === 'circle') return { ...object,
      center: { x: (object.center.x - offset.x) / scale, y: (object.center.y - offset.y) / scale }, radius: object.radius / scale }
    const { a, b, c } = object.line, norm = Math.hypot(a, b)
    return { ...object, line: { a: a / norm, b: b / norm, c: (c - a * offset.x - b * offset.y) / (norm * scale) } }
  })
  const result: ApolloniusCircle[] = []
  for (let mask = 0; mask < 8; mask++) {
    const signs = local.map((_, i) => mask & (1 << i) ? -1 : 1)
    // Points have no sign; suppress duplicate sign systems.
    if (local.some((o, i) => o.kind === 'circle' && !o.radius && signs[i] < 0)) continue
    const circular = local.flatMap((o, i) => o.kind === 'circle' ? [{ ...o, sign: signs[i] }] : [])
    const rows = local.flatMap((o, i) => o.kind === 'line' ? [[o.line.a, o.line.b, -signs[i], o.line.c]] : [])
    const first = circular[0]
    for (const other of circular.slice(1)) {
      rows.push([2 * (other.center.x - first.center.x), 2 * (other.center.y - first.center.y),
        2 * (other.sign * other.radius - first.sign * first.radius),
        other.center.x ** 2 + other.center.y ** 2 - other.radius ** 2 -
        (first.center.x ** 2 + first.center.y ** 2 - first.radius ** 2)])
    }
    const space = affine(rows)
    if (!space) continue
    const { origin, basis } = space
    let candidates: Vector[] | null
    if (!first) {
      candidates = basis.length ? (basis.some(v => Math.abs(v[2]) > tolerance) || origin[2] > tolerance ? null : []) : [origin]
    } else {
      const base = [first.center.x, first.center.y, -first.sign * first.radius]
      const shifted = origin.map((x, i) => x - base[i])
      if (basis.length > 1) candidates = family(origin, basis, base)
      else if (!basis.length) candidates = Math.abs(lorentz(shifted, shifted)) <= tolerance ? [origin] : []
      else {
        const v = basis[0]
        const coefficients = [lorentz(shifted, shifted), 2 * lorentz(v, shifted), lorentz(v, v)]
        const magnitude = Math.max(...coefficients.map(Math.abs))
        if (magnitude <= tolerance) candidates = Math.abs(v[2]) > tolerance || origin[2] > tolerance ? null : []
        else candidates = realRoots(coefficients.map(c => Math.abs(c) <= tolerance * magnitude ? 0 : c))
          .map(t => origin.map((n, i) => n + t * v[i]))
      }
    }
    if (candidates === null) return null
    candidates.forEach(([x, y, radius]) => {
      if (!(radius > tolerance) || ![x, y, radius].every(Number.isFinite)) return
      // Squared equations include coincident circles; those are not tangencies.
      if (!local.every(o => o.kind === 'line' ? Math.abs(Math.abs(o.line.a * x + o.line.b * y - o.line.c) - radius) <= 1e-7 * Math.max(1, radius) :
        (() => {
          const distance = Math.hypot(x - o.center.x, y - o.center.y)
          return (!o.radius || distance > tolerance || Math.abs(radius - o.radius) > tolerance) &&
            Math.min(Math.abs(distance - radius - o.radius), Math.abs(distance - Math.abs(radius - o.radius))) <= 1e-7 * Math.max(1, radius, o.radius)
        })())) return
      if (result.some(o => Math.hypot(o.center.x - (offset.x + x * scale), o.center.y - (offset.y + y * scale), o.radius - radius * scale) <= 1e-8 * scale * Math.max(1, radius))) return
      const center = { x: offset.x + x * scale, y: offset.y + y * scale }, r = radius * scale
      const curve = circleWithRadius(center, r)
      if (!Object.values(curve.equation.kind === 'conic' ? curve.equation.conic : {}).every(Number.isFinite)) return
      result.push({ center, radius: r, curve })
    })
  }
  return result.sort((a, b) => a.radius - b.radius || a.center.x - b.center.x || a.center.y - b.center.y)
}
