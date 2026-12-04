/* Image loading, drawing, and picking use the same screen rectangle. */
import type { CanvasImage } from '../../document/images'
import { toScreen, toWorld, type View, type ScreenPoint } from '../view'

export function imageRect(image: CanvasImage, view: View) {
  const center = toScreen(image.center, view)
  const width = image.width * view.scale, height = image.height * view.scale
  return { left: center.x - width / 2, top: center.y - height / 2, width, height }
}

export function pickImage(images: readonly CanvasImage[], view: View, point: ScreenPoint, selected?: string) {
  const world = toWorld(point, view)
  for (const image of [...images].reverse()) {
    const cornerPoint = toScreen({ x: image.center.x + image.width / 2, y: image.center.y - image.height / 2 }, view)
    const rect = imageRect(image, { ...view, rotation: 0 })
    const local = toScreen(world, { ...view, rotation: 0 })
    const corner = image.id === selected && Math.abs(point.x - cornerPoint.x) <= 9 && Math.abs(point.y - cornerPoint.y) <= 9
    if (corner || local.x >= rect.left && local.x <= rect.left + rect.width && local.y >= rect.top && local.y <= rect.top + rect.height) return { image, corner }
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
        ctx.save()
        const center = toScreen(image.center, view)
        ctx.translate(center.x, center.y)
        ctx.rotate(-(view.rotation ?? 0))
        ctx.translate(-center.x, -center.y)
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
        ctx.restore()
      }
    },
    dispose() {
      for (const element of cache.values()) element.onload = element.onerror = null
      cache.clear()
    },
  }
}
