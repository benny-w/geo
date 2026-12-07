/* Draws a representative construction with the same paths, styles, and labels as the canvas. */
import type { Geometry } from '../../geometry/types'
import { lineThroughPoints, lineRange } from '../../geometry/lines'
import { circleThroughPoints, circleWithRadius } from '../../geometry/circles'
import { focalConic } from '../../geometry/focal-conics'
import { angleThroughPoints } from '../../geometry/angles'
import { draw, type DiagramObject } from '../../canvas/rendering/renderer'
import { toScreen } from '../../canvas/view'
import { appearanceAttributes } from '../../settings/appearance'
import type { AppearanceSettings } from '../../presentation/appearance-defaults'
import type { AttributeTarget } from '../../presentation/attribute-store'

const a = { x: -2.2, y: -1.1 }, b = { x: 0.7, y: -1.1 }, c = { x: -0.2, y: 1.4 }
const midpoint = { x: (a.x + b.x) / 2, y: a.y }
const circle = circleThroughPoints(a, b, c)!
const ellipse = focalConic({ x: 2.1, y: 0 }, { x: 3.5, y: 0 }, { x: 2.8, y: 0.9 }, false)!
const fullLine = { kind: 'line' as const, line: lineThroughPoints(a, c)! }
const segment = (first: typeof a, second: typeof a): Geometry => ({ kind: 'line', line: lineThroughPoints(first, second)!,
  inequality: lineRange(first, { x: second.x - first.x, y: second.y - first.y }, false) })
const samples: { equation: Geometry; name?: string; kind: AttributeTarget['kind']; conic?: boolean; regionOutline?: boolean }[] = [
  { equation: { kind: 'region', points: [a, b, c] }, name: 't', kind: 'region', regionOutline: false },
  { equation: circle.equation, name: 'c', kind: 'curve', conic: true },
  { equation: ellipse.equation, name: 'e', kind: 'curve', conic: true },
  { equation: fullLine, name: 'g', kind: 'curve' },
  { equation: segment(a, b), kind: 'curve' },
  { equation: segment(b, c), kind: 'curve' },
  { equation: angleThroughPoints(b, a, c)!, kind: 'angle' },
  ...[[a, 'A'], [b, 'B'], [c, 'C'], [midpoint, 'M'], [{ x: 2.8, y: 0 }, 'O']].map(([point, name]) =>
    ({ equation: { kind: 'point' as const, point: point as typeof a }, name: name as string, kind: 'point' as const })),
  { equation: circleWithRadius({ x: 2.8, y: 0 }, 0.45).equation, kind: 'curve', conic: true },
]

export function previewObjects(appearance: AppearanceSettings): DiagramObject[] {
  return samples.map((sample, index) => ({ ...sample, row: index + 1,
    equation: sample.equation === fullLine && appearance.lineExtent === 'outermost' ? segment(a, c) : sample.equation,
    attributes: appearanceAttributes(appearance, { row: index + 1, kind: sample.kind, conic: sample.conic, line: sample.equation === fullLine }) }))
}

export function createStylePreview(canvas: HTMLCanvasElement) {
  let appearance: AppearanceSettings | undefined
  let disposed = false
  const context = canvas.getContext('2d')!
  function render() {
    if (!appearance || disposed) return
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const ratio = window.devicePixelRatio || 1
    canvas.width = Math.round(rect.width * ratio); canvas.height = Math.round(rect.height * ratio)
    const view = { width: rect.width, height: rect.height, center: { x: 0.8, y: 0.1 },
      scale: Math.min((rect.width - 40) / 7.4, (rect.height - 42) / 4.3) }
    const labels = appearance.measurementLabels ? [{ text: '2.90', row: 20,
      anchor: toScreen({ x: -0.75, y: -1.65 }, view), color: appearance.curveColor }] : []
    draw(context, view, previewObjects(appearance), new Set(), labels, new Set(), undefined, undefined, false, undefined,
      { fontSize: appearance.labelSize, outline: appearance.labelOutline })
  }
  const observer = new ResizeObserver(render)
  observer.observe(canvas)
  const fonts = canvas.ownerDocument.fonts
  const fontReady = () => render()
  fonts?.addEventListener('loadingdone', fontReady)
  void fonts?.ready.then(fontReady)
  return { update(value: AppearanceSettings) { appearance = { ...value }; render() },
    dispose() { disposed = true; observer.disconnect(); fonts?.removeEventListener('loadingdone', fontReady) } }
}
