/*
 * Converts world-space geometry into shared Canvas paths.
 * traceSegment() builds a line path; strokeSegment() builds and strokes it.
 * traceCurve() builds an ellipse, circular arc, quadratic, point, or polyline path;
 * strokeCurve() builds and strokes a curve path.
 */
import { extendedLineGeometry } from './line-arrows'
import { angleForDisplay, anglePaths } from '../../geometry/angles'
import type { ObjectAttributes } from '../../presentation/attributes'
import { decorationPixels } from '../../presentation/asymptote'
import { curvePaths } from '../../geometry/curves'
import type { Angle, CurvePath, Equation, Geometry, Point } from '../../geometry/types'
import { toScreen, visibleBounds, type View } from '../view'
import { angleMarkerRadius, markerPaths } from './markers'
export { angleMarkerRadius } from './markers'

export function objectPaths(geometry: Geometry, view: View, attributes?: ObjectAttributes): CurvePath[] {
  return [...objectBasePaths(geometry, view, attributes), ...markerPaths(geometry, view, attributes)]
}

// Angle markers retain a compact CSS-pixel radius through pan and zoom.
export function objectBasePaths(geometry: Geometry, view: View, attributes?: ObjectAttributes): CurvePath[] {
  if (geometry.kind === 'angle') {
    const directional = attributes?.angleDisplay === 'directional'
    const angle = angleForDisplay(geometry, directional)
    const radius = angleMarkerRadius(angle, attributes, view.decorations) / view.scale
    const size = angleMarkerRadius(angle, attributes) * Math.min(0.22, angle.sweep / 2)
    const arrowLength = decorationPixels(view.decorations, 'arrow', size) / view.scale
    const paths = anglePaths(angle, radius, !!geometry.directed || directional, arrowLength)
    if (attributes?.markerStyle && attributes.markerStyle !== 'none' && angle.sweep) {
      paths[0] = { kind: 'arc', center: angle.vertex, radius, start: angle.start, sweep: angle.sweep }
    }
    return paths
  }
  if (geometry.kind === 'line' || geometry.kind === 'conic') {
    return curvePaths(displayedEquation(geometry, view, attributes), visibleBounds(view), 0.35 / view.scale)
  }
  return []
}

export function displayedEquation(equation: Equation, view: View, attributes?: ObjectAttributes): Equation {
  const source = equation.image?.source
  const fullCircle = attributes?.inversionFullCircles && source?.kind === 'line' && source.inequality
  return fullCircle ? { ...equation, image: undefined } : extendedLineGeometry(equation, view, attributes)
}

export function strokeSegment(ctx: CanvasRenderingContext2D, view: View, from: Point, to: Point) {
  traceSegment(ctx, view, from, to)
  ctx.stroke()
}

export function traceSegment(ctx: CanvasRenderingContext2D, view: View, from: Point, to: Point) {
  const p = toScreen(from, view)
  const q = toScreen(to, view)
  ctx.beginPath()
  ctx.moveTo(p.x, p.y)
  ctx.lineTo(q.x, q.y)
}

export function strokeCurve(ctx: CanvasRenderingContext2D, view: View, path: CurvePath) {
  traceCurve(ctx, view, path)
  ctx.stroke()
}

// Close the displayed marker through its vertex for both shading and picking.
export function traceAngleInterior(ctx: CanvasRenderingContext2D, view: View, angle: Angle, path: CurvePath | undefined): boolean {
  if (path?.kind !== 'arc' && path?.kind !== 'polyline') return false
  traceCurve(ctx, view, path)
  const vertex = toScreen(angle.vertex, view)
  ctx.lineTo(vertex.x, vertex.y)
  ctx.closePath()
  return true
}

export function traceCurve(ctx: CanvasRenderingContext2D, view: View, path: CurvePath) {
  ctx.beginPath()
  switch (path.kind) {
    case 'arc': {
      const center = toScreen(path.center, view)
      ctx.arc(center.x, center.y, path.radius * view.scale, -path.start - (view.rotation ?? 0), -(path.start + path.sweep) - (view.rotation ?? 0), path.sweep > 0)
      break
    }
    case 'ellipse': {
      const center = toScreen(path.center, view)
      ctx.ellipse(center.x, center.y, path.rx * view.scale, path.ry * view.scale, -path.angle - (view.rotation ?? 0), 0, 2 * Math.PI)
      break
    }
    case 'quadratic': {
      const start = toScreen(path.start, view)
      const control = toScreen(path.control, view)
      const end = toScreen(path.end, view)
      ctx.moveTo(start.x, start.y)
      ctx.quadraticCurveTo(control.x, control.y, end.x, end.y)
      break
    }
    case 'point': {
      const p = toScreen(path.point, view)
      ctx.arc(p.x, p.y, 1, 0, 2 * Math.PI)
      break
    }
    case 'polyline': {
      path.points.forEach((point, index) => {
        const p = toScreen(point, view)
        if (index === 0) ctx.moveTo(p.x, p.y)
        else ctx.lineTo(p.x, p.y)
      })
      break
    }
  }
}

// Screen paths also serve rectangle picking in a rotated viewport.
export function screenPath(path: CurvePath, view: View): CurvePath {
  switch (path.kind) {
    case 'point': return { ...path, point: toScreen(path.point, view) }
    case 'polyline': return { ...path, points: path.points.map(p => toScreen(p, view)) }
    case 'quadratic': return { ...path, start: toScreen(path.start, view), control: toScreen(path.control, view), end: toScreen(path.end, view) }
    case 'arc': return { ...path, center: toScreen(path.center, view), radius: path.radius * view.scale,
      start: -path.start - (view.rotation ?? 0), sweep: -path.sweep }
    case 'ellipse': return { ...path, center: toScreen(path.center, view), rx: path.rx * view.scale,
      ry: path.ry * view.scale, angle: -path.angle - (view.rotation ?? 0) }
  }
}
