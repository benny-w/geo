/*
 * Draws equation curves and angle markers using the same world-space paths as picking.
 * drawEquations() generates visible paths at screen-appropriate tolerance and
 * strokes them with shared curve styling.
 */
import type { DiagramObject } from './renderer'
import { defaultAngleAttributes, defaultAttributes, lineDash, selectionColor } from '../../presentation/attributes'
import type { View } from '../view'
import { objectBasePaths, strokeCurve, traceAngleInterior } from './paths'
import { markerPaths } from './markers'
import { fillPath } from './fills'
import { getSettings } from '../../settings/model'
import { curveRunThickness, curveStrokeRuns, drawCurveStrokeRuns } from './curve-overlaps'

export function drawEquations(ctx: CanvasRenderingContext2D, view: View, objects: DiagramObject[], selected: ReadonlySet<number> = new Set(), highlighted: ReadonlySet<number> = new Set()) {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const markers = objects.map(object => markerPaths(object.equation, view, object.attributes))
  const paths = objects.map(object => objectBasePaths(object.equation, view, object.attributes))
  const overlap = getSettings().canvas.curveOverlap
  const runs = curveStrokeRuns(objects, paths, view)
  const widths = objects.map(object => (object.attributes ?? defaultAttributes).thickness)
  for (const run of runs) {
    const width = overlap === 'bands' ? curveRunThickness(run, objects) :
      Math.max(...run.indices.map(index => (objects[index].attributes ?? defaultAttributes).thickness))
    for (const index of run.indices) if (overlap === 'bands' || selected.has(index)) widths[index] = Math.max(widths[index], width)
  }
  paths.forEach((curves, index) => {
    const angle = objects[index].equation
    if (angle.kind !== 'angle') return
    const attributes = objects[index].attributes ?? defaultAngleAttributes
    if (traceAngleInterior(ctx, view, angle, curves[0])) {
      fillPath(ctx, view, attributes)
    }
  })
  paths.forEach((curves, index) => {
    const isSelected = selected.has(index)
    const color = objects[index].constructionColors?.[0]
    if (color || isSelected || highlighted.has(index)) {
      const attributes = objects[index].attributes ?? defaultAttributes
      ctx.strokeStyle = color ? `${color}40` : isSelected ? selectionColor(attributes.color) : `${attributes.color}20`
      ctx.lineWidth = widths[index] + (color ? 3 : isSelected ? 6 : 4)
      ctx.setLineDash([])
      for (const path of curves) strokeCurve(ctx, view, path)
      for (const path of markers[index]) strokeCurve(ctx, view, path)
    }
  })
  drawCurveStrokeRuns(ctx, view, runs, objects, overlap)
  ctx.lineDashOffset = 0
  paths.forEach((_, index) => {
    if (!markers[index].length) return
    const attributes = objects[index].attributes ?? defaultAttributes
    ctx.strokeStyle = attributes.color
    ctx.lineWidth = attributes.thickness
    ctx.setLineDash(lineDash(attributes))
    if (markers[index].length) {
      ctx.setLineDash([])
      for (const path of markers[index]) strokeCurve(ctx, view, path)
    }
  })
  ctx.restore()
}
