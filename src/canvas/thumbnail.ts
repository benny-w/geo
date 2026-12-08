/* Renders a small project preview through the same paths as the main canvas. */
import { draw, type DiagramObject } from './rendering/renderer'
import { finiteBounds } from '../geometry/finite-bounds'
import { defaultAngleAttributes, defaultAttributes } from '../presentation/attributes'
import type { View } from './view'
import type { CanvasImage } from '../document/images'

export function createThumbnail(document: Document, view: View, objects: DiagramObject[], images: readonly CanvasImage[] = [], background?: (ctx: CanvasRenderingContext2D, view: View) => void): string {
  if (!view.width || !view.height) return ''
  const canvas = document.createElement('canvas')
  // Cards can reach roughly 450 CSS pixels on mobile. Keep enough bitmap detail
  // for 3x displays without changing the preview's framing or stroke weights.
  const width = 240, height = 150, resolution = 6
  canvas.width = width * resolution
  canvas.height = height * resolution
  const context = canvas.getContext('2d')
  if (!context) return ''
  const ratio = Math.min(width / view.width, height / view.height)
  const previewView = { ...view, scale: view.scale / 1.25, width: width / ratio, height: height / ratio }
  const visible = objects.filter(object => !object.attributes?.hidden)
  const bounds = [...visible.flatMap(object => finiteBounds(object.equation) ?? []), ...images.map(image => ({
    left: image.center.x - image.width / 2, right: image.center.x + image.width / 2,
    bottom: image.center.y - image.height / 2, top: image.center.y + image.height / 2,
  }))]
  if (bounds.length) {
    const left = Math.min(...bounds.map(b => b.left)), right = Math.max(...bounds.map(b => b.right))
    const bottom = Math.min(...bounds.map(b => b.bottom)), top = Math.max(...bounds.map(b => b.top))
    previewView.center = { x: left / 2 + right / 2, y: bottom / 2 + top / 2 }
    const fit = Math.min(right > left ? previewView.width / (right - left) : Infinity,
      top > bottom ? previewView.height / (top - bottom) : Infinity) * 0.8
    if (Number.isFinite(fit)) previewView.scale = Math.max(1e-6, Math.min(100_000, fit))
  }
  // Retain relative custom point sizes when boosting small preview geometry.
  const pointEmphasis = Math.max(1.5, 2 / (defaultAttributes.thickness * ratio))
  const simplified = visible.map(object => {
    const attributes = object.attributes ?? (object.equation.kind === 'angle' ? defaultAngleAttributes : defaultAttributes)
    return { ...object, degreeBadge: undefined, attributes: { ...attributes, labelVisible: false, lineStyle: 'solid' as const,
      thickness: 0.7 * Math.max(2 / ratio, attributes.thickness * 1.5),
      size: 0.5 * Math.max(3 / ratio, attributes.size * pointEmphasis) } }
  })
  draw(context, previewView, simplified, new Set(), [], new Set(), [], undefined, false, undefined, undefined, background)
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.globalCompositeOperation = 'destination-over'
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}
