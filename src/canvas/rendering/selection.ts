/* Draws screen-space selection markers and the drag rectangle. */
import { conicFocusContains } from '../../geometry/conic-fill'
import { pathIntersectsBounds, pointInBounds } from '../../geometry/path-bounds'
import { closestPoint } from '../../geometry/projection'
import { inversionFillRegion, regionBoundaries } from '../../geometry/region-paths'
import { nearestRegionBoundaryPoint, regionContainsPoint } from '../../geometry/regions'
import type { Bounds } from '../../geometry/types'
import { hasFill } from '../../presentation/attributes'
import { toScreen, type ScreenPoint, type ScreenRect, type View } from '../view'
import { displayedEquation, objectPaths, screenPath } from './paths'
import { pointScreens } from './projective-points'
import type { DiagramObject } from './renderer'

const selectionInk = '#3565b0'
type EdgeIndicator = { target: ScreenPoint; tip: ScreenPoint; ux: number; uy: number; name?: string }

export function drawSelectionLocations(ctx: CanvasRenderingContext2D, view: View, objects: readonly DiagramObject[],
  selected: ReadonlySet<number>, overlapping: ReadonlyMap<number, number>) {
  if (!selected.size) return
  const items = [...selected].flatMap(index => {
    const object = objects[index]
    return object && !object.trace && !object.attributes?.hidden ? [{ object, index }] : []
  })
  const regionRows = new Set(items.flatMap(({ object }) => object.row !== undefined && object.equation.kind === 'region' ? [object.row] : []))
  const showName = new Set(items.map(({ object }) => object.row ?? object)).size === 1
  const bounds = { left: 0, right: view.width, bottom: 0, top: view.height }
  ctx.save()
  ctx.setLineDash([])
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const { object, index } of items) {
    const { equation, row } = object
    const name = showName ? object.name ?? (row === undefined ? undefined : `Line ${row}`) : undefined
    if (equation.kind === 'point') {
      const [center, other] = pointScreens(equation.point, view)
      // Projective points at infinity already have a pair of edge markers.
      if (!center || other) continue
      if (pointInBounds(center, bounds)) {
        const radius = overlapping.get(index)
        if (name && radius) {
          const offset = radius + 10
          drawLocatorName(ctx, view, name, center.x, center.y + (center.y + offset <= view.height - 10 ? offset : -offset))
        }
      }
    }
  }
  for (const indicator of edgeIndicators(view, items.map(({ object }) => object), regionRows, showName)) drawEdgeArrow(ctx, view, indicator)
  ctx.restore()
}

function edgeIndicators(view: View, objects: readonly DiagramObject[], regionRows: ReadonlySet<number>, showName: boolean): EdgeIndicator[] {
  const bounds = { left: 0, right: view.width, bottom: 0, top: view.height }
  return objects.flatMap(object => {
    const { equation, row } = object
    const name = showName ? object.name ?? (row === undefined ? undefined : `Line ${row}`) : undefined
    if (equation.kind === 'point') {
      const [center, other] = pointScreens(equation.point, view)
      return center && !other ? edgeIndicator(view, center, name) ?? [] : []
    }
    if (equation.kind !== 'region' && row !== undefined && regionRows.has(row)) return []
    const target = offscreenTarget(object, view, bounds)
    return target ? edgeIndicator(view, target, name) ?? [] : []
  })
}

export function hitSelectionIndicator(ctx: CanvasRenderingContext2D, view: View, objects: readonly DiagramObject[], pointer: ScreenPoint) {
  if (!objects.length) return
  const regionRows = new Set(objects.flatMap(object => object.row !== undefined && object.equation.kind === 'region' ? [object.row] : []))
  const showName = new Set(objects.map(object => object.row ?? object)).size === 1
  let closest: EdgeIndicator | undefined
  let distance = Infinity
  for (const indicator of edgeIndicators(view, objects, regionRows, showName)) {
    const { tip, ux, uy, name } = indicator
    const hit = Math.hypot(pointer.x - tip.x + 4 * ux, pointer.y - tip.y + 4 * uy)
    if (hit <= 14 && hit <= distance) {
      closest = indicator
      distance = hit
    } else if (!closest && name && view.width >= 32 && view.height >= 32) {
      ctx.save()
      const { labelX, labelY, width } = locatorNameLayout(ctx, view, name, tip.x - ux * 22, tip.y - uy * 22, ux)
      ctx.restore()
      if (Math.abs(pointer.x - labelX) <= width / 2 + 4 && Math.abs(pointer.y - labelY) <= 9) closest = indicator
    }
  }
  return closest?.target
}

function offscreenTarget({ equation, attributes }: DiagramObject, view: View, bounds: Bounds): ScreenPoint | undefined {
  if (equation.kind === 'point') return
  const boundary = equation.kind === 'region' ? regionBoundaries(equation) : [equation]
  const visible = boundary.some(edge => objectPaths(edge, view, equation.kind === 'region' ? undefined : attributes)
    .some(path => pathIntersectsBounds(screenPath(path, view), bounds)))
  if (visible) return
  if (hasFill(attributes)) {
    const region = equation.kind === 'region' ? equation : equation.kind === 'angle' ? undefined : inversionFillRegion(equation)
    if (region ? regionContainsPoint(region, view.center) :
      equation.kind === 'conic' && !equation.arc && conicFocusContains(equation.conic, view.center)) return
  }
  const point = equation.kind === 'angle' ? equation.vertex : equation.kind === 'region' ?
    nearestRegionBoundaryPoint(equation, view.center) : closestPoint(displayedEquation(equation, view, attributes), view.center)
  return point && toScreen(point, view)
}

function strokeLocator(ctx: CanvasRenderingContext2D) {
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 5
  ctx.stroke()
  ctx.strokeStyle = selectionInk
  ctx.lineWidth = 2.5
  ctx.stroke()
}

function edgeIndicator(view: View, target: ScreenPoint, name?: string): EdgeIndicator | undefined {
  const cx = view.width / 2, cy = view.height / 2
  const dx = target.x - cx, dy = target.y - cy
  const length = Math.hypot(dx, dy)
  if (Math.abs(dx) <= cx && Math.abs(dy) <= cy || !Number.isFinite(length)) return
  const ux = dx / length, uy = dy / length
  const inset = Math.min(13, cx / 2, cy / 2)
  // The view controls occupy the bottom edge of the canvas.
  const verticalInset = uy > 0 ? Math.min(48, cy / 2) : inset
  const along = Math.min((cx - inset) / Math.abs(ux), (cy - verticalInset) / Math.abs(uy))
  return { target, tip: { x: cx + ux * along, y: cy + uy * along }, ux, uy, name }
}

function drawEdgeArrow(ctx: CanvasRenderingContext2D, view: View, { tip: { x, y }, ux, uy, name }: EdgeIndicator) {
  ctx.beginPath()
  ctx.moveTo(x - 9 * ux - 6 * uy, y - 9 * uy + 6 * ux)
  ctx.lineTo(x, y)
  ctx.lineTo(x - 9 * ux + 6 * uy, y - 9 * uy - 6 * ux)
  strokeLocator(ctx)
  if (name) drawLocatorName(ctx, view, name, x - ux * 22, y - uy * 22, ux)
}

function drawLocatorName(ctx: CanvasRenderingContext2D, view: View, name: string, x: number, y: number, ux = 0) {
  if (view.width < 32 || view.height < 32) return
  const { width, labelX, labelY } = locatorNameLayout(ctx, view, name, x, y, ux)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 4
  ctx.strokeText(name, labelX, labelY, width)
  ctx.fillStyle = selectionInk
  ctx.fillText(name, labelX, labelY, width)
}

function locatorNameLayout(ctx: CanvasRenderingContext2D, view: View, name: string, x: number, y: number, ux: number) {
  ctx.font = '600 12px system-ui, sans-serif'
  const width = Math.min(ctx.measureText(name).width, view.width - 16)
  const labelX = Math.max(8 + width / 2, Math.min(view.width - 8 - width / 2, x - ux * width / 2))
  const labelY = Math.max(10, Math.min(view.height - 10, y))
  return { width, labelX, labelY }
}

export function drawSelectionBox(ctx: CanvasRenderingContext2D, rect: ScreenRect) {
  ctx.save()
  ctx.fillStyle = 'rgba(53, 101, 176, 0.08)'
  ctx.strokeStyle = selectionInk
  ctx.lineWidth = 1
  const width = rect.right - rect.left, height = rect.bottom - rect.top
  ctx.fillRect(rect.left, rect.top, width, height)
  ctx.strokeRect(rect.left, rect.top, width, height)
  ctx.restore()
}
