/*
 * Converts conics into world-space paths and stable anchors, including degeneracies.
 * conicAnchor() chooses an intrinsic point independent of the viewport.
 * conicPaths() chooses the conic family; rotateConic() removes the mixed term and
 * provides toWorld() for local coordinates; rotatedBounds() bounds the rotated view.
 * parabolicPaths() produces parabolas or parallel lines; centeredPaths() handles
 * ellipses, hyperbolas, points, crossing lines, and empty sets.
 * hyperbolaPaths() samples separate branches using a parametric at() helper;
 * sampleCurve() builds a polyline with subdivide() refining chord error;
 * localLinePaths() converts and clips a line from the rotated coordinate system.
 */
import type { Bounds, Conic, CurvePath, Point } from './types'
import { clipLine, linePath } from './lines'
import { centeredRhs, hasParabolicTerm, parallelRoots, reduceConic, sameSign, toWorld } from './conic-analysis'

// A conic rotated into local (u, v) coordinates, where its uv term is zero.
interface LocalConic {
  uSquared: number
  vSquared: number
  uLinear: number
  vLinear: number
  constant: number
  angle: number
  epsilon: number
  bounds: Bounds
  toWorld: (u: number, v: number) => Point
}

export function conicAnchor(conic: Conic): Point | undefined {
  const axes = reduceConic(conic)
  const { a, c, d, e, f } = axes.local
  if (!a) return undefined
  const x = -d / (2 * a)
  if (Math.abs(c) <= axes.epsilon) {
    if (hasParabolicTerm(d, e)) return toWorld(axes, x, -(f + d * x / 2) / e)
    // Parallel/repeated lines use a fixed point on the positive local component.
    const root = parallelRoots(axes.local).at(-1)
    return root === undefined ? undefined : toWorld(axes, root, 0)
  }
  const y = -e / (2 * c)
  const rhs = centeredRhs(f, d * x / 2, e * y / 2)
  // Singletons and crossing lines anchor at their center/intersection.
  if (rhs === 0) return toWorld(axes, x, y)
  const r1 = rhs / a, r2 = rhs / c
  if (r1 > 0 && r2 > 0) {
    return toWorld(axes, x + Math.sqrt(r1) * Math.SQRT1_2, y + Math.sqrt(r2) * Math.SQRT1_2)
  }
  // A hyperbola uses the positive-axis vertex; empty conics have no anchor.
  if (r1 > 0) return toWorld(axes, x + Math.sqrt(r1), y)
  if (r2 > 0) return toWorld(axes, x, y + Math.sqrt(r2))
}

export function conicPaths(conic: Conic, bounds: Bounds, tolerance: number): CurvePath[] {
  const local = rotateConic(conic, bounds)
  if (Math.abs(local.vSquared) <= local.epsilon) return parabolicPaths(local, bounds)
  return centeredPaths(local, bounds, tolerance)
}

function rotateConic(q: Conic, bounds: Bounds): LocalConic {
  const axes = reduceConic(q)
  const { a, c, d, e, f } = axes.local
  return {
    uSquared: a, vSquared: c, angle: axes.angle, epsilon: axes.epsilon, constant: f,
    uLinear: d, vLinear: e,
    bounds: rotatedBounds(bounds, axes.cos, axes.sin),
    toWorld: (u, v) => toWorld(axes, u, v),
  }
}

function rotatedBounds(bounds: Bounds, cos: number, sin: number): Bounds {
  const corners = [
    [bounds.left, bounds.bottom], [bounds.left, bounds.top],
    [bounds.right, bounds.bottom], [bounds.right, bounds.top],
  ].map(([x, y]) => ({ u: cos * x + sin * y, v: -sin * x + cos * y }))
  return {
    left: Math.min(...corners.map(p => p.u)),
    right: Math.max(...corners.map(p => p.u)),
    bottom: Math.min(...corners.map(p => p.v)),
    top: Math.max(...corners.map(p => p.v)),
  }
}

function parabolicPaths(q: LocalConic, bounds: Bounds): CurvePath[] {
  const u0 = -q.uLinear / (2 * q.uSquared)
  const constant = q.constant + q.uLinear * u0 / 2
  if (hasParabolicTerm(q.uLinear, q.vLinear)) {
    // v = k(u-u0)² + v0 is an exact quadratic Bézier.
    const k = -q.uSquared / q.vLinear
    const v0 = -constant / q.vLinear
    const { left, right } = q.bounds
    return [{
      kind: 'quadratic',
      // Signed arc length from the vertex, independent of the clipping bounds.
      dashOffset: parabolaLength(left - u0, k),
      start: q.toWorld(left, k * (left - u0) ** 2 + v0),
      control: q.toWorld((left + right) / 2, k * (left - u0) * (right - u0) + v0),
      end: q.toWorld(right, k * (right - u0) ** 2 + v0),
    }]
  }
  // Degenerate parabola: parallel lines, a repeated line, or an empty set.
  return parallelRoots({ a: q.uSquared, b: 0, c: 0, d: q.uLinear, e: 0, f: q.constant })
    .flatMap(root => localLinePaths(q, bounds, root, 0, 0, 1))
}

function centeredPaths(q: LocalConic, bounds: Bounds, tolerance: number): CurvePath[] {
  const u0 = -q.uLinear / (2 * q.uSquared)
  const v0 = -q.vLinear / (2 * q.vSquared)
  const rhs = centeredRhs(q.constant, q.uLinear * u0 / 2, q.vLinear * v0 / 2)
  if (rhs === 0) {
    if (sameSign(q.uSquared, q.vSquared)) return [{ kind: 'point', point: q.toWorld(u0, v0) }]
    const slope = Math.sqrt(-q.uSquared / q.vSquared)
    return [
      ...localLinePaths(q, bounds, u0, v0, 1, slope),
      ...localLinePaths(q, bounds, u0, v0, 1, -slope),
    ]
  }
  const r1 = rhs / q.uSquared
  const r2 = rhs / q.vSquared
  if (r1 > 0 && r2 > 0) {
    return [{ kind: 'ellipse', center: q.toWorld(u0, v0), rx: Math.sqrt(r1), ry: Math.sqrt(r2), angle: q.angle }]
  }
  if (r1 < 0 && r2 < 0) return []
  return hyperbolaPaths(q, u0, v0, r1, r2, tolerance)
}

function hyperbolaPaths(q: LocalConic, u0: number, v0: number, r1: number, r2: number, tolerance: number): CurvePath[] {
  const horizontal = r1 > 0
  const rx = Math.sqrt(Math.abs(r1))
  const ry = Math.sqrt(Math.abs(r2))
  const { left, right, bottom, top } = q.bounds
  const min = horizontal ? Math.asinh((bottom - v0) / ry) : Math.asinh((left - u0) / rx)
  const max = horizontal ? Math.asinh((top - v0) / ry) : Math.asinh((right - u0) / rx)
  // Each branch is a separate path so asymptotes are never connected.
  return [-1, 1].map(sign => {
    const at = (t: number) => q.toWorld(
      u0 + rx * (horizontal ? sign * Math.cosh(t) : Math.sinh(t)),
      v0 + ry * (horizontal ? Math.sinh(t) : sign * Math.cosh(t)),
    )
    return { kind: 'polyline', ...sampleCurve(at, min, max, tolerance) }
  })
}

function parabolaLength(x: number, k: number): number {
  if (!k) return x
  const slope = 2 * k * x
  return x * Math.hypot(1, slope) / 2 + Math.asinh(slope) / (4 * k)
}

function sampleCurve(at: (t: number) => Point, min: number, max: number, tolerance: number): { points: Point[]; dashOffset: number } {
  // Integer parameter intervals and their subdivisions stay fixed during panning.
  // Include the vertex to measure the same polygonal arc length on every frame.
  const first = Math.floor(Math.min(0, min)), last = Math.ceil(Math.max(0, max))
  const points: Point[] = []
  let length = 0, origin = 0, start = 0
  function subdivide(t0: number, p: Point, t1: number, r: Point, depth: number) {
    const tm = (t0 + t1) / 2
    const middle = at(tm)
    // Estimate chord error in world units, including at the vertex.
    const error = Math.hypot(middle.x - (p.x + r.x) / 2, middle.y - (p.y + r.y) / 2)
    if (error > tolerance && depth < 16) {
      subdivide(t0, p, tm, middle, depth + 1)
      subdivide(tm, middle, t1, r, depth + 1)
    } else {
      const chord = Math.hypot(r.x - p.x, r.y - p.y)
      if (t1 > min && t0 < max) {
        if (!points.length) {
          const first = t0 < min ? at(min) : p
          points.push(first)
          // A clipped end stays exactly on the curve; compensate its short
          // partial chord so all subsequent stable vertices keep their phase.
          start = length + chord - Math.hypot(r.x - first.x, r.y - first.y)
        }
        points.push(t1 > max ? at(max) : r)
      }
      length += chord
    }
  }
  for (let t = first; t < last; t++) {
    if (t === 0) origin = length
    subdivide(t, at(t), t + 1, at(t + 1), 0)
  }
  if (last === 0) origin = length
  return { points, dashOffset: start - origin }
}

function localLinePaths(q: LocalConic, bounds: Bounds, u: number, v: number, tu: number, tv: number): CurvePath[] {
  const p = q.toWorld(u, v)
  const tangent = q.toWorld(tu, tv)
  const segment = clipLine({ a: -tangent.y, b: tangent.x, c: -tangent.y * p.x + tangent.x * p.y }, bounds)
  return segment ? [linePath(segment)] : []
}
