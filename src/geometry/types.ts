/*
 * Defines pure world-space points, lines, bounds, conics, geometry variants, and
 * renderable curve paths. Contains no runtime functions.
 */
// Pure mathematical data. Coordinates and dimensions use world units.
import type { Complex } from './complex'
import type { ComplexCurve, ComplexPoint } from './projective'
export interface Point { x: number; y: number; cp?: ComplexPoint }
// Signed, scale-normalized tests retain information needed by the restriction solver.
export interface ConditionResidual {
  value: number; relation: 'equal' | 'lessEqual'
  normalization?: number // Recover a fixed solver scale without changing displayed truth tolerances.
  power?: 1 | 2 | 4
  satisfied?: boolean // Exact predicate truth for display; searches use the continuous signed value.
  strict?: true // Discrete exclusions require precise companion equations, not tolerance-created roots.
  discrete?: true // Exact truth is in satisfied; value/relation can guide numerical correction.
  complement?: number // Signed <=0 search guide for the opposite truth, used by ! and !=.
  validationOnly?: true // Check tolerance without adding a redundant numerical equation.
}
export type Triangle = readonly [Point, Point, Point]
export interface DistanceMeasurement { value: number; anchor: Point }
export interface Line { a: number; b: number; c: number }
export type ReflectionMirror = Point | Line
// P maps to target + R(P-origin), with R a counterclockwise rotation.
export interface RigidTransform { origin: Point; target: Point; cos: number; sin: number }
export interface Bounds { left: number; right: number; bottom: number; top: number }

// ax² + bxy + cy² + dx + ey + f = 0.
export interface Conic { a: number; b: number; c: number; d: number; e: number; f: number }
export interface ConicAxes {
  local: Conic; angle: number; cos: number; sin: number; epsilon: number
}
// Inclusive coordinate inequality: min <= point[axis] <= max; rays have one infinite bound.
export interface CoordinateRange { axis: 'x' | 'y'; min: number; max: number }
// Inclusive circular bounds in radians, with either orientation.
export interface AngularRange { start: number; sweep: number }
export interface CircularArc extends AngularRange { center: Point; radius: number }
export interface Inversion { center: Point; power: number }
export type Equation = (
  | { kind: 'line'; line: Line; inequality?: CoordinateRange }
  | { kind: 'conic'; conic: Conic; arc?: CircularArc }
) & { image?: { source: Equation; inversion: Inversion } }
export interface Region { kind: 'region'; points: readonly Point[]; disk?: { center: Point; radius: number }; image?: { source: Region; inversion: Inversion } }
// Radians in world orientation. Stored sweeps use the smaller signed representative;
// directed angles use [0, pi). Display copies may have reflex sweeps up to 2pi.
export interface Angle {
  kind: 'angle'; vertex: Point; start: number; sweep: number
  directed?: true // Equivalence class modulo pi; rendered with a counterclockwise sweep.
  complexClass?: Complex // exp(2i theta), independent of logarithm representatives.
}
export type Geometry = Equation | { kind: 'point'; point: Point } | Region | Angle

// Cartesian parameterizations evaluated by pointAt(). Constructed lines retain
// their anchors and directions; circles measure angles from the world x axis.
export type CurveParameterization =
  | { kind: 'line'; origin: Point; direction: Point; segment?: boolean; ray?: boolean }
  | PolarConic
  | { kind: 'parallel'; center: Point; offset: Point; direction: Point }
  | { kind: 'crossing'; center: Point; u: Point; v: Point }
  | { kind: 'empty' }

// F + l (U cos(t) + V sin(t)) / (1 + e cos(t)), with orthonormal U/V.
// Retain 1-e separately to avoid cancellation near parabolic eccentricity.
export interface PolarConic {
  kind: 'conic'; focus: Point; u: Point; v: Point
  l: number; eccentricity: number; oneMinusE: number
  range?: AngularRange // Bounds in this frame's angular coordinates.
}

// Every constructed curve carries both equivalent Cartesian representations.
export interface Curve { equation: Equation; parameterization: CurveParameterization; projective?: ComplexCurve }
export interface LineCurve extends Curve {
  equation: Extract<Equation, { kind: 'line' }>
  parameterization: Extract<CurveParameterization, { kind: 'line' }>
}
export interface Tangency { contact: Point; curve: LineCurve }
export type CurveParameter =
  | { kind: 'line' | 'conic'; value: number }
  | { kind: 'parallel' | 'crossing'; value: number; branch: -1 | 1 }
// Immutable input state, including parameters retained through changes of family.
export interface PointInput extends Point {
  cpInitial?: ComplexPoint // Constructor initializer; explicit source edits reset retained CP coordinates.
  locked?: true // Application-owned anchor; text edits may still replace its coordinates.
  parameters?: readonly CurveParameter[]
  retainPrecision?: true // Wizard-solved literals retain exact inputs behind compact source coordinates.
}

// dashOffset is signed world-space path length from an intrinsic pattern anchor.
export type CurvePath =
  | { kind: 'ellipse'; center: Point; rx: number; ry: number; angle: number }
  | { kind: 'arc'; center: Point; radius: number; start: number; sweep: number }
  | { kind: 'quadratic'; start: Point; control: Point; end: Point; dashOffset?: number }
  | { kind: 'polyline'; points: Point[]; dashOffset?: number }
  | { kind: 'point'; point: Point }
