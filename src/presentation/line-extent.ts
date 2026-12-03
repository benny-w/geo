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
