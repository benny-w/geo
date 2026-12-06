/* Paper camera is in centimeters; the diagram has its own world-to-paper scale. */
import type { Point } from '../../geometry/types'
import type { ScreenPoint, View } from '../view'
import { measureLabelText } from '../rendering/label-text'
import { drawLabelRun, measureLatexLabel } from '../rendering/latex-label'

export const paperSize = { width: 21.59, height: 27.94 }
export interface PaperCamera { scale: number; center: ScreenPoint; diagram: ScreenPoint }

export function createPaperCamera(view: View): PaperCamera {
  return { scale: Math.max(1, Math.min((view.width - 48) / paperSize.width, (view.height - 64) / paperSize.height)),
    center: { x: view.width / 2, y: view.height / 2 + 12 }, diagram: { x: 0, y: 0 } }
}

export function paperDiagramView(view: View, camera: PaperCamera, unit: number, anchor: Point): View {
  const scale = camera.scale * unit
  const x = camera.center.x + camera.diagram.x * camera.scale, y = camera.center.y + camera.diagram.y * camera.scale
  return { width: view.width, height: view.height, scale, rotation: 0,
    center: { x: anchor.x + (view.width / 2 - x) / scale, y: anchor.y - (view.height / 2 - y) / scale } }
}

export function drawPaper(ctx: CanvasRenderingContext2D, camera: PaperCamera) {
  const { scale, center } = camera
  const left = center.x - paperSize.width * scale / 2, top = center.y - paperSize.height * scale / 2
  ctx.save()
  ctx.fillStyle = '#d3d6da'; ctx.fillRect(left + 3, top + 4, paperSize.width * scale, paperSize.height * scale)
  ctx.fillStyle = '#ffffff'; ctx.fillRect(left, top, paperSize.width * scale, paperSize.height * scale)
  // Computer Modern at an actual 10pt, with one-inch margins and 12pt leading.
  ctx.font = `${10 * 2.54 / 72 * scale}px "KaTeX_Main", serif`
  ctx.fillStyle = '#c8cbd0'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'
  const lines = [
    'Let A, B, and C be three distinct points in the plane. Consider the',
    'circle through these points and the lines joining each pair of vertices.',
    'We compare the lengths and angles in the following construction.',
    'The diagram illustrates the relationships between these objects.',
    '',
    'Suppose that the two lines meet at a point P. By the angle relations,',
    'the corresponding triangles are similar. It follows that the ratios',
    'of their corresponding sides agree, which gives the desired result.',
    '',
    'Using the same argument for the remaining vertices completes the proof.',
  ]
  const leading = 12 * 2.54 / 72 * scale
  for (let i = 0; i < 53; i++) {
    const y = top + 2.54 * scale + (i + 1) * leading
    if (i % lines.length === 4) {
      const text = '$\\frac{AB}{AC}=\\frac{PB}{PC},\\qquad \\angle ABC=\\angle APC$', size = 10 * 2.54 / 72 * scale
      const equation = measureLatexLabel(ctx, text, size, true) ?? measureLabelText(ctx, text, size)
      for (const run of equation.runs) drawLabelRun(ctx, run, center.x - equation.width / 2, y + leading / 2, false)
      i++
      ctx.font = `${10 * 2.54 / 72 * scale}px "KaTeX_Main", serif`
    } else ctx.fillText(lines[i % lines.length], left + 2.54 * scale, y)
  }
  ctx.restore()
}
