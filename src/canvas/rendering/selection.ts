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
    let target: ScreenPoint | undefined
    if (equation.kind === 'point') {
      const [center, other] = pointScreens(equation.point, view)
      // Projective points at infinity already have a pair of edge markers.
      if (!center || other) continue
      target = center
      if (pointInBounds(center, bounds)) {
        const radius = overlapping.get(index)
        if (name && radius) {
          const offset = radius + 10
          drawLocatorName(ctx, view, name, center.x, center.y + (center.y + offset <= view.height - 10 ? offset : -offset))
        }
        continue
      }
    } else if (equation.kind === 'region' || row === undefined || !regionRows.has(row)) {
      target = offscreenTarget(object, view, bounds)
    }
    if (target) drawEdgeArrow(ctx, view, target, name)
  }
  ctx.restore()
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

function drawEdgeArrow(ctx: CanvasRenderingContext2D, view: View, target: ScreenPoint, name?: string) {
  const cx = view.width / 2, cy = view.height / 2
  const dx = target.x - cx, dy = target.y - cy
  const length = Math.hypot(dx, dy)
  if (Math.abs(dx) <= cx && Math.abs(dy) <= cy || !Number.isFinite(length)) return
  const ux = dx / length, uy = dy / length
  const inset = Math.min(13, cx / 2, cy / 2)
  // The view controls occupy the bottom edge of the canvas.
  const verticalInset = uy > 0 ? Math.min(48, cy / 2) : inset
  const along = Math.min((cx - inset) / Math.abs(ux), (cy - verticalInset) / Math.abs(uy))
  const x = cx + ux * along, y = cy + uy * along
  ctx.beginPath()
  ctx.moveTo(x - 9 * ux - 6 * uy, y - 9 * uy + 6 * ux)
  ctx.lineTo(x, y)
  ctx.lineTo(x - 9 * ux + 6 * uy, y - 9 * uy - 6 * ux)
  strokeLocator(ctx)
  if (name) drawLocatorName(ctx, view, name, x - ux * 22, y - uy * 22, ux)
}

function drawLocatorName(ctx: CanvasRenderingContext2D, view: View, name: string, x: number, y: number, ux = 0) {
  if (view.width < 32 || view.height < 32) return
  ctx.font = '600 12px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const width = Math.min(ctx.measureText(name).width, view.width - 16)
  const labelX = Math.max(8 + width / 2, Math.min(view.width - 8 - width / 2, x - ux * width / 2))
  const labelY = Math.max(10, Math.min(view.height - 10, y))
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 4
  ctx.strokeText(name, labelX, labelY, width)
  ctx.fillStyle = selectionInk
  ctx.fillText(name, labelX, labelY, width)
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
