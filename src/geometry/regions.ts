/* Computes containment, areas, convexity, selection overlap, and interior labels. */
import { invertPoint } from './inversion'
import { regionBoundaries } from './region-paths'
import { closestPoint } from './projection'
import { pathIntersectsBounds } from './path-bounds'
import { parameterizeEquation } from './parameterization'
import { curvePaths } from './curves'
import type { Bounds, ConditionResidual, Point, Region } from './types'

export function nearestRegionBoundaryPoint(region: Region, point: Point): Point | undefined {
  if (region.image) return regionBoundaries(region).map(edge => closestPoint(edge, point)).filter((p): p is Point => !!p)
    .sort((a, b) => Math.hypot(a.x - point.x, a.y - point.y) - Math.hypot(b.x - point.x, b.y - point.y))[0]
  let nearest: Point | undefined, distance = Infinity
  for (let i = 0; i < region.points.length; i++) {
    const a = region.points[i], b = region.points[(i + 1) % region.points.length]
    let dx = b.x - a.x, dy = b.y - a.y, px = point.x - a.x, py = point.y - a.y
    if (![dx, dy, px, py].every(Number.isFinite)) {
      dx = b.x / 2 - a.x / 2; dy = b.y / 2 - a.y / 2
      px = point.x / 2 - a.x / 2; py = point.y / 2 - a.y / 2
    }
    // Normalize before dot products to support tiny edges and large coordinates.
    const scale = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(px), Math.abs(py)) || 1
    dx /= scale; dy /= scale; px /= scale; py /= scale
    const squared = dx * dx + dy * dy
    const t = squared ? Math.max(0, Math.min(1, (px * dx + py * dy) / squared)) : 0
    const candidate = { x: (1 - t) * a.x + t * b.x, y: (1 - t) * a.y + t * b.y }
    const next = Math.hypot(point.x / 2 - candidate.x / 2, point.y / 2 - candidate.y / 2)
    if (!nearest || next < distance) { nearest = candidate; distance = next }
  }
  return nearest
}

export function regionContainment(region: Region, point: Point): ConditionResidual | undefined {
  const nearest = nearestRegionBoundaryPoint(region, point)
  if (!nearest) return undefined
  const satisfied = regionContainsPoint(region, point)
  // Half-differences avoid overflow; polygon size keeps tiny regions meaningful.
  const origin = region.points[0]
  let scale = 0
  for (const p of region.points) scale = Math.max(scale, Math.hypot(p.x / 2 - origin.x / 2, p.y / 2 - origin.y / 2))
  scale ||= 1
  const distance = Math.hypot(point.x / 2 - nearest.x / 2, point.y / 2 - nearest.y / 2) / scale
  return { value: satisfied ? -distance : distance, relation: 'lessEqual', normalization: scale, power: 1, satisfied }
}

export function regionContainsPoint(region: Region, point: Point): boolean {
  if (region.disk) return Math.hypot(point.x - region.disk.center.x, point.y - region.disk.center.y) <= region.disk.radius
  if (region.image) {
    const original = invertPoint(point, region.image.inversion)
    return !!original && regionContainsPoint(region.image.source, original)
  }
  let inside = false
  for (let i = 0; i < region.points.length; i++) {
    const a = region.points[i], b = region.points[(i + 1) % region.points.length]
    let ax = a.x - point.x, ay = a.y - point.y, bx = b.x - point.x, by = b.y - point.y
    // Halving before subtraction also handles opposite finite coordinates near overflow.
    if (![ax, ay, bx, by].every(Number.isFinite)) {
      ax = a.x / 2 - point.x / 2; ay = a.y / 2 - point.y / 2
      bx = b.x / 2 - point.x / 2; by = b.y / 2 - point.y / 2
    }
    const scale = Math.max(Math.abs(ax), Math.abs(ay), Math.abs(bx), Math.abs(by))
    if (!scale) return true
    ax /= scale; ay /= scale; bx /= scale; by /= scale
    const first = ax * by, second = ay * bx, cross = first - second
    // Include closed edges, allowing only determinant roundoff rather than a world-space margin.
    if (Math.abs(cross) <= 8 * Number.EPSILON * (Math.abs(first) + Math.abs(second)) &&
      point.x >= Math.min(a.x, b.x) && point.x <= Math.max(a.x, b.x) &&
      point.y >= Math.min(a.y, b.y) && point.y <= Math.max(a.y, b.y)) return true
    // Half-open crossings count a shared vertex once and follow the canvas even-odd fill.
    if ((a.y > point.y) !== (b.y > point.y) && (cross > 0) === (b.y > a.y)) inside = !inside
  }
  return inside
}

export function regionIntersectsBounds(region: Region, bounds: Bounds): boolean {
  if (region.image) {
    const middle = { x: (bounds.left + bounds.right) / 2, y: (bounds.bottom + bounds.top) / 2 }
    return regionContainsPoint(region, middle) || regionBoundaries(region).some(edge =>
      curvePaths(edge, bounds, 1e-5).some(path => pathIntersectsBounds(path, bounds)))
  }
  // Vertices and crossings split the fill into slabs with unchanged edge order.
  // Test positive-width even-odd spans, including regions enclosing the whole box.
  const candidates = scanlineLevels(region.points)
  region.points.forEach((a, index) => {
    const b = region.points[(index + 1) % region.points.length]
    for (const x of [bounds.left, bounds.right]) {
      const t = (x - a.x) / (b.x - a.x)
      if (t > 0 && t < 1) candidates.push(a.y + t * (b.y - a.y))
    }
  })
  const levels = [bounds.bottom, ...[...new Set(candidates)]
    .filter(y => y > bounds.bottom && y < bounds.top).sort((a, b) => a - b), bounds.top]
  for (let i = 1; i < levels.length; i++) {
    const xs = crossings(region.points, (levels[i - 1] + levels[i]) / 2)
    for (let j = 1; j < xs.length; j += 2) {
      if (Math.max(xs[j - 1], bounds.left) < Math.min(xs[j], bounds.right)) return true
    }
  }
  return false
}

export function regionArea(region: Region): number {
  if (region.disk) return Math.PI * region.disk.radius ** 2
  if (region.image) return inverseRegionArea(region)
  if (region.points.length < 3) return 0
  const origin = region.points[0]
  let area = 0
  // Translate to the first vertex to avoid cancellation from large world offsets.
  // This is the shoelace sum expressed as signed triangles, including concave ones.
  for (let i = 1; i < region.points.length - 1; i++) {
    const a = region.points[i], b = region.points[i + 1]
    area += ((a.x - origin.x) * (b.y - origin.y) -
      (a.y - origin.y) * (b.x - origin.x)) / 2
  }
  return Math.abs(area)
}

export function isConvexRegion(region: Region): boolean {
  return convexityCondition(region).satisfied === true
}

export function convexityCondition(region: Region): ConditionResidual {
  const points = region.points
  const degenerate = (): ConditionResidual => ({ value: 1, complement: -1, relation: 'lessEqual', discrete: true, satisfied: false })
  if (points.length < 3) return degenerate()
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity
  for (const point of points) {
    left = Math.min(left, point.x); right = Math.max(right, point.x)
    bottom = Math.min(bottom, point.y); top = Math.max(top, point.y)
  }
  const origin = { x: left / 2 + right / 2, y: bottom / 2 + top / 2 }
  const scale = Math.max(right / 2 - left / 2, top / 2 - bottom / 2)
  if (!Number.isFinite(scale) || !scale) return degenerate()
  const local = points.map(p => ({ x: (p.x - origin.x) / scale, y: (p.y - origin.y) / scale }))
  let clockwise = -Infinity, counterclockwise = -Infinity, separation = Infinity, area = 0
  let winding = 0, consistent = true, distinct = true
  for (const [i, a] of local.entries()) {
    const b = local[(i + 1) % local.length]
    area += a.x * b.y - a.y * b.x
    for (const [j, p] of local.entries()) {
      if (j > i) {
        separation = Math.min(separation, Math.hypot(p.x - a.x, p.y - a.y))
        if (points[i].x === points[j].x && points[i].y === points[j].y) distinct = false
      }
      if (j === i || j === (i + 1) % local.length) continue
      const first = (b.x - a.x) * (p.y - a.y), second = (b.y - a.y) * (p.x - a.x)
      const side = first - second
      clockwise = Math.max(clockwise, side)
      counterclockwise = Math.max(counterclockwise, -side)
      // Roundoff-aware winding supplies the exact Boolean check; the signed
      // supporting half-planes supply feedback for both windings and negation.
      if (Math.abs(side) <= 8 * Number.EPSILON * (Math.abs(first) + Math.abs(second))) continue
      const sign = Math.sign(side)
      if (winding && sign !== winding) consistent = false
      winding = sign
    }
  }
  const support = Math.min(clockwise, counterclockwise)
  return { value: Math.max(support + 2e-8, 2e-8 - separation, 1e-12 - Math.abs(area)), complement: 2e-8 - support,
    relation: 'lessEqual', discrete: true, satisfied: consistent && distinct && winding !== 0 }
}

function crossings(points: readonly Point[], y: number): number[] {
  const xs: number[] = []
  points.forEach((a, index) => {
    const b = points[(index + 1) % points.length]
    if ((a.y > y) !== (b.y > y)) xs.push(a.x + (y - a.y) / (b.y - a.y) * (b.x - a.x))
  })
  return xs.sort((a, b) => a - b)
}

function clearance(points: readonly Point[], point: Point): number {
  const xs = crossings(points, point.y)
  if (xs.filter(x => x > point.x).length % 2 === 0) return 0
  let distance = Infinity
  points.forEach((a, index) => {
    const b = points[(index + 1) % points.length]
    const dx = b.x - a.x, dy = b.y - a.y
    const lengthSquared = dx * dx + dy * dy
    const t = lengthSquared ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared)) : 0
    distance = Math.min(distance, Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy))
  })
  return distance
}

function centroid(points: readonly Point[]): Point {
  let area = 0, x = 0, y = 0
  points.forEach((a, index) => {
    const b = points[(index + 1) % points.length]
    const cross = a.x * b.y - b.x * a.y
    area += cross; x += (a.x + b.x) * cross; y += (a.y + b.y) * cross
  })
  return { x: x / (3 * area), y: y / (3 * area) }
}

export function regionCentroid(region: Region): Point | undefined {
  if (region.image || region.disk || region.points.length < 3) return
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity
  for (const point of region.points) {
    left = Math.min(left, point.x); right = Math.max(right, point.x)
    bottom = Math.min(bottom, point.y); top = Math.max(top, point.y)
  }
  const origin = { x: left / 2 + right / 2, y: bottom / 2 + top / 2 }
  const scale = Math.max(right / 2 - left / 2, top / 2 - bottom / 2)
  if (!Number.isFinite(scale) || scale === 0) return
  // Normalize before the shoelace sum to avoid overflow and underflow.
  const center = centroid(region.points.map(p => ({ x: (p.x - origin.x) / scale, y: (p.y - origin.y) / scale })))
  const point = { x: origin.x + center.x * scale, y: origin.y + center.y * scale }
  return Number.isFinite(point.x) && Number.isFinite(point.y) ? point : undefined
}

function scanlineLevels(points: readonly Point[]): number[] {
  // Split at vertices and edge crossings so a scanline never lands on a crossing
  // (the center of a bow tie, for example). Every nonempty slab has interior spans.
  const levels = points.map(p => p.y)
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]
    for (let j = i + 1; j < points.length; j++) {
      const c = points[j], d = points[(j + 1) % points.length]
      const dx = b.x - a.x, dy = b.y - a.y, ex = d.x - c.x, ey = d.y - c.y
      const cross = dx * ey - dy * ex
      if (cross === 0) continue
      const t = ((c.x - a.x) * ey - (c.y - a.y) * ex) / cross
      const u = ((c.x - a.x) * dy - (c.y - a.y) * dx) / cross
      if (t > 0 && t < 1 && u > 0 && u < 1) levels.push(a.y + t * dy)
    }
  })
  return [...new Set(levels)].sort((a, b) => a - b)
}

export function regionAnchor(region: Region): Point | undefined {
  if (region.disk) return region.disk.center
  if (region.image) {
    const original = regionAnchor(region.image.source)
    return original && invertPoint(original, region.image.inversion)
  }
  // Normalize before area/intersection calculations, including very large coordinates.
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity
  for (const point of region.points) {
    left = Math.min(left, point.x); right = Math.max(right, point.x)
    bottom = Math.min(bottom, point.y); top = Math.max(top, point.y)
  }
  const origin = { x: left / 2 + right / 2, y: bottom / 2 + top / 2 }
  const scale = Math.max(right / 2 - left / 2, top / 2 - bottom / 2)
  if (!Number.isFinite(scale) || scale === 0) return undefined
  const points = region.points.map(p => ({ x: (p.x - origin.x) / scale, y: (p.y - origin.y) / scale }))
  const world = (p: Point) => ({ x: origin.x + p.x * scale, y: origin.y + p.y * scale })
  const center = centroid(points)
  if (Number.isFinite(center.x) && Number.isFinite(center.y) && clearance(points, center) > 1e-12) return world(center)

  const levels = scanlineLevels(points)
  let best: Point | undefined, bestDistance = 0
  for (let i = 1; i < levels.length; i++) {
    const y = (levels[i - 1] + levels[i]) / 2
    const xs = crossings(points, y)
    for (let j = 1; j < xs.length; j += 2) {
      const candidate = { x: (xs[j - 1] + xs[j]) / 2, y }
      const distance = clearance(points, candidate)
      if (distance > bestDistance) { best = candidate; bestDistance = distance }
    }
  }
  return best ? world(best) : undefined
}

export function mapRegionIsometry(region: Region, map: (point: Point) => Point): Region {
  return { ...region, points: region.points.map(map),
    ...(region.disk ? { disk: { ...region.disk, center: map(region.disk.center) } } : {}),
    ...(region.image ? { image: { source: mapRegionIsometry(region.image.source, map),
      inversion: { ...region.image.inversion, center: map(region.image.inversion.center) } } } : {}),
  }
}

function inverseRegionArea(region: Region): number {
  const image = region.image!
  if (regionContainsPoint(image.source, image.inversion.center)) return Infinity
  let base = region
  while (base.image) base = base.image.source
  const boundaries = regionBoundaries(region)
  if (base.disk) {
    const frame = boundaries[0] && parameterizeEquation(boundaries[0])
    return frame?.kind === 'conic' ? Math.PI * frame.l ** 2 : Infinity
  }
  function map(domain: Region, point: Point): Point | undefined {
    if (!domain.image) return point
    const original = map(domain.image.source, point)
    return original && invertPoint(original, domain.image.inversion)
  }
  let integral = 0, edge = 0
  for (let i = 0; i < base.points.length; i++) {
    const a = base.points[i], b = base.points[(i + 1) % base.points.length]
    if (a.x === b.x && a.y === b.y) continue
    const equation = boundaries[edge++], first = map(region, a), last = map(region, b)
    const middle = map(region, { x: a.x / 2 + b.x / 2, y: a.y / 2 + b.y / 2 })
    if (!equation || !first || !last || !middle) return Infinity
    if (equation.kind === 'line') { integral += first.x * last.y - first.y * last.x; continue }
    const frame = parameterizeEquation(equation)
    if (frame.kind !== 'conic') return NaN
    const center = frame.focus, radius = frame.l, tau = 2 * Math.PI
    const angle = (p: Point) => Math.atan2(p.y - center.y, p.x - center.x)
    const start = angle(first), end = angle(last), mid = angle(middle)
    let sweep = ((end - start) % tau + tau) % tau
    if (((mid - start) % tau + tau) % tau > sweep) sweep -= tau
    integral += radius * center.x * (Math.sin(end) - Math.sin(start)) +
      radius * center.y * (Math.cos(start) - Math.cos(end)) + radius * radius * sweep
  }
  return Math.abs(integral) / 2
}
