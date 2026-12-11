/* Chooses nearby curve projections and intersections using a CSS-pixel snap radius. */
import { getSettings } from '../settings/model'
import { intersectionPoints } from '../geometry/intersections'
import { pointOnCurve } from '../geometry/parameterization'
import { withinRange } from '../geometry/lines'
import type { PlacementCurve, PointPlacement } from '../document/point-placement'
import { formatDraggedCoordinate } from '../utils/rounding'
import { toWorld, type ScreenPoint, type View } from './view'
import { pointClass } from '../geometry/projective'

export function pointPlacement(pointer: ScreenPoint, view: View, curves: readonly PlacementCurve[]): PointPlacement {
  const point = toWorld(pointer, view)
  const settings = getSettings().canvas
  const tolerance = settings.snapRadius / view.scale
  const distance = (candidate: { x: number; y: number }) => Math.hypot(candidate.x - point.x, candidate.y - point.y)
  const visible = (curve: PlacementCurve, candidate: { x: number; y: number }) => {
    const equation = curve.displayEquation ?? curve.equation
    return equation.kind !== 'line' || withinRange(candidate, equation.inequality)
  }
  const nearby = (settings.snapCurves || settings.snapIntersections ? curves : []).flatMap(curve => {
    const projected = pointOnCurve(curve, point, point)
    if (!projected || !visible(curve, projected)) return []
    const d = distance(projected)
    return d <= tolerance ? [{ curve, point: projected, distance: d }] : []
  })
  let intersection: PointPlacement | undefined
  let bestDistance = tolerance
  for (let i = 0; settings.snapIntersections && i < nearby.length; i++) {
    for (let j = i + 1; j < nearby.length; j++) {
      const first = nearby[i].curve, second = nearby[j].curve
      const points = first.intersections ? first.intersections(second) : intersectionPoints(first.equation, second.equation)
      points?.forEach((candidate, index) => {
        if(candidate.cp && pointClass(candidate.cp)!=='finite') return
        if (!visible(first, candidate) || !visible(second, candidate)) return
        const d = distance(candidate)
        if (d > bestDistance) return
        bestDistance = d
        intersection = { point: candidate, constraint: { kind: 'intersection', first, second, index } }
      })
    }
  }
  if (intersection) return intersection
  // Later visible curve definitions win ties.
  const closest = nearby.reduce<(typeof nearby)[number] | undefined>((best, candidate) =>
    !best || candidate.distance <= best.distance ? candidate : best, undefined)
  return closest && settings.snapCurves ? { point: closest.point, constraint: { kind: 'curve', curve: closest.curve } } : {
    point: { x: Number(formatDraggedCoordinate(point.x)), y: Number(formatDraggedCoordinate(point.y)) },
  }
}
