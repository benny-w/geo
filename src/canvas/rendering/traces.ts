/* Retains trace samples in world space and caches their drawing in a Canvas layer.
 * Ordinary frames stamp only newly departed positions. View changes replay the
 * samples at the new pan, scale, size, or pixel density. Current objects are drawn
 * by the normal renderer, keeping labels and selection out of the retained ink. */
import type { View } from '../view'
import { drawGeometry, type DiagramObject } from './renderer'
import { getSettings } from '../../settings/model'

interface Trail {
  signature: string
  current: DiagramObject[]
}

export function createTraceLayer(document: Document) {
  const trails = new Map<string, Trail>()
  let samples: { key: string; objects: DiagramObject[] }[] = []
  let canvas: HTMLCanvasElement | undefined
  let context: CanvasRenderingContext2D | null = null
  let frameSignature = ''

  return {
    draw(ctx: CanvasRenderingContext2D, view: View, appearance: (objects: readonly DiagramObject[]) => DiagramObject[] = objects => [...objects]) {
      for (const sample of samples) drawGeometry(ctx, view, appearance(sample.objects))
    },
    objects: () => samples.map(sample => sample.objects),
    update(objects: readonly DiagramObject[], view: View, width: number, height: number, activeKeys?: ReadonlySet<string>) {
      const groups = new Map<string, DiagramObject[]>()
      for (const key of activeKeys ?? []) groups.set(key, [])
      for (const object of objects) {
        if (!object.trace) continue
        const group = groups.get(object.trace) ?? []
        // Text placement never changes the retained ink.
        const attributes = object.attributes && { ...object.attributes,
          label: undefined, labelVisible: false, labelPlacements: undefined, lineExtent: undefined }
        group.push({ equation: object.equation, attributes, regionOutline: object.regionOutline, trace: object.trace })
        groups.set(object.trace, group)
      }
      let rebuild = false
      for (const key of trails.keys()) {
        if (groups.has(key)) continue
        trails.delete(key)
        rebuild = true
      }
      if (rebuild) samples = samples.filter(sample => groups.has(sample.key))
      if (!groups.size) {
        canvas = undefined
        context = null
        frameSignature = ''
        return
      }
      if (!view.width || !view.height) return
      if (!canvas) {
        canvas = document.createElement('canvas')
        context = canvas.getContext('2d')
      }
      if (!context) return
      const { curveOverlap, autoAngleSize } = getSettings().canvas
      const signature = JSON.stringify([view, width, height, curveOverlap, autoAngleSize])
      if (frameSignature !== signature) {
        canvas.width = width
        canvas.height = height
        frameSignature = signature
        rebuild = true
      }
      context.setTransform(width / view.width, 0, 0, height / view.height, 0, 0)
      const pending: DiagramObject[][] = []
      for (const [key, current] of groups) {
        const signature = JSON.stringify(current)
        const trail = trails.get(key)
        if (trail?.signature === signature) continue
        if (trail?.current.length) {
          samples.push({ key, objects: trail.current })
          pending.push(trail.current)
        }
        trails.set(key, { signature, current: structuredClone(current) })
      }
      if (rebuild) {
        context.clearRect(0, 0, view.width, view.height)
        for (const sample of samples) drawGeometry(context, view, sample.objects)
      } else {
        for (const sample of pending) drawGeometry(context, view, sample)
      }
      return canvas
    },
    dispose() {
      trails.clear()
      samples = []
      canvas = undefined
      context = null
      frameSignature = ''
    },
  }
}
