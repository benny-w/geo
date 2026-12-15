import { pointScreens } from './projective-points'
/* Fits nearby label candidates against visible ink and each other in CSS pixels. */
import { pathIntersectsBounds } from '../../geometry/path-bounds'
import type { Bounds, CurvePath, Geometry } from '../../geometry/types'
import { defaultAttributes } from '../../presentation/attributes'
import { toScreen, toWorld, type ScreenPoint, type ScreenRect, type View } from '../view'
import type { LabelLayout } from './labels'
import { objectPaths, screenPath } from './paths'
import { anglePreviewAttributes } from './preview'
import type { DiagramObject } from './renderer'

export interface AutomaticLabel { layout: LabelLayout; pointRadius?: number; radial?: boolean }
interface Ink { path: CurvePath; padding: number }

function expanded(rect: ScreenRect, padding: number): ScreenRect {
  return { left: rect.left - padding, right: rect.right + padding, top: rect.top - padding, bottom: rect.bottom + padding }
}

function worldBounds(rect: ScreenRect, view: View): Bounds {
  const points = [{ x: rect.left, y: rect.top }, { x: rect.left, y: rect.bottom },
    { x: rect.right, y: rect.top }, { x: rect.right, y: rect.bottom }].map(p => toWorld(p, view))
  return { left: Math.min(...points.map(p => p.x)), right: Math.max(...points.map(p => p.x)),
    bottom: Math.min(...points.map(p => p.y)), top: Math.max(...points.map(p => p.y)) }
}

function shifted(layout: LabelLayout, dx: number, dy: number): LabelLayout {
  return { ...layout, origin: { x: layout.origin.x + dx, y: layout.origin.y + dy }, bounds: {
    left: layout.bounds.left + dx, right: layout.bounds.right + dx,
    top: layout.bounds.top + dy, bottom: layout.bounds.bottom + dy,
  } }
}

const center = (rect: ScreenRect): ScreenPoint => ({ x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2 })
const overlaps = (a: ScreenRect, b: ScreenRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
const unit = (x: number, y: number): ScreenPoint => {
  const length = Math.hypot(x, y)
  return length > 1e-8 ? { x: x / length, y: y / length } : { x: Math.SQRT1_2, y: -Math.SQRT1_2 }
}

// The empty side of incident edges gives triangle vertices symmetric outward labels.
function outward(anchor: ScreenPoint, ink: readonly Ink[], view: View): ScreenPoint | undefined {
  const directions: ScreenPoint[] = []
  const local = worldBounds(expanded({ left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y }, 1), view)
  for (const { path } of ink) {
    if (path.kind !== 'polyline' || !pathIntersectsBounds(path, local)) continue
    for (const endpoint of [path.points[0], path.points.at(-1)!]) {
      const p = toScreen(endpoint, view), dx = p.x - anchor.x, dy = p.y - anchor.y
      if (Math.hypot(dx, dy) < 2) continue
      const direction = unit(dx, dy)
      if (!directions.some(d => d.x * direction.x + d.y * direction.y > 0.999)) directions.push(direction)
    }
  }
  const x = -directions.reduce((sum, d) => sum + d.x, 0), y = -directions.reduce((sum, d) => sum + d.y, 0)
  return Math.hypot(x, y) > 1e-8 ? unit(x, y) : undefined
}

function candidates({ layout, pointRadius, radial }: AutomaticLabel): LabelLayout[] {
  const middle = center(layout.bounds), { anchor } = layout
  const result = [layout], scale = layout.fontSize / 14
  if (radial) {
    const direction = unit(middle.x - anchor.x, middle.y - anchor.y)
    // Keep angle captions near their bisector and beyond their marker.
    for (const extra of [0, 8, 16]) for (const side of [0, -10, 10, -20, 20]) {
      result.push(shifted(layout, (direction.x * extra - direction.y * side) * scale, (direction.y * extra + direction.x * side) * scale))
    }
  } else {
    const width = (layout.bounds.right - layout.bounds.left) / 2
    const height = (layout.bounds.bottom - layout.bounds.top) / 2
    for (const extra of [0, 6, 14, 26]) for (let index = 0; index < 8; index++) {
      const angle = -Math.PI / 4 + index * Math.PI / 4
      const dx = Math.cos(angle), dy = Math.sin(angle)
      const distance = (pointRadius ?? 0) + (4 + extra) * scale + Math.abs(dx) * width + Math.abs(dy) * height
      result.push(shifted(layout, anchor.x + dx * distance - middle.x, anchor.y + dy * distance - middle.y))
    }
  }
  return result
}

export function angleLabelInk(view: View, objects: readonly DiagramObject[], preview: readonly Geometry[]): Ink[] {
  const angles = [
    ...objects.filter(object => object.equation.kind === 'angle' && !object.trace && !object.attributes?.hidden),
    ...preview.filter(equation => equation.kind === 'angle').map(equation => ({ equation, attributes: anglePreviewAttributes })),
  ]
  return angles.flatMap(({ equation, attributes = defaultAttributes }) =>
    objectPaths(equation, view, attributes).map(path => ({ path: screenPath(path, view), padding: attributes.thickness / 2 })))
}

export function clearAngleMarkers(view: View, layout: LabelLayout, pointRadius: number, ink: readonly Ink[], outline: boolean): LabelLayout {
  const labelPadding = outline ? 1.5 * layout.fontSize / 14 : 0
  const intersects = ({ bounds }: LabelLayout) => ink.some(({ path, padding }) => {
    const { left, right, top, bottom } = expanded(bounds, padding + labelPadding)
    return pathIntersectsBounds(path, { left, right, bottom: top, top: bottom })
  })
  if (!intersects(layout)) return layout
  return candidates({ layout, pointRadius }).find(candidate => {
    const { left, right, top, bottom } = expanded(candidate.bounds, labelPadding)
    return left >= 0 && right <= view.width && top >= 0 && bottom <= view.height && !intersects(candidate)
  }) ?? layout
}

export function positionLabels(view: View, objects: readonly DiagramObject[], layouts: LabelLayout[], automatic: readonly AutomaticLabel[]): LabelLayout[] {
  if (!automatic.length) return layouts
  const ink: Ink[] = [], points: { point: ScreenPoint; radius: number }[] = []
  for (const object of objects) {
    const attributes = object.attributes ?? defaultAttributes
    if (attributes.hidden) continue
    const geometry = object.equation
    if (geometry.kind === 'point') points.push(...pointScreens(geometry.point,view).map(point => ({point,radius:attributes.size / 2})))
    else if (geometry.kind === 'region') {
      if (object.regionOutline !== false) geometry.points.forEach((point, index) => ink.push({
        path: { kind: 'polyline', points: [point, geometry.points[(index + 1) % geometry.points.length]] }, padding: attributes.thickness / 2 + 3,
      }))
    } else for (const path of objectPaths(geometry, view, attributes)) ink.push({ path, padding: attributes.thickness / 2 + 2 })
  }

  const choices = automatic.map(request => {
    const { layout, pointRadius } = request
    const preferred = pointRadius === undefined ? undefined : outward(layout.anchor, ink, view)
    const options = candidates(request).map(candidate => {
      // Clamp every measured glyph, including scripts and italic bearings.
      const bounds = candidate.bounds
      const dx = Math.max(6 - bounds.left, Math.min(0, view.width - 6 - bounds.right))
      const dy = Math.max(6 - bounds.top, Math.min(0, view.height - 6 - bounds.bottom))
      return shifted(candidate, dx, dy)
    })
    const envelope = {
      left: Math.min(...options.map(option => option.bounds.left)), right: Math.max(...options.map(option => option.bounds.right)),
      top: Math.min(...options.map(option => option.bounds.top)), bottom: Math.max(...options.map(option => option.bounds.bottom)),
    }
    // Most scene geometry cannot reach any candidate; exclude it once per label.
    const nearbyInk = ink.filter(({ path, padding }) => pathIntersectsBounds(path, worldBounds(expanded(envelope, padding), view)))
    const nearbyPoints = points.filter(({ point, radius }) =>
      overlaps(expanded(envelope, radius + 1.5), { left: point.x, right: point.x, top: point.y, bottom: point.y }))
    const scores = options.map(candidate => {
      const bounds = candidate.bounds, middle = center(bounds)
      // Point labels belong near their point, regardless of which side is free.
      // Measuring from the default text origin can favor a distant upper-right
      // candidate over a much closer candidate on another side of an intersection.
      let score = pointRadius !== undefined ? 0.25 * Math.hypot(middle.x - layout.anchor.x, middle.y - layout.anchor.y) :
        0.35 * Math.hypot(candidate.origin.x - layout.origin.x, candidate.origin.y - layout.origin.y)
      if (preferred) {
        const direction = unit(middle.x - layout.anchor.x, middle.y - layout.anchor.y)
        score += 32 * (1 - direction.x * preferred.x - direction.y * preferred.y)
      }
      for (const { point, radius } of nearbyPoints) {
        const distance = Math.hypot(Math.max(bounds.left - point.x, 0, point.x - bounds.right),
          Math.max(bounds.top - point.y, 0, point.y - bounds.bottom))
        if (distance < radius + 1.5) score += 240 + 30 * (radius + 1.5 - distance)
      }
      for (const { path, padding } of nearbyInk) {
        if (pathIntersectsBounds(path, worldBounds(expanded(bounds, padding), view))) score += 180
      }
      return score
    })
    return { index: layouts.indexOf(layout), options, scores, envelope, neighbors: [] as number[] }
  })

  const result = [...layouts]
  const envelopes = layouts.map(layout => layout.bounds)
  for (const choice of choices) envelopes[choice.index] = choice.envelope
  for (const choice of choices) choice.neighbors = envelopes.flatMap((envelope, index) =>
    index !== choice.index && overlaps(expanded(choice.envelope, 3), envelope) ? [index] : [])
  // Revisit earlier labels so source order does not lock in avoidable collisions.
  for (let pass = 0; pass < 3; pass++) for (const { index, options, scores, neighbors } of choices) {
    let best = 0, minimum = Infinity
    options.forEach((option, candidateIndex) => {
      let score = scores[candidateIndex]
      const bounds = expanded(option.bounds, 3)
      for (const otherIndex of neighbors) {
        const other = result[otherIndex]
        const width = Math.min(bounds.right, other.bounds.right) - Math.max(bounds.left, other.bounds.left)
        const height = Math.min(bounds.bottom, other.bounds.bottom) - Math.max(bounds.top, other.bounds.top)
        if (width > 0 && height > 0) score += 300 + width * height * 3
      }
      if (score < minimum - 1e-8) { minimum = score; best = candidateIndex }
    })
    result[index] = options[best]
  }
  return result
}
