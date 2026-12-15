import { pointScreens } from './projective-points'
/*
 * Places object names and slider value labels near their anchors in CSS pixels.
 * labelAnchor() uses points, visible segment midpoints, inset line ends, or conic
 * anchors. Shared measured layouts support drawing, picking, and bounded offsets.
 */
import { pointAt, parameterAt } from '../../geometry/parameterization'
import type { LabelPlacement, ObjectAttributes } from '../../presentation/attributes'
import { defaultAttributes, lineLabelPosition } from '../../presentation/attributes'
import { clipLine } from '../../geometry/lines'
import { curvePaths } from '../../geometry/curves'
import { conicAnchor } from '../../geometry/conics'
import { arcPoint } from '../../geometry/arcs'
import { regionAnchor } from '../../geometry/regions'
import { angleForDisplay } from '../../geometry/angles'
import type { Angle, Geometry, Point } from '../../geometry/types'
import { toScreen, toWorld, visibleBounds, type ScreenPoint, type ScreenRect, type View } from '../view'
import type { DiagramObject } from './renderer'
import { angleMarkerOuterRadius } from './markers'
import { labelFont, labelFontAt, measureLabelText, type LabelRun } from './label-text'
import { drawLabelRun } from './latex-label'
import { angleLabelInk, clearAngleMarkers, positionLabels } from './label-positioning'

export interface LabelOptions {
  fontSize?: number
  sizes?: Readonly<Record<string, number>>
  automatic?: boolean
  outline?: boolean
  placements?: Readonly<Record<string, LabelPlacement>>
}

export const labelId = (row: number | undefined, key = '') => `${row ?? 'screen'}:${key}`

export interface WorldLabel extends Omit<ScreenLabel, 'anchor'> { worldAnchor: Point }

export interface ScreenLabel { text: string; anchor: ScreenPoint; offset?: number; color?: string; centered?: boolean; keepVisible?: boolean; row?: number; placement?: LabelPlacement }

export interface LabelLayout {
  text: string
  fontSize: number
  anchor: ScreenPoint
  origin: ScreenPoint
  bounds: ScreenRect
  runs: LabelRun[]
  baseline: CanvasTextBaseline
  color: string
  placement?: LabelPlacement
  row?: number
  key: string
}

// Store offsets at the 14px reference font, with the displayed distance capped at 120px.
export function limitLabelOffset(offset: ScreenPoint, fontSize = 14): ScreenPoint {
  const distance = Math.hypot(offset.x, offset.y)
  const factor = (distance > 120 ? 120 / distance : 1) * 14 / fontSize
  return { x: offset.x * factor, y: offset.y * factor }
}

function placeLabel(layout: LabelLayout, placement: LabelPlacement | undefined, view: View): LabelLayout | undefined {
  if (placement) {
    const scale = layout.fontSize / 14
    const offset = limitLabelOffset({ x: placement.offset.x * scale, y: placement.offset.y * scale })
    const dx = layout.anchor.x + offset.x - layout.origin.x
    const dy = layout.anchor.y + offset.y - layout.origin.y
    layout = { ...layout, placement, origin: { x: layout.origin.x + dx, y: layout.origin.y + dy },
      bounds: { left: layout.bounds.left + dx, right: layout.bounds.right + dx,
        top: layout.bounds.top + dy, bottom: layout.bounds.bottom + dy } }
  }
  const { left, right, top, bottom } = layout.bounds
  return right >= 0 && left <= view.width && bottom >= 0 && top <= view.height ? layout : undefined
}

function isVisible(point: ScreenPoint, view: View): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y) &&
    point.x >= 0 && point.x <= view.width && point.y >= 0 && point.y <= view.height
}

export function labelAnchor(geometry: Exclude<Geometry, Angle>, view: View): ScreenPoint | undefined {
  if (geometry.kind === 'point') return pointScreens(geometry.point,view)[0]
  if (geometry.kind === 'region') {
    const anchor = regionAnchor(geometry)
    return anchor ? toScreen(anchor, view) : undefined
  }
  if (geometry.kind === 'line') {
    const path = curvePaths(geometry, visibleBounds(view), 0.35 / view.scale)[0]
    if (path?.kind !== 'polyline') return undefined
    const [start, end] = path.points
    if (geometry.inequality) {
      return toScreen({ x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }, view)
    }
    let p = toScreen(start, view), q = toScreen(end, view)
    if (view.rotation) {
      const a = p.y - q.y, b = q.x - p.x
      const clipped = clipLine({ a, b, c: a * p.x + b * p.y }, { left: 0, right: view.width, bottom: 0, top: view.height })
      if (!clipped) return
      ;[p, q] = clipped
    }
    const dx = q.x - p.x, dy = q.y - p.y
    // Prefer the right end of mostly horizontal lines and the top end of steep
    // lines, independent of the equation's sign or construction direction.
    const preferQ = Math.abs(dx) >= Math.abs(dy) ? dx > 0 : dy < 0
    const tip = preferQ ? q : p, other = preferQ ? p : q
    const length = Math.hypot(dx, dy)
    const fraction = length ? Math.min(20 / length, 0.5) : 0
    return { x: tip.x + fraction * (other.x - tip.x), y: tip.y + fraction * (other.y - tip.y) }
  }
  const point = geometry.arc ? arcPoint(geometry.arc, geometry.arc.start + geometry.arc.sweep / 2) : conicAnchor(geometry.conic)
  return point ? toScreen(point, view) : undefined
}

function screenLabelLayout(ctx: CanvasRenderingContext2D, view: View, label: ScreenLabel, keepVisible = false, centered = false, size = 14): LabelLayout | undefined {
  const { text, anchor, offset = 4, centered: centerAbove = false } = label
  if (!label.placement && !isVisible(anchor, view)) return
  const gap = offset * size / 14
  let x = anchor.x + gap, y = anchor.y - gap
  const measured = measureLabelText(ctx, text, size), { width, bounds } = measured
  if (centerAbove) x = anchor.x - width / 2
  if (centered) { x = anchor.x - width / 2; y = anchor.y + size / 2 }
  if (keepVisible) {
    x = Math.max(6 - bounds.left, Math.min(x, view.width - bounds.right - 6))
    y = Math.max(20, 6 - bounds.top, Math.min(y, view.height - bounds.bottom - 6))
  }
  return placeLabel({ text, fontSize: size, anchor, origin: { x, y }, bounds: {
    left: x + bounds.left, right: x + bounds.right,
    top: y + bounds.top, bottom: y + bounds.bottom,
  }, runs: measured.runs, baseline: 'bottom', color: label.color ?? defaultAttributes.color,
    row: label.row, key: '' }, label.placement, view)
}

function angleLabelLayout(ctx: CanvasRenderingContext2D, view: View, angle: Angle, name: string | undefined, attributes: ObjectAttributes, placement?: LabelPlacement, size = 14): LabelLayout | undefined {
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  const prefix = name ? `${name} = ` : ''
  const value = Math.abs(angle.sweep) * 180 / Math.PI
  const precision = attributes.decimalPlaces
  const degrees = `${precision === undefined ? value.toFixed(0) : value.toFixed(precision)}°`
  // Reserve the full degree field so changing digits cannot move the layout or baseline.
  const reserved = `360${precision ? `.${'0'.repeat(precision)}` : ''}°`
  const field = measureLabelText(ctx, reserved, size).width >= measureLabelText(ctx, degrees, size).width ? reserved : degrees
  const measured = measureLabelText(ctx, `${prefix}${field}`, size)
  const left = -measured.bounds.left, right = measured.bounds.right
  const ascent = -measured.bounds.top, descent = measured.bounds.bottom
  const width = left + right, height = ascent + descent
  const middle = angle.start + angle.sweep / 2 + (view.rotation ?? 0)
  const dx = Math.cos(middle), dy = -Math.sin(middle)
  // Keep the reserved label box just outside the arc in every quadrant.
  const distance = angleMarkerOuterRadius(angle, attributes, view) + attributes.thickness / 2 + 2 * size / 14 + Math.abs(dx) * width / 2 + Math.abs(dy) * height / 2
  const vertex = toScreen(angle.vertex, view)
  const center = { x: vertex.x + distance * dx, y: vertex.y + distance * dy }
  const x = center.x - (right - left) / 2, y = center.y + (ascent - descent) / 2
  if (!placement && !isVisible(vertex, view) && !isVisible(center, view)) return
  const inset = 3.5
  const labelX = Math.max(inset + left, Math.min(x, view.width - right - inset))
  const labelY = Math.max(inset + ascent, Math.min(y, view.height - descent - inset))
  return placeLabel({ text: `${prefix}${degrees}`, fontSize: size, anchor: vertex, origin: { x: labelX, y: labelY },
    bounds: { left: labelX - left, right: labelX + right, top: labelY - ascent, bottom: labelY + descent },
    runs: [...(prefix ? measureLabelText(ctx, prefix, size).runs : []),
      { text: degrees, x: measured.width,
        y: 0, font: labelFontAt(size), align: 'right' }],
    baseline: 'alphabetic', color: defaultAttributes.color, key: '' }, placement, view)
}

// Drawing and picking consume the same measured layouts in CSS pixels.
export function labelLayouts(ctx: CanvasRenderingContext2D, view: View, objects: DiagramObject[], screenLabels: readonly ScreenLabel[] = [], options: LabelOptions = {}, preview: readonly Geometry[] = []): LabelLayout[] {
  ctx.save()
  ctx.font = labelFont
  ctx.textAlign = 'left'
  ctx.textBaseline = 'bottom'
  const layouts: LabelLayout[] = []
  const angleInk = options.automatic ? [] : angleLabelInk(view, objects, preview)
  for (const object of objects) {
    if (object.trace) continue
    ctx.textBaseline = 'bottom'
    const attributes = object.attributes ?? defaultAttributes
    const name = attributes.label ?? object.name
    const key = object.labelKey ?? ''
    const frame = object.parameterization
    const infiniteLine = frame?.kind === 'line' && !frame.segment && !frame.ray
    const screenEdge = infiniteLine && lineLabelPosition(attributes, key) === 'screen'
    const placement = options.placements?.[labelId(object.row, key)] ?? (options.automatic || screenEdge ? undefined : attributes.labelPlacements?.[key] ??
      (infiniteLine ? { parameter: { kind: 'line' as const, value: 0 }, offset: { x: 4, y: -4 } } : undefined))
    const size = options.sizes?.[labelId(object.row, key)] ?? options.fontSize ?? 14
    const labelVisible = object.attributes?.labelVisible ?? (object.equation.kind !== 'region' && defaultAttributes.labelVisible)
    if (attributes.hidden || !labelVisible) continue
    if (object.equation.kind === 'line' && object.equation.inequality &&
      object.equation.inequality.min > object.equation.inequality.max) continue
    let layout: LabelLayout | undefined
    if (object.equation.kind === 'angle') {
      layout = angleLabelLayout(ctx, view, angleForDisplay(object.equation, attributes.angleDisplay === 'directional'), attributes.label, attributes, placement, size)
    } else if (name) {
      const parameter = placement?.parameter
      const worldAnchor = parameter && frame?.kind === parameter.kind ? pointAt(frame, parameter) : undefined
      const anchor = parameter && frame?.kind === parameter.kind ? (worldAnchor && toScreen(worldAnchor, view)) : labelAnchor(object.equation, view)
      const offset = object.equation.kind === 'point' ? Math.max(4, attributes.size / 2 * 14 / size) : 4
      if (anchor) layout = screenLabelLayout(ctx, view, { text: name, anchor, offset, placement },
        object.equation.kind === 'line' && !object.equation.inequality && (!infiniteLine || screenEdge), object.equation.kind === 'region', size)
      if (layout && object.equation.kind === 'point' && !placement && angleInk.length) {
        layout = clearAngleMarkers(view, layout, attributes.size / 2, angleInk, options.outline !== false)
      }
      if (layout && frame && frame.kind !== 'empty' && placement?.parameter?.kind !== frame.kind) {
        layout.placement = { offset: limitLabelOffset({ x: layout.origin.x - layout.anchor.x, y: layout.origin.y - layout.anchor.y }, size),
          parameter: parameterAt(frame, toWorld(layout.anchor, view)) }
      }
    }
    if (layout) {
      layout = { ...layout, key, color: attributes.color, row: object.row }
      layouts.push(layout)
    }
  }
  for (const label of screenLabels) {
    ctx.textBaseline = 'bottom'
    const layout = screenLabelLayout(ctx, view, { ...label, placement: options.placements?.[labelId(label.row)] ?? (options.automatic ? undefined : label.placement) }, label.keepVisible || label.centered, false,
      options.sizes?.[labelId(label.row)] ?? options.fontSize ?? 14)
    if (layout) {
      layouts.push(layout)
    }
  }
  ctx.restore()
  if (!options.automatic) return layouts
  return positionLabels(view, objects, layouts, layouts.filter(layout => !options.placements?.[labelId(layout.row, layout.key)]).map(layout => {
    const object = objects.find(object => object.row === layout.row && (object.labelKey ?? '') === layout.key)
    return { layout, pointRadius: object?.equation.kind === 'point' ? (object.attributes ?? defaultAttributes).size / 2 : undefined,
      radial: object?.equation.kind === 'angle' }
  }))
}

export function hitTestLabels(layouts: readonly LabelLayout[], point: ScreenPoint): LabelLayout | undefined {
  return [...layouts].reverse().find(({ bounds }) => point.x >= bounds.left - 2 && point.x <= bounds.right + 2 &&
    point.y >= bounds.top - 2 && point.y <= bounds.bottom + 2)
}

export function drawLabels(ctx: CanvasRenderingContext2D, view: View, objects: DiagramObject[], screenLabels: readonly ScreenLabel[] = [], options: LabelOptions = {}, preview?: readonly Geometry[]) {
  ctx.save()
  ctx.font = labelFont
  ctx.textAlign = 'left'
  ctx.textBaseline = 'bottom'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#fff'
  ctx.fillStyle = defaultAttributes.color
  for (const layout of labelLayouts(ctx, view, objects, screenLabels, options, preview)) {
    ctx.lineWidth = 3 * layout.fontSize / 14
    ctx.fillStyle = layout.color
    ctx.textBaseline = layout.baseline
    for (const run of layout.runs) {
      ctx.textBaseline = layout.baseline
      drawLabelRun(ctx, run, layout.origin.x, layout.origin.y, options.outline !== false)
    }
  }
  ctx.restore()
}
