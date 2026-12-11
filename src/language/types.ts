/*
 * Defines language values (numbers, curves, points, angles, regions, polygons, lists), row diagnostics, displayed
 * geometry, numeric slider controls, dependency links, and program results. Contains no runtime functions.
 */
import type { Diagnostic } from '../errors'
import type { Complex } from '../geometry/complex'
import type { Angle, ConditionResidual, Curve, DistanceMeasurement, Equation, Geometry, Point, PointInput, Region, Inversion } from '../geometry/types'
import type { SliderRange } from './slider'
import type { IntersectionHistory } from '../geometry/intersection-tracking'
import type { OrderedIntersections } from './constructions'

export type Value =
  | { kind: 'condition'; residuals: readonly ConditionResidual[]; negated?: readonly ConditionResidual[] }
  | { kind: 'number'; value: number; complex?: Complex; measurement?: DistanceMeasurement }
  | ({ kind: 'curve'; distanceFallback?: number; complexDistanceFallback?: Complex } & Curve) // Point-name shorthand also supports numeric contexts.
  | { kind: 'point'; point: Point }
  | Region
  | Angle
  | { kind: 'polygon'; edges: readonly Extract<Value, { kind: 'curve' }>[]; region: Region }
  | { kind: 'list'; items: readonly Value[] }
  | { kind: 'trace'; object: TraceableValue; sourceName?: string }
export type TraceableValue = Extract<Value, { kind: 'point' | 'curve' | 'region' | 'polygon' | 'angle' }>
export interface LineError extends Diagnostic { row: number }
export interface DisplayedMeasurement extends DistanceMeasurement { row: number; name?: string }
export interface DisplayedGraph { row: number; equation: Geometry; name?: string; trace?: string }
export interface DisplayedSlider extends SliderRange { row: number; name?: string; value: number }

export interface DependencyGraph {
  references: Map<number, Set<string>>
  definitions: Map<string, Set<number>>
  dependencies: Map<number, Set<number>>
  dependents: Map<number, Set<number>>
}

export interface ProgramResult {
  intersectionHistory: IntersectionHistory
  intersections(first: Curve, second: Curve): OrderedIntersections | null
  isPointOnCurve(point: Extract<Value, { kind: 'point' }>, equation: Equation): boolean
  sliders: DisplayedSlider[]
  sliderInputs: Map<number, number>
  pointCurves?: Map<number, Curve> // Evaluated domains of top-level constrained point inputs.
  pointInputs: Map<number, PointInput> // Resolved state of top-level Point calls and restricted literals.
  dependencyGraph: DependencyGraph
  inversionHandles?: Map<number, { row: number; inversion: Inversion }>
  editablePoints: Map<number, number> // Display row to original editable definition row, including aliases.
  restrictionSatisfaction?: Map<number, number> // Per-command score, 0 at acceptance and 100 for zero residual.
  restrictedPoints: Set<number> // Original editable definitions controlled by Restrict commands.
  measurements: DisplayedMeasurement[]
  graphs: DisplayedGraph[]
  traces: Map<number, string> // Active trace rows, including temporarily undefined objects.
  variables: Map<string, Value>
  lineValues: Map<number, Value>
  triangleCenterIndices?: Map<number, number> // ETC indices for direct center and identification results.
  completions: Map<number, string> // Validated append-only editor previews; absent from source.
  errors: LineError[]
}
