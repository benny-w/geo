/* Draws construction previews with the same curve paths as completed objects. */
import type { Geometry } from '../../geometry/types'
import { regionBoundaries } from '../../geometry/region-paths'
import { defaultAttributes } from '../../presentation/attributes'
import type { View } from '../view'
import { drawEquations } from './curves'
import { drawPoint } from './points'

export const anglePreviewAttributes = { ...defaultAttributes, thickness: 1 }

export function drawPreview(ctx: CanvasRenderingContext2D, view: View, equation: Geometry) {
  ctx.save()
  ctx.globalAlpha = 0.5
  const attributes = equation.kind === 'angle' ? anglePreviewAttributes :
    { ...defaultAttributes, thickness: 1, lineStyle: 'dashed' as const }
  if (equation.kind === 'point') drawPoint(ctx, view, equation.point, false, { ...attributes, size: 6 })
  else drawEquations(ctx, view, (equation.kind === 'region' ? regionBoundaries(equation) : [equation])
    .map(equation => ({ equation, attributes })))
  ctx.restore()
}
