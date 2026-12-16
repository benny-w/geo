/* KaTeX lays out math in a temporary, hidden DOM node. Copy glyph positions,
 * fraction rules, and radical SVG paths to Canvas runs so labels retain the
 * same drawing, picking, dragging, thumbnails, and export-preview bounds. */
import katex from 'katex'
import type { LabelRun } from './label-text'
import type { ScreenRect } from '../view'

interface Measured { runs: LabelRun[]; width: number; bounds: ScreenRect }
const caches = new WeakMap<Document, Map<string, Measured>>()

export const latexLabelOptions = { output: 'html', throwOnError: true, trust: false,
  strict: 'ignore', maxExpand: 1000, maxSize: 20 } as const

export function latexLabelParts(text: string): { text: string; math: boolean }[] {
  if (!/[\\$]/.test(text)) return []
  if (!/\$|\\\(|\\\[/.test(text)) return [{ text, math: true }]
  const parts = []
  let end = 0
  for (const match of text.matchAll(/\$\$([\s\S]*?)\$\$|\$([^$]*?)\$|\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g)) {
    if (end < match.index) parts.push({ text: text.slice(end, match.index), math: false })
    parts.push({ text: match[1] ?? match[2] ?? match[3] ?? match[4], math: true })
    end = match.index + match[0].length
  }
  if (end < text.length) parts.push({ text: text.slice(end), math: false })
  return parts
}

export function measureLatexLabel(ctx: CanvasRenderingContext2D, text: string, size: number, exactSize = false): Measured | undefined {
  if (!/[\\$]/.test(text)) return
  const doc = ctx.canvas?.ownerDocument
  if (!doc?.createRange || !doc.body || !doc.defaultView) return
  let cache = caches.get(doc)
  if (!cache) { cache = new Map(); caches.set(doc, cache) }
  const key = `${doc.fonts?.status}:${size}:${exactSize}:${ctx.textBaseline}:${text}`
  const cached = cache.get(key)
  if (cached) return cached
  const host = doc.createElement('span')
  Object.assign(host.style, { position: 'fixed', left: '0', top: '0', visibility: 'hidden',
    whiteSpace: 'nowrap', font: `${size}px \"Geometry Labels\", serif`, lineHeight: 'normal', pointerEvents: 'none' })
  host.setAttribute('aria-hidden', 'true')
  try {
    for (const part of latexLabelParts(text)) {
      if (part.math) {
        const element = doc.createElement('span')
        katex.render(part.text, element, latexLabelOptions)
        host.append(element)
      } else host.append(doc.createTextNode(part.text))
    }
    const marker = doc.createElement('span')
    Object.assign(marker.style, { display: 'inline-block', width: '0', height: '0' })
    host.append(marker)
    // Printed point sizes must bypass KaTeX's default 1.21em enlargement.
    if (exactSize) host.querySelectorAll<HTMLElement>('.katex').forEach(element => { element.style.fontSize = '1em' })
    doc.body.append(host)
    const rect = host.getBoundingClientRect(), baseline = marker.getBoundingClientRect().top
    const bottomAligned = ctx.textBaseline === 'bottom'
    const originY = bottomAligned ? rect.bottom : baseline
    const runs: LabelRun[] = []
    const range = doc.createRange()
    const walk = (node: Node) => {
      if (node.nodeType === 3 && node.textContent) {
        const parent = node.parentElement!
        if (parent.closest('svg')) return
        range.selectNodeContents(node)
        const rect = range.getBoundingClientRect(), style = doc.defaultView!.getComputedStyle(parent)
        const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
        const previous = ctx.font
        ctx.font = font
        const metrics = ctx.measureText(node.textContent)
        ctx.font = previous
        runs.push({ text: node.textContent, x: rect.left, y: rect.bottom - originY -
          (metrics.fontBoundingBoxDescent ?? parseFloat(style.fontSize) * 0.2), font, align: 'left', baseline: 'alphabetic' })
      } else if (node.nodeType === 1) {
        const element = node as Element, style = doc.defaultView!.getComputedStyle(element)
        const rect = element.getBoundingClientRect()
        for (const edge of ['Top', 'Bottom', 'Left', 'Right'] as const) {
          const width = parseFloat(style[`border${edge}Width`])
          const horizontal = edge === 'Top' || edge === 'Bottom'
          if (width > 0 && style[`border${edge}Style`] !== 'none') runs.push({ text: '',
            x: edge === 'Right' ? rect.right - width : rect.left,
            y: (edge === 'Bottom' ? rect.bottom - width : rect.top) - originY, font: '', align: 'left',
            rule: { width: horizontal ? rect.width : width, height: horizontal ? width : rect.height } })
        }
        if (element.localName === 'path') {
          const path = element as SVGPathElement, matrix = path.getScreenCTM(), svg = path.ownerSVGElement
          const clip = svg?.getBoundingClientRect()
          if (matrix && clip) runs.push({ text: '', x: 0, y: 0, font: '', align: 'left', path: {
            data: path.getAttribute('d') ?? '', matrix: [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f - originY],
            clip: { left: clip.left, top: clip.top - originY, right: clip.right, bottom: clip.bottom - originY },
          } })
        } else node.childNodes.forEach(walk)
      }
    }
    host.childNodes.forEach(walk)
    const result = { runs, width: rect.width,
      bounds: { left: 0, right: rect.width, top: rect.top - originY, bottom: rect.bottom - originY } }
    // Font completion triggers viewport invalidation; do not cache fallback metrics.
    if (doc.fonts?.status !== 'loading') {
      if (cache.size >= 256) cache.clear()
      cache.set(key, result)
    }
    return result
  } catch { return undefined }
  finally { host.remove() }
}

export function drawLabelRun(ctx: CanvasRenderingContext2D, run: LabelRun, x: number, y: number, outline: boolean) {
  if (run.rule) { ctx.fillRect(x + run.x, y + run.y, run.rule.width, run.rule.height); return }
  if (run.path) {
    ctx.save()
    ctx.translate(x, y)
    const { clip, matrix: m } = run.path
    ctx.beginPath(); ctx.rect(clip.left, clip.top, clip.right - clip.left, clip.bottom - clip.top); ctx.clip()
    ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5])
    ctx.fill(new Path2D(run.path.data))
    ctx.restore()
    return
  }
  ctx.font = run.font
  ctx.textAlign = run.align
  if (run.baseline) ctx.textBaseline = run.baseline
  if (outline) ctx.strokeText(run.text, x + run.x, y + run.y)
  ctx.fillText(run.text, x + run.x, y + run.y)
}
