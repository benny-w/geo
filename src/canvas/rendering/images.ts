/* Image loading, drawing, and picking use the same screen rectangle. */
import type { CanvasImage } from '../../document/images'
import { toScreen, type View, type ScreenPoint } from '../view'

export function imageRect(image: CanvasImage, view: View) {
  const center = toScreen(image.center, view)
  const width = image.width * view.scale, height = image.height * view.scale
  return { left: center.x - width / 2, top: center.y - height / 2, width, height }
}

export function pickImage(images: readonly CanvasImage[], view: View, point: ScreenPoint, selected?: string) {
  for (const image of [...images].reverse()) {
    const rect = imageRect(image, view)
    const corner = image.id === selected && Math.abs(point.x - rect.left - rect.width) <= 9 && Math.abs(point.y - rect.top - rect.height) <= 9
    if (corner || point.x >= rect.left && point.x <= rect.left + rect.width && point.y >= rect.top && point.y <= rect.top + rect.height) return { image, corner }
  }
}

export function createImageRenderer(document: Document, invalidate: () => void) {
  const cache = new Map<string, HTMLImageElement>()
  return {
    draw(ctx: CanvasRenderingContext2D, view: View, images: readonly CanvasImage[], selected?: string) {
      const sources = new Set(images.map(image => image.source))
      for (const [source, element] of cache) if (!sources.has(source)) {
        element.onload = element.onerror = null
        cache.delete(source)
      }
      for (const image of images) {
        let element = cache.get(image.source)
        if (!element) {
          element = document.createElement('img')
          element.onload = invalidate
          element.onerror = invalidate
          cache.set(image.source, element)
          element.src = image.source
        }
        const rect = imageRect(image, view)
        if (element.complete && element.naturalWidth) ctx.drawImage(element, rect.left, rect.top, rect.width, rect.height)
        if (selected === image.id) {
          ctx.save()
          ctx.strokeStyle = '#527ec4'
          ctx.lineWidth = 1.5
          ctx.strokeRect(rect.left, rect.top, rect.width, rect.height)
          ctx.fillStyle = '#527ec4'
          ctx.fillRect(rect.left + rect.width - 5, rect.top + rect.height - 5, 10, 10)
          ctx.restore()
        }
      }
    },
    dispose() {
      for (const element of cache.values()) element.onload = element.onerror = null
      cache.clear()
    },
  }
}
