/* Classifies displayed rows and their appearance capabilities without browser dependencies. */
import type { ProgramResult } from '../language/types'
import type { Equation } from '../geometry/types'
import { formatNumber } from '../utils/format-number'
import type { AttributeTarget } from './attribute-store'
import { inversionFillRegion } from '../geometry/region-paths'
import { pointsOnLine, type LinePoint } from './line-extent'

export interface AttributeDimensions {
  thickness: boolean
  size: boolean
  point?: boolean
  opacity?: boolean
  angle?: boolean
  precision?: boolean
  stroke?: boolean
  marker?: boolean
}

export interface AttributeObject extends AttributeDimensions {
  row: number
  type: string
  name?: string
  defaultLabel: string
  label?: boolean
  allowEmptyLabel?: boolean
  linePoints?: readonly LinePoint[]
  lockable?: boolean
  locked?: boolean
}

export function rowValue(result: ProgramResult, row: number) {
  const value = result.lineValues.get(row)
  return value?.kind === 'trace' ? value.object : value
}

function curveType(geometry: Equation, value: ReturnType<typeof rowValue>) {
  if (geometry.kind === 'line') {
    const bounds = geometry.inequality
    if (!bounds) return 'Line'
    return Number.isFinite(bounds.min) && Number.isFinite(bounds.max) ? 'Segment' : 'Ray'
  }
  if (value?.kind === 'curve' && value.parameterization.kind === 'conic') {
    const e = value.parameterization.eccentricity
    return e === 0 ? 'Circle' : e < 1 ? 'Ellipse' : e === 1 ? 'Parabola' : 'Hyperbola'
  }
  return 'Conic'
}

export function attributeObject(result: ProgramResult, row: number): AttributeObject | undefined {
  const slider = result.sliders.find(slider => slider.row === row)
  const graph = result.graphs.find(graph => graph.row === row)
  const polygon = rowValue(result, row)?.kind === 'polygon'
  const measurement = result.measurements.find(measurement => measurement.row === row)
  let object: AttributeObject
  if (slider) {
    const value = formatNumber(slider.value, 15)
    object = { row, name: slider.name, type: 'Slider', thickness: true, size: true,
      defaultLabel: slider.name ? `${slider.name}=${value}` : value }
  } else if (measurement) {
    object = { row, name: measurement.name, type: 'Distance', thickness: false, size: false,
      defaultLabel: '', allowEmptyLabel: true, precision: true }
  } else if (polygon) {
    const region = result.graphs.find(graph => graph.row === row && graph.equation.kind === 'region')
    if(!region)return
    object = { row, name: region.name, type: 'Polygon', thickness: true, size: false,
      opacity: true, stroke: true, defaultLabel: region.name ?? '' }
  } else if (graph) {
    const geometry = graph.equation
    const type = geometry.kind === 'point' ? 'Point' : geometry.kind === 'region' ? 'Region' :
      geometry.kind === 'angle' ? 'Angle' : curveType(geometry, rowValue(result, row))
    object = { row, name: graph.name, type, thickness: geometry.kind === 'line' || geometry.kind === 'conic' || geometry.kind === 'angle',
      point: geometry.kind === 'point', size: geometry.kind === 'point', opacity: geometry.kind === 'region' || geometry.kind === 'angle' || geometry.kind === 'conic' && !geometry.arc || (geometry.kind === 'line' || geometry.kind === 'conic') && !!inversionFillRegion(geometry),
      stroke: geometry.kind === 'line' || geometry.kind === 'conic' || geometry.kind === 'angle', defaultLabel: geometry.kind === 'angle' ? '' : graph.name ?? '',
      allowEmptyLabel: geometry.kind === 'angle',
      angle: geometry.kind === 'angle', precision: geometry.kind === 'angle',
      marker: geometry.kind === 'angle' || type === 'Segment',
      ...(geometry.kind === 'line' && !geometry.inequality ? { linePoints: pointsOnLine(result, geometry) } : {}) }
  } else return
  object.label = !result.traces.has(row)
  const origin = result.editablePoints.get(row)
  object.lockable = object.point && origin !== undefined && !result.pointCurves?.has(origin) && !result.traces.has(row)
  object.locked = origin !== undefined && !!result.pointInputs.get(origin)?.locked
  return object
}

export function attributeTargets(result: ProgramResult): AttributeTarget[] {
  const preview = (row: number) => result.completions.has(row)
  // Multiple outputs on a polygon row share one target, keyed by the region name.
  const targets = new Map<number, AttributeTarget>()
  for (const graph of result.graphs) {
    const value = result.lineValues.get(graph.row)
    const geometry = graph.equation
    const displayed = rowValue(result, graph.row)
    const type = geometry.kind === 'line' || geometry.kind === 'conic' ? curveType(geometry, displayed) : undefined
    const source = value?.kind === 'trace' && value.sourceName
    const traceSource = source ? result.dependencyGraph.definitions.get(source)?.values().next().value : undefined
    targets.set(graph.row, { row: graph.row, name: graph.name, trace: !!graph.trace, preview: preview(graph.row),
      curveType: geometry.kind === 'conic' && geometry.arc ? 'Arc' : type,
      ...(traceSource !== undefined ? { traceSource } : {}),
      line: graph.equation.kind === 'line' && !graph.equation.inequality ||
        (graph.equation.kind === 'line' || graph.equation.kind === 'conic') && graph.equation.image?.source.kind === 'line',
      conic: graph.equation.kind === 'conic' && !graph.equation.arc ||
        (graph.equation.kind === 'line' || graph.equation.kind === 'conic') && !!inversionFillRegion(graph.equation),
      segment: type === 'Segment',
      kind: displayed?.kind === 'polygon' ? 'polygon' :
        graph.equation.kind === 'point' ? 'point' : graph.equation.kind === 'region' ? 'region' : graph.equation.kind === 'angle' ? 'angle' : 'curve' })
  }
  return [
    ...targets.values(),
    ...result.sliders.map(slider => ({ row: slider.row, name: slider.name, kind: 'slider' as const, preview: preview(slider.row) })),
    ...result.measurements.map(measurement => ({ row: measurement.row, name: measurement.name, kind: 'measurement' as const, preview: preview(measurement.row) })),
  ]
}
