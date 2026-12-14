import { pointScreens } from './projective-points'
/*
 * Picks geometry using the paths used for drawing and CSS-pixel tolerance.
 * hitTestEquations() returns at most one hit: point, then curve, then region,
 * with draggable points first, then later definitions within each layer. Point padding yields to angles;
 * hitTestPoints() prefers draggable points, then later definitions, including aliases.
 * hitTestRectangle() returns every point center, curve path, or filled region
 * overlapping a selection rectangle clipped to the viewport.
 * Click and point tests restore the Canvas context after testing.
 */
import { defaultAttributes, hasFill, type ObjectAttributes } from '../../presentation/attributes'
import { pathIntersectsBounds, pointInBounds } from '../../geometry/path-bounds'
import { curvePaths } from '../../geometry/curves'
import { inversionFillRegion, regionBoundaries } from '../../geometry/region-paths'
import { regionContainsPoint, regionIntersectsBounds } from '../../geometry/regions'
import type { Geometry } from '../../geometry/types'
import { toScreen, toWorld, visibleBounds, type ScreenPoint, type ScreenRect, type View } from '../view'
import { objectBasePaths, objectPaths, screenPath, traceAngleInterior, traceCurve } from './paths'
import { traceRegion } from './regions'
import { tracePoint } from './points'
import { traceConicFill } from './conic-fills'
import { conicFillPaths, conicFocusContains } from '../../geometry/conic-fill'
import { getSettings } from '../../settings/model'
import { curveRunThickness, curveStrokeRuns, type CurveStrokeRun } from './curve-overlaps'

export function hitTestRectangle(view: View, equations: Geometry[], rectangle: ScreenRect, attributes: (index: number) => ObjectAttributes | undefined = () => undefined): number[] {
  const left = Math.max(0, rectangle.left), right = Math.min(view.width, rectangle.right)
  const top = Math.max(0, rectangle.top), bottom = Math.min(view.height, rectangle.bottom)
  if (left > right || top > bottom) return []
  if (view.rotation) {
    const bounds = { left, right, bottom: top, top: bottom }
    const center = toWorld({ x: (left + right) / 2, y: (top + bottom) / 2 }, view)
    return equations.flatMap((geometry, index) => {
      const paths = geometry.kind === 'region' ? regionBoundaries(geometry).flatMap(edge =>
        curvePaths(edge, visibleBounds(view), 0.35 / view.scale)) : objectPaths(geometry, view, attributes(index))
      const hit = geometry.kind === 'point' ? pointScreens(geometry.point,view).some(p=>pointInBounds(p,bounds)) :
        geometry.kind === 'region' && !geometry.image ? regionIntersectsBounds({ ...geometry, points: geometry.points.map(p => toScreen(p, view)) }, bounds) :
          paths.some(path => pathIntersectsBounds(screenPath(path, view), bounds)) ||
          (geometry.kind === 'region' ? regionContainsPoint(geometry, center) :
            geometry.kind === 'conic' && !geometry.arc && hasFill(attributes(index)) && conicFocusContains(geometry.conic, center))
      return hit ? [index] : []
    })
  }
  const first = toWorld({ x: left, y: bottom }, view)
  const last = toWorld({ x: right, y: top }, view)
  const bounds = { left: first.x, right: last.x, bottom: first.y, top: last.y }
  return equations.flatMap((geometry, index) => {
    const hit = geometry.kind === 'point' ? pointScreens(geometry.point,view).some(p=>p.x>=left&&p.x<=right&&p.y>=top&&p.y<=bottom) :
      geometry.kind === 'region' ? regionIntersectsBounds(geometry, bounds) :
        objectPaths(geometry, view, attributes(index)).some(path => pathIntersectsBounds(path, bounds)) ||
          geometry.kind === 'conic' && !geometry.arc && hasFill(attributes(index)) &&
          conicFocusContains(geometry.conic, { x: (bounds.left + bounds.right) / 2, y: (bounds.bottom + bounds.top) / 2 })
    return hit ? [index] : []
  })
}

// Test the same paths we draw, with at least six CSS pixels of curve tolerance.
export function hitTestEquations(ctx: CanvasRenderingContext2D, view: View, equations: Geometry[], point: ScreenPoint, attributes: (index: number) => ObjectAttributes | undefined = () => undefined, includeUnfilledRegions = false, isPointDraggable: (index: number) => boolean = () => false): number[] {
  ctx.save()
  try {
    // Paths and query coordinates use CSS pixels, independent of DPR.
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    const pointHit = hitTestPoints(ctx, view, equations, point, attributes, isPointDraggable)
    if (pointHit !== undefined) return [pointHit]
    let bands: CurveStrokeRun[] | undefined
    const objects = equations.map((equation, index) => ({ equation, attributes: attributes(index) }))
    for (let index = equations.length - 1; index >= 0; index--) {
      const equation = equations[index]
      if (equation.kind === 'point' || equation.kind === 'region') continue
      if (hitTestCurve(ctx, view, equation, point, attributes(index))) return [index]
      if (getSettings().canvas.curveOverlap === 'bands' && (equation.kind === 'line' || equation.kind === 'conic')) {
        bands ??= curveStrokeRuns(objects, objects.map(object => objectBasePaths(object.equation, view, object.attributes)), view)
        for (const run of bands) {
          if (!run.indices.includes(index) || run.indices.length < 2) continue
          const width = Math.max(12, curveRunThickness(run, objects) + 8)
          if (width <= Math.max(12, (attributes(index) ?? defaultAttributes).thickness + 8)) continue
          ctx.lineWidth = width
          traceCurve(ctx, view, run.path)
          if (ctx.isPointInStroke(point.x, point.y)) return [index]
        }
      }
    }
    for (let index = equations.length - 1; index >= 0; index--) {
      const equation = equations[index]
      if (equation.kind === 'region' && (includeUnfilledRegions || hasFill(attributes(index)))) {
        if (equation.image || includeUnfilledRegions) {
          if (regionContainsPoint(equation, toWorld(point, view))) return [index]
        } else {
          traceRegion(ctx, view, equation)
          if (ctx.isPointInPath(point.x, point.y, 'evenodd')) return [index]
        }
      } else if ((equation.kind === 'line' || equation.kind === 'conic') && hasFill(attributes(index)) && inversionFillRegion(equation)) {
        if (regionContainsPoint(inversionFillRegion(equation)!, toWorld(point, view))) return [index]
      } else if (equation.kind === 'conic' && !equation.arc && hasFill(attributes(index))) {
        for (const path of conicFillPaths(equation.conic, visibleBounds(view), 0.35 / view.scale)) {
          traceConicFill(ctx, view, path)
          if (ctx.isPointInPath(point.x, point.y)) return [index]
        }
      }
    }
  } finally {
    ctx.restore()
  }
  return []
}

function hitTestCurve(ctx: CanvasRenderingContext2D, view: View, equation: Geometry, point: ScreenPoint, attributes?: ObjectAttributes): boolean {
  const paths = objectPaths(equation, view, attributes)
  // Include the displayed angle sector even when its shading is hidden.
  if (equation.kind === 'angle' && traceAngleInterior(ctx, view, equation, paths[0]) &&
    ctx.isPointInPath(point.x, point.y)) return true
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.setLineDash([]) // Gaps remain easy to select.
  ctx.lineWidth = Math.max(12, (attributes ?? defaultAttributes).thickness + 8)
  return paths.some(path => {
    traceCurve(ctx, view, path)
    return ctx.isPointInStroke(point.x, point.y)
  })
}

// Draggable points win; later definitions break ties within each editability group.
export function hitTestPoints(ctx: CanvasRenderingContext2D, view: View, equations: Geometry[], point: ScreenPoint, attributes: (index: number) => ObjectAttributes | undefined = () => undefined, isPointDraggable: (index: number) => boolean = () => false, isSelected?: (index: number) => boolean): number | undefined {
  ctx.save()
  try {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    let angleHit: boolean | undefined
    let hit: number | undefined
    let highest = -1
    for (let index = equations.length - 1; index >= 0; index--) {
      const geometry = equations[index]
      if (geometry.kind !== 'point') continue
      const priority = Number(isPointDraggable(index)) + (isSelected?.(index) ? 2 : 0)
      if (priority <= highest) continue
      const size = (attributes(index) ?? defaultAttributes).size
      tracePoint(ctx, view, geometry.point, Math.max(16, size / 2 + 10))
      if (!ctx.isPointInPath(point.x, point.y)) continue
      // Keep the point itself easy to grab without swallowing nearby angle markers.
      const distance = Math.min(...pointScreens(geometry.point,view).map(center => Math.hypot(point.x - center.x,point.y - center.y)))
      if (distance > Math.max(6, size / 2 + 2)) {
        angleHit ??= equations.some((equation, index) => equation.kind === 'angle' &&
          hitTestCurve(ctx, view, equation, point, attributes(index)))
        if (angleHit) continue
      }
      if (priority === (isSelected ? 3 : 1)) return index
      hit = index
      highest = priority
    }
    return hit
  } finally {
    ctx.restore()
  }
}
