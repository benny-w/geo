/* Visible inverse-region spans use analytic boundaries and exact membership tests. */
import type { Bounds, CurvePath, Equation, Region } from './types'
import { invertEquation, withinImage } from './inversion'
import { circleWithRadius } from './circles'
import { parameterizeEquation } from './parameterization'
import { invertRegion } from './inversion'
import { lineThroughPoints } from './lines'
import { regionContainsPoint } from './regions'

export function regionBoundaries(region: Region): Equation[] {
  if (region.image) return regionBoundaries(region.image.source).flatMap(edge => {
    const image = invertEquation(edge, region.image!.inversion)
    return image ? [image] : []
  })
  if (region.disk) return [circleWithRadius(region.disk.center, region.disk.radius).equation]
  return region.points.flatMap((a, i) => {
    const b = region.points[(i + 1) % region.points.length], line = lineThroughPoints(a, b)
    if (!line) return []
    const axis = Math.abs(a.x - b.x) > Math.abs(a.y - b.y) ? 'x' : 'y'
    return [{ kind: 'line' as const, line, inequality: { axis, min: Math.min(a[axis], b[axis]), max: Math.max(a[axis], b[axis]) } }]
  })
}

// Boundary curves remain analytic. Fill tessellation has subpixel vertical error
// and supports exterior regions and poles without closing a path across infinity.
export function regionFillPaths(region: Region, bounds: Bounds, tolerance: number): CurvePath[] {
  if (!region.image) return [{ kind: 'polyline', points: [...region.points] }]
  const edges = regionBoundaries(region)
  const step = Math.max(tolerance, (bounds.top - bounds.bottom) / 4096)
  const paths: CurvePath[] = []
  for (let bottom = bounds.bottom; bottom < bounds.top; bottom += step) {
    const top = Math.min(bounds.top, bottom + step), y = (bottom + top) / 2
    const xs = [bounds.left, bounds.right]
    for (const edge of edges) {
      let roots: number[]
      if (edge.kind === 'line') roots = edge.line.a ? [(edge.line.c - edge.line.b * y) / edge.line.a] : []
      else {
        const q = edge.conic, c = q.c * y * y + q.e * y + q.f, d = q.d + q.b * y
        const disc = d * d - 4 * q.a * c
        roots = disc >= 0 ? [(-d - Math.sqrt(disc)) / (2 * q.a), (-d + Math.sqrt(disc)) / (2 * q.a)] : []
      }
      xs.push(...roots.filter(x => x > bounds.left && x < bounds.right && withinImage(edge, { x, y })))
    }
    xs.sort((a, b) => a - b)
    for (let i = 1; i < xs.length; i++) if (regionContainsPoint(region, { x: (xs[i - 1] + xs[i]) / 2, y })) {
      paths.push({ kind: 'polyline', points: [{ x: xs[i - 1], y: bottom }, { x: xs[i], y: bottom }, { x: xs[i], y: top }, { x: xs[i - 1], y: top }] })
    }
  }
  return paths
}

// A filled circle may invert to an exterior disk or a half-plane. Its source
// membership, rather than the new circle's center, chooses the correct side.
export function inversionFillRegion(equation: Equation): Region | undefined {
  const image = equation.image
  if (!image) return undefined
  const previous = inversionFillRegion(image.source)
  if (previous) return invertRegion(previous, image.inversion)
  if (image.source.kind !== 'conic' || image.source.arc) return undefined
  const frame = parameterizeEquation(image.source)
  if (frame.kind !== 'conic' || frame.eccentricity) return undefined
  return invertRegion({ kind: 'region', points: [], disk: { center: frame.focus, radius: frame.l } }, image.inversion)
}
