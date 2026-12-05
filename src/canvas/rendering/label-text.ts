/* Measures plain text, primes, and TeX-style scripts for drawing and picking. */
import { measureLatexLabel } from './latex-label'
import type { ScreenRect } from '../view'

export const labelFont = '14px "Geometry Labels", serif'

export function labelFontAt(size: number): string {
  return `${size}px "Geometry Labels", serif`
}

export interface LabelRun {
  text: string; x: number; y: number; font: string; align: CanvasTextAlign
  baseline?: CanvasTextBaseline
  rule?: { width: number; height: number }
  path?: { data: string; matrix: number[]; clip: ScreenRect }
}

export function measureLabelText(ctx: CanvasRenderingContext2D, text: string, fontSize = 14) {
  const latex = measureLatexLabel(ctx, text, fontSize)
  if (latex) return latex
  const runs: LabelRun[] = []
  let width = 0
  const bounds: ScreenRect = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }
  const font = ctx.font
  function add(text: string, x: number, y = 0, size = 14): number {
    size *= fontSize / 14
    ctx.font = labelFontAt(size)
    const metrics = ctx.measureText(text)
    const ascent = ctx.textBaseline === 'alphabetic' ? 10 : 14
    const descent = ctx.textBaseline === 'alphabetic' ? 3 : 0
    bounds.left = Math.min(bounds.left, x - (metrics.actualBoundingBoxLeft ?? 0))
    bounds.right = Math.max(bounds.right, x + (metrics.actualBoundingBoxRight ?? metrics.width))
    bounds.top = Math.min(bounds.top, y - (metrics.actualBoundingBoxAscent ?? ascent * size / 14))
    bounds.bottom = Math.max(bounds.bottom, y + (metrics.actualBoundingBoxDescent ?? descent * size / 14))
    runs.push({ text, x, y, font: ctx.font, align: 'left' })
    return metrics.width
  }
  // Opposite scripts share a column; repeated scripts start another column.
  let end = 0, column = 0, columnWidth = 0, baseRight = 0
  const scripts = new Set<string>()
  for (const match of text.matchAll(/('+)|([_^])(?:\{([^{}]+)\}|([^{}_^\s])(?![\p{L}\p{N}]))/gu)) {
    const prime = match[1]
    const script = prime ? '^' : match[2]
    const plain = text.slice(end, match.index)
    if (plain || scripts.has(script)) {
      width = column + columnWidth
      width += plain ? add(plain, width) : 0
      scripts.clear()
    }
    if (!scripts.size) { column = width; columnWidth = 0; baseRight = bounds.right }
    // Primes clear the base's italic overhang instead of touching its top stroke.
    const x = prime ? Math.max(column, baseRight) + 1.5 * fontSize / 14 : column
    const y = (prime ? -6 : script === '_' ? 4 : -8) * fontSize / 14
    columnWidth = Math.max(columnWidth, x - column + add(prime ? '′'.repeat(prime.length) : match[3] ?? match[4], x, y, 10))
    scripts.add(script)
    end = match.index + match[0].length
  }
  width = column + columnWidth
  if (end < text.length || !runs.length) width += add(text.slice(end), width)
  ctx.font = font
  return { runs, width, bounds }
}
