/* Resolves construction-defined endpoints into display-only line bounds. */
import type { Equation, Geometry, Point } from '../geometry/types'
import type { ProgramResult } from '../language/types'
import type { LineExtent } from './attributes'

export interface LinePoint { reference: string; label: string; point: Point }

export function pointsOnLine(result: ProgramResult, equation: Equation): LinePoint[] {
  return result.graphs.flatMap(graph => {
    if (graph.equation.kind !== 'point') return []
    const value = result.lineValues.get(graph.row)
    if (value?.kind !== 'point' || !result.isPointOnCurve(value, equation)) return []
    return [{ reference: graph.name ? `name:${graph.name}` : `row:${graph.row}`,
      label: graph.name ?? `Point (row ${graph.row})`, point: value.point }]
  })
}

export function lineDisplayGeometry(geometry: Geometry, extent: LineExtent | undefined, points: readonly LinePoint[]): Geometry {
  // Segments and rays keep their mathematical bounds and existing controls.
  if (geometry.kind !== 'line' || geometry.inequality || !extent || extent.mode === 'screen') return geometry
  const axis = Math.abs(geometry.line.b) >= Math.abs(geometry.line.a) ? 'x' : 'y'
  const endpoints = extent.mode === 'points' ?
    [points.find(point => point.reference === extent.from), points.find(point => point.reference === extent.to)] : points
  // Missing endpoints keep the setting, but cannot define a visible segment.
  if (endpoints.length < 2 || endpoints.some(point => !point)) {
    return { ...geometry, inequality: { axis, min: Infinity, max: -Infinity } }
  }
  let min = Infinity, max = -Infinity
  for (const endpoint of endpoints) {
    const coordinate = endpoint!.point[axis]
    min = Math.min(min, coordinate)
    max = Math.max(max, coordinate)
  }
  return { ...geometry, inequality: { axis, min, max } }
}

// Adding or removing outermost points changes the padding, keeping the tips in place.
export function lineExtentAfterPointChanges(geometry: Geometry, extent: LineExtent,
  before: readonly LinePoint[], after: readonly LinePoint[], defaultExtension: number): LineExtent {
  if (extent.mode !== 'outermost' || geometry.kind !== 'line' || geometry.inequality || geometry.image) return extent
  const current = new Map(after.map(point => [point.reference, point]))
  if (before.length === after.length && before.every(point => current.has(point.reference))) return extent
  const previous = lineDisplayGeometry(geometry, extent, before.map(point => current.get(point.reference) ?? point))
  const next = lineDisplayGeometry(geometry, extent, after)
  if (previous.kind !== 'line' || next.kind !== 'line' || !previous.inequality || !next.inequality ||
    ![previous.inequality.min, previous.inequality.max, next.inequality.min, next.inequality.max].every(Number.isFinite)) return extent
  const direction = previous.inequality.axis === 'x' ? -geometry.line.b : geometry.line.a
  const factor = Math.hypot(geometry.line.a, geometry.line.b) / Math.abs(direction)
  const low = (previous.inequality.min - next.inequality.min) * factor
  const high = (next.inequality.max - previous.inequality.max) * factor
  const start = direction > 0 ? low : high, end = direction > 0 ? high : low
  if (!start && !end) return extent
  return { ...extent,
    ...(start ? { startExtension: Math.min(1e12, Math.max(0, (extent.startExtension ?? defaultExtension) - start)) } : {}),
    ...(end ? { endExtension: Math.min(1e12, Math.max(0, (extent.endExtension ?? defaultExtension) - end)) } : {}),
  }
}
