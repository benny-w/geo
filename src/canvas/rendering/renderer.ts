/*
 * Coordinates drawing a complete Canvas frame.
 * draw() prepares the high-DPI transform, clears the frame, and draws axes, regions, curves,
 * and points with highlights, construction previews, labels, and selection rectangles.
 */
import type { CurveParameterization, Geometry } from '../../geometry/types'
import type { ObjectAttributes } from '../../presentation/attributes'
import { incidentThickness } from '../../presentation/point-style'
import { drawAxes } from './axes'
import { drawEquations } from './curves'
import type { ScreenRect, View } from '../view'
import { drawPoint } from './points'
import { drawRegions } from './regions'
import { drawLabels, type ScreenLabel, type LabelOptions } from './labels'
import { drawPreview } from './preview'
import { drawSelectionBox } from './selection'
import { drawConicFills } from './conic-fills'
import { drawDegreeBadges } from './degree-badges'

export interface DiagramObject {
  degreeBadge?: string
  constructionColors?: readonly string[]
  row?: number
  trace?: string
  equation: Geometry; name?: string; attributes?: ObjectAttributes; parameterization?: CurveParameterization; labelKey?: string
  regionOutline?: boolean // Polygon outputs already supply their boundary edges.
}

export function draw(ctx: CanvasRenderingContext2D, view: View, objects: DiagramObject[], selected: ReadonlySet<number> = new Set(), screenLabels: readonly ScreenLabel[] = [], highlighted: ReadonlySet<number> = new Set(), preview?: readonly Geometry[], selectionBox?: ScreenRect, axesVisible = true, traces?: HTMLCanvasElement | ((ctx: CanvasRenderingContext2D, view: View) => void), labels?: LabelOptions, background?: (ctx: CanvasRenderingContext2D, view: View) => void) {
  if (!view.width || !view.height) return

  // All rendering uses CSS pixels; only the backing bitmap uses device pixels.
  ctx.setTransform(ctx.canvas.width / view.width, 0, 0, ctx.canvas.height / view.height, 0, 0)
  ctx.clearRect(0, 0, view.width, view.height)
  background?.(ctx, view)
  if (axesVisible) drawAxes(ctx, view)
  if (typeof traces === 'function') traces(ctx, view)
  else if (traces) ctx.drawImage(traces, 0, 0, view.width, view.height)
  drawGeometry(ctx, view, objects, selected, highlighted, preview)
  drawLabels(ctx, view, objects, screenLabels, labels)
  drawDegreeBadges(ctx, view, objects)
  if (selectionBox) drawSelectionBox(ctx, selectionBox)
}

// Shared by normal frames and retained trace stamps; no clearing or labels.
export function drawGeometry(ctx: CanvasRenderingContext2D, view: View, objects: DiagramObject[], selected: ReadonlySet<number> = new Set(), highlighted: ReadonlySet<number> = new Set(), preview?: readonly Geometry[]) {
  drawConicFills(ctx, view, objects)
  drawRegions(ctx, view, objects, selected)
  const curves = objects.filter(object => object.equation.kind === 'line' || object.equation.kind === 'conic' || object.equation.kind === 'angle')
  const selectedCurves = new Set<number>()
  const highlightedCurves = new Set<number>()
  let curveIndex = 0
  objects.forEach((object, index) => {
    if (object.equation.kind === 'line' || object.equation.kind === 'conic' || object.equation.kind === 'angle') {
      if (selected.has(index)) selectedCurves.add(curveIndex)
      if (highlighted.has(index)) highlightedCurves.add(curveIndex)
      curveIndex++
    }
  })
  drawEquations(ctx, view, curves, selectedCurves, highlightedCurves)
  for (const equation of preview ?? []) drawPreview(ctx, view, equation)
  objects.forEach((object, index) => {
    if (object.equation.kind === 'point') drawPoint(ctx, view, object.equation.point, selected.has(index), object.attributes, highlighted.has(index), object.attributes?.pointStyle === 'adaptive' ? incidentThickness(object.equation.point, objects) : 0, object.constructionColors)
  })
}
