/* Tool identities, presentation metadata, and construction input rules. */
import type { Geometry } from './geometry/types'
import { maximumPolygonSides } from './geometry/regular-polygons'
import { functionOverloads } from './language/signatures'

interface ToolDefinition {
  label: string
  icon: string
  command?: string
  reusePoints?: boolean
  closesAtFirst?: boolean
  numberInput?: { label: string; positive: boolean }
}

const definitions = {
  pointer: { label: 'Move', icon: 'pointer' },
  point: { label: 'Point', icon: 'point' },
  intersect: { label: 'Intersect', icon: 'intersect', command: 'Intersect' },
  center: { label: 'Midpoint or center', icon: 'midpoint', command: 'Center' },
  line: { label: 'Line', icon: 'line', command: 'Line', reusePoints: true, closesAtFirst: true },
  segment: { label: 'Segment', icon: 'segment', command: 'Segment', closesAtFirst: true },
  segmentLength: { label: 'Segment with given length', icon: 'segment-fixed', numberInput: { label: 'Length', positive: true } },
  ray: { label: 'Ray', icon: 'ray', command: 'Ray', closesAtFirst: true },
  perpendicular: { label: 'Perpendicular line', icon: 'perpendicular', command: 'PerpendicularLine' },
  parallel: { label: 'Parallel line', icon: 'parallel', command: 'ParallelLine' },
  perpendicularBisector: { label: 'Perpendicular bisector', icon: 'line-bisector', command: 'PerpendicularBisector' },
  angleBisector: { label: 'Angle bisector', icon: 'angle-bisector', command: 'AngleBisector' },
  tangent: { label: 'Tangents', icon: 'tangent', command: 'TangentList' },
  polar: { label: 'Polar or pole', icon: 'polar', command: 'Polar' },
  polygon: { label: 'Polygon', icon: 'polygon', command: 'Polygon', reusePoints: true, closesAtFirst: true },
  circle: { label: 'Circle: center through point', icon: 'circle', command: 'Circle' },
  circleRadius: { label: 'Circle: center and radius', icon: 'circle-radius', command: 'Circle', numberInput: { label: 'Radius', positive: false } },
  circleThree: { label: 'Circle through three points', icon: 'circle-three', command: 'Circle' },
  conic: { label: 'Conic through five points', icon: 'conic', command: 'Conic' },
  ellipse: { label: 'Ellipse', icon: 'ellipse', command: 'Ellipse' },
  hyperbola: { label: 'Hyperbola', icon: 'hyperbola', command: 'Hyperbola' },
  parabola: { label: 'Parabola', icon: 'parabola', command: 'Parabola' },
  angle: { label: 'Angle', icon: 'angle', command: 'Angle' },
  distance: { label: 'Distance', icon: 'distance', command: 'Distance' },
  reflect: { label: 'Reflect', icon: 'reflect', command: 'Reflect' },
  foot: { label: 'Foot', icon: 'perpendicular', command: 'Foot' },
} satisfies Record<string, ToolDefinition>

export type ToolMode = keyof typeof definitions
export const constructionTools: Readonly<Record<ToolMode, ToolDefinition>> = definitions

// Canvas selection may accept either order; source calls use their language signature.
export function toolArguments(mode: ToolMode, references: readonly string[], geometry: readonly Geometry[]): readonly string[] {
  const reverse = ((mode === 'perpendicular' || mode === 'parallel') && geometry[0].kind === 'line') ||
    ((mode === 'tangent' || mode === 'distance') && geometry[0].kind !== 'point' && geometry[1]?.kind === 'point')
  return reverse ? [...references].reverse() : references
}

export function acceptsToolInput(mode: ToolMode, inputs: readonly Geometry[], geometry: Geometry): boolean {
  const point = geometry.kind === 'point', line = geometry.kind === 'line', conic = geometry.kind === 'conic'
  const segment = line && !!geometry.inequality && Number.isFinite(geometry.inequality.min) && Number.isFinite(geometry.inequality.max)
  const first = inputs[0]
  switch (mode) {
    case 'pointer': case 'point': return false
    case 'intersect': return line || conic
    case 'center': return point || !first && (segment || conic || geometry.kind === 'region')
    case 'perpendicularBisector': return point || !first && segment
    case 'perpendicular': case 'parallel': return first ? (first.kind === 'point' ? line : point) : point || line
    case 'tangent': return first?.kind === 'point' ? conic : point || conic
    case 'polar': return first ? conic : point || line
    case 'parabola': return first ? line : point
    case 'distance': {
      const path = point || line || conic || geometry.kind === 'region'
      if (!first || first.kind === 'point') return path
      return point || first.kind === 'line' && !first.inequality && line && !geometry.inequality
    }
    case 'angle': return first ? (first.kind === 'point' ? point : line) : point || line
    case 'reflect': return first ? point || line || geometry.kind === 'conic' && geometry.conic.a === geometry.conic.c && geometry.conic.b === 0 : point || line || conic || geometry.kind === 'region' || geometry.kind === 'angle'
    case 'foot': return first ? line : point
    default: return point
  }
}

export function toolInputCount(mode: ToolMode, first: Geometry): number {
  switch (mode) {
    case 'center': case 'perpendicularBisector': return first.kind === 'point' ? 2 : 1
    case 'circleRadius': case 'segmentLength': return 1
    case 'angle': return first.kind === 'point' ? 3 : 2
    case 'circleThree': case 'angleBisector': case 'ellipse': case 'hyperbola': return 3
    case 'conic': return 5
    case 'polygon': return Infinity
    default: return 2
  }
}

// A hover point is not a substitute for an unresolved choice of object type.
export function pointOnlyToolInput(mode: ToolMode, inputs: readonly Geometry[]): boolean {
  switch (mode) {
    case 'pointer': case 'intersect': case 'tangent': case 'polar': case 'reflect': case 'distance': return false
    case 'center': case 'perpendicularBisector': case 'angle': return inputs[0]?.kind === 'point'
    case 'perpendicular': case 'parallel': return inputs[0]?.kind === 'line'
    case 'parabola': case 'foot': return inputs.length === 0
    default: return true
  }
}

export const toolInstructions: Readonly<Record<ToolMode, string>> = {
  pointer: 'Select and move objects, or pan the view.\nClick an object to select it. Drag free points or movable objects; drag empty space to pan.',
  point: 'Create a free point or a point constrained to a curve or intersection.\nClick to create a point. Click a curve or intersection to constrain it.',
  intersect: 'Construct the intersection points of two curves.\nSelect two curves, or click near a crossing to create just that intersection.',
  center: 'Construct the midpoint of two points or a segment, the center of a conic, or the area centroid of a polygon.\nSelect two points, a segment, a conic, or a polygon interior.',
  line: 'Draw the infinite line through two points.\nSelect two points. Click empty space to create a point.',
  segment: 'Draw a segment between two endpoints.\nSelect the two endpoints of the segment.',
  segmentLength: 'Draw a segment with a specified length and a movable endpoint.\nSelect the starting point, then enter the length.',
  ray: 'Draw a ray starting at one point and extending through another.\nSelect the endpoint, then a point in the ray’s direction.',
  perpendicular: 'Draw a line through a point perpendicular to another line.\nSelect a line, then a point on the perpendicular line (either order).',
  parallel: 'Draw a line through a point parallel to another line.\nSelect a line, then a point on the parallel line (either order).',
  perpendicularBisector: 'Draw the perpendicular line through a segment’s midpoint.\nSelect two endpoints, or select a segment.',
  angleBisector: 'Draw the line bisecting the angle at the middle point.\nSelect a point on one arm, the vertex, then a point on the other arm.',
  tangent: 'Construct all tangents from a point to a conic, or all common tangents of two conics.\nSelect a point and a conic, or two conics.',
  polar: 'Construct a point’s polar line or a line’s pole with respect to a conic.\nSelect a point or line, then a conic.',
  polygon: 'Draw a polygon and its interior from an ordered set of vertices.\nSelect vertices in order. Select the first vertex again to close the polygon.',
  circle: 'Draw a circle with a given center through a point.\nSelect the center, then a point on the circle.',
  circleRadius: 'Draw a circle with a given center and radius.\nSelect the center, then enter the radius.',
  circleThree: 'Draw the circle through three points, or their supporting line if they are collinear.\nSelect three points on the circle.',
  conic: 'Draw the conic through five points.\nSelect five points on the conic.',
  ellipse: 'Draw an ellipse with two given foci through a point.\nSelect the two foci, then a point on the ellipse.',
  hyperbola: 'Draw a hyperbola with two given foci through a point.\nSelect the two foci, then a point on the hyperbola.',
  parabola: 'Draw a parabola with a given focus and directrix.\nSelect the focus, then the directrix line.',
  angle: 'Measure the smaller angle between two arms or two supporting lines, from 0° to 180°.\nSelect a point on one arm, the vertex, then the other arm; or select two lines.',
  distance: 'Calculate the shortest distance from a point to another object, or between two infinite lines.\nSelect a point and another object, or select two infinite lines.',
  reflect: 'Reflect an object in a point or line, or invert it in a circle.\nSelect the object to reflect, then a point, line or circle of reflection.',
  foot: 'Construct the perpendicular projection of a point onto a supporting line.\nSelect a point, then the line to project it onto.',
}

export interface CommandField {
  label: string
  type: string
  kind: 'object' | 'number' | 'equation' | 'side'
  multiple?: boolean
  minimum?: number
  list?: boolean
  range?: { min: number; max: number }
}
export interface CommandPlan {
  label: string
  fields: readonly CommandField[]
  arguments(values: readonly (readonly string[])[]): string[]
}
export interface CommandInputState {
  command: string
  plans: readonly CommandPlan[]
  plan: number
  values: string[][]
  active: number
  candidates?: readonly number[]
}

export interface ToolInputState { mode: ToolMode; inputs: readonly Geometry[]; number: boolean }

export function toolStep({ mode, inputs, number }: ToolInputState): string {
  if (number) return ''
  const count = inputs.length, first = inputs[0]
  switch (mode) {
    case 'pointer': return ''
    case 'point': return 'Click to place a point'
    case 'intersect': return count ? 'Select the other curve' : 'Click an intersection, or select two curves'
    case 'center': return count ? 'Select the second point' : 'Select two points, a segment, or a conic'
    case 'perpendicularBisector': return count ? 'Select the second endpoint' : 'Select a segment or its first endpoint'
    case 'perpendicular': case 'parallel': return count ? first.kind === 'point' ? 'Select a line' : 'Select a point' : 'Select a point or line'
    case 'tangent': return count ? first.kind === 'point' ? 'Select a conic' : 'Select a point or another conic' : 'Select a point or conic'
    case 'polar': return count ? 'Select the conic' : 'Select a point or line'
    case 'circle': case 'circleRadius': return count ? 'Select a point on the circle' : 'Select the center'
    case 'segmentLength': return 'Select the starting point'
    case 'parabola': return count ? 'Select the directrix' : 'Select the focus'
    case 'reflect': return count ? 'Select the mirror point, line, or circle' : 'Select the object to reflect'
    case 'foot': return count ? 'Select the line' : 'Select the point to project'
    case 'polygon': return count >= 3 ? 'Select another vertex, or click the first to finish' : `Select vertex ${count + 1}`
    case 'angle': return !count ? 'Select the first arm point or line' : first.kind === 'line' ? 'Select the other line' : count === 1 ? 'Select the vertex' : 'Select the other arm point'
    case 'angleBisector': return ['Select the first arm point', 'Select the vertex', 'Select the other arm point'][count]
    case 'ellipse': case 'hyperbola': return count < 2 ? `Select focus ${count + 1}` : 'Select a point on the curve'
    case 'distance': return count ? first.kind === 'point' ? 'Select the other object' : 'Select a point or parallel line' : 'Select a point or line'
    case 'line': case 'segment': case 'ray': return count ? 'Select the second point' : 'Select the first point'
    default: return `Select point ${count + 1} of ${mode === 'conic' ? 5 : 3}`
  }
}

export function automaticCommandPlans(command: string, plans: readonly CommandPlan[]): number[] {
  if (command === 'Restrict') return [0]
  return plans.flatMap((plan, index) => plan.fields.some(field => field.label === 'Index' || field.list) ||
    command === 'Slider' && plan.fields.length > 2 || plan.label.startsWith('Filtered by') ? [] : [index])
}

export function commandPickValues(plan: CommandPlan, picks: readonly { reference: string; geometry: Geometry }[]): string[][] | undefined {
  const values: string[][] = plan.fields.map(() => [])
  for (const pick of picks) {
    const index = plan.fields.findIndex((field, i) => field.kind === 'object' && (field.multiple || !values[i].length))
    if (index < 0 || !acceptsCommandField(plan.fields[index], pick.geometry)) return
    values[index].push(pick.reference)
  }
  return values
}

const commandLabels: Readonly<Record<string, readonly string[]>> = {
  Arc: ['Start', 'Through', 'End'], ComplementArc: ['Start', 'Through', 'End'],
  MinorArc: ['Start', 'Through', 'End'], MajorArc: ['Start', 'Through', 'End'],
  Rotate: ['Object', 'Angle (°)', 'Center'], Translate: ['Object', 'Translation vector'],
  Invert: ['Object', 'Inversion circle', 'Radius'], NegativeInvert: ['Object', 'Center', 'Radius'],
  InversionImage: ['Object', 'Center', 'Radius'], Slider: ['Minimum', 'Maximum', 'Initial value'],
  Graph: ['Equation'], sqrt: ['Number'], abs: ['Number'], IsogonalConjugate: ['Point', 'Boundary'],
  RegularPolygon: ['First vertex', 'Next vertex', 'Sides', 'Direction'],
  RegularPolygonByCenter: ['Center', 'First vertex', 'Sides', 'Direction'],
  CrossRatio: ['First point', 'Second point', 'Third point', 'Fourth point'],
  AffineRatio: ['First point', 'Second point', 'Third point'],
  HarmonicConjugate: ['First point', 'Second point', 'Third point'], RatioPoint: ['Start', 'End', 'Affine ratio'],
  Vertex: ['Boundary', 'Vertex index'], Side: ['Boundary', 'Side index'],
  ClosestPoint: ['Point', 'Curve'],
}

function commandField(type: string, label: string): CommandField {
  const list = type === 'List<Point>'
  const multiple = list || type.endsWith('…')
  return { label, type: multiple ? 'Point' : type === 'Region' || type === 'Polygon' ? 'Region | Polygon' : type,
    kind: type === 'Number' || type === 'Integer' ? 'number' : type === 'String' ? 'equation' : 'object',
    ...(multiple ? { multiple: true, minimum: list ? 3 : 0, list } : {}) }
}

function fieldArguments(fields: readonly CommandField[], values: readonly (readonly string[])[]): string[] {
  return fields.flatMap((field, index) => field.list ? [`[${values[index].join(', ')}]`] :
    field.kind === 'equation' ? [JSON.stringify(values[index][0])] : values[index])
}

// The language remains authoritative for overloads; tools supply presentation and
// structured builders for conditions rather than asking for source expressions.
export function commandPlans(command: string): CommandPlan[] {
  if (command === 'Restrict') return restrictionPlans()
  const plans = functionOverloads(command).flatMap(types => {
    if (types.includes('Condition')) return []
    if ((command === 'RegularPolygon' || command === 'RegularPolygonByCenter') && types.length === 3) return []
    const fields = types.map((type, index) => {
      const name = type === 'Region' || type === 'Polygon' ? 'Boundary' : type.replace('…', '').replace('List<Point>', 'Vertices')
      let label = commandLabels[command]?.[index] ?? `${name} ${index + 1}`
      if (type === 'Integer' && !commandLabels[command]?.[index]) label = command === 'TriangleCenter' ? 'Center index' : 'Index'
      if (command === 'Invert' && index === 1 && types.length === 3) label = 'Center'
      const field = commandField(type, label)
      if (label === 'Direction' && (command === 'RegularPolygon' || command === 'RegularPolygonByCenter')) {
        field.kind = 'side'
      }
      if (label === 'Sides') field.range = { min: 3, max: maximumPolygonSides }
      return field
    })
    return [{ label: fields.map(field => field.multiple ? 'Vertices' : field.type).join(', ') || 'Free point', fields,
      arguments: (values: readonly (readonly string[])[]) => fieldArguments(fields, values) }]
  })
  if (command === 'Intersect') {
    for (const type of ['Curve', 'Region | Polygon']) {
      const fields = ['Curve', 'Curve', 'Integer', type].map((type, i) => commandField(type, ['First curve', 'Second curve', 'Index', 'Keep points on / inside'][i]))
      plans.push({ label: `Filtered by ${type}`, fields, arguments: values => {
        const args = fieldArguments(fields, values)
        return [...args.slice(0, 3), `${type === 'Curve' ? 'IsOn' : 'IsContained'}(self, ${args[3]})`]
      } })
    }
  }
  if (['Trace', 'Rotate', 'Translate', 'Invert', 'NegativeInvert', 'InversionImage'].includes(command)) {
    const combined: CommandPlan[] = []
    for (const plan of plans) {
      const previous = combined.find(other => JSON.stringify(other.fields.slice(1)) === JSON.stringify(plan.fields.slice(1)))
      if (!previous) { combined.push(plan); continue }
      const types = [...new Set([previous.fields[0].type, plan.fields[0].type].flatMap(type => type.split(' | ')))]
      const fields = [{ ...previous.fields[0], label: 'Object', type: types.join(' | ') }, ...previous.fields.slice(1)]
      previous.fields = fields
      previous.label = fields.map(field => field.type).join(', ')
      previous.arguments = values => fieldArguments(fields, values)
    }
    return combined
  }
  return plans.filter((plan, index) => plans.findIndex(other => JSON.stringify(other.fields) === JSON.stringify(plan.fields)) === index)
}

export function commandInstructions(command: string): string {
  if (command === 'RegularPolygon') return 'Select two consecutive vertices, enter the number of sides, then click the side where the polygon should lie.'
  if (command === 'RegularPolygonByCenter') return 'Select the center and first vertex, enter the number of sides, then click the side for the next vertex.'
  const fields = commandPlans(command)[0]?.fields ?? []
  const values = fields.filter(field => field.kind === 'number' || field.kind === 'equation')
    .map(field => field.label.replace(/^Number \d+$/, 'number').toLowerCase())
  return [fields.some(field => field.kind === 'object') ? 'Select objects on the canvas.' : '',
    values.length ? `Enter ${values.length > 1 ? `${values.slice(0, -1).join(', ')} and ${values.at(-1)}` : `the ${values[0]}`}.` : '']
    .filter(Boolean).join(' ') || 'Click to create a free point.'
}

function restrictionPlans(): CommandPlan[] {
  const plans: CommandPlan[] = []
  for (const predicate of ['IsCoincident', 'IsIntersecting', 'IsOn', 'IsContained', 'IsCollinear', 'IsCyclic', 'IsDistinct', 'IsConcurrent', 'IsParallel', 'IsPerpendicular', 'IsTangent', 'IsConvex']) {
    for (const overload of functionOverloads(predicate)) {
      const sharedPoint = overload[0] === 'Point'
      const types = sharedPoint ? overload : ['Point', ...overload]
      const fields = types.map((type, i) => commandField(type, i === 0 ? 'Point to constrain' : `${type.replace('…', '')} ${i}`))
      plans.push({ label: `${predicate.replace(/^Is/, '')}: ${overload.join(', ')}`, fields,
        arguments: values => {
          const args = fieldArguments(fields, values)
          return [args[0], `${predicate}(${(sharedPoint ? args : args.slice(1)).join(', ')})`]
        } })
    }
  }
  for (const coordinate of ['x', 'y']) {
    const fields = [commandField('Point', 'Point to constrain'), commandField('Number', `${coordinate.toUpperCase()} coordinate`)]
    plans.push({ label: `${coordinate.toUpperCase()} coordinate`, fields,
      arguments: values => [values[0][0], `${values[0][0]}.${coordinate} == ${values[1][0]}`] })
  }
  for (const measurement of ['Distance', 'Angle']) {
    const fields = [commandField('Point', 'Point to constrain'), commandField('Point', 'Reference point'),
      ...(measurement === 'Angle' ? [commandField('Point', 'Other arm')] : []),
      commandField('Number', measurement === 'Angle' ? 'Angle (°)' : 'Distance')]
    plans.push({ label: measurement, fields, arguments: values => {
      const args = fieldArguments(fields, values)
      return [args[0], `${measurement}(${args.slice(0, -1).join(', ')}) == ${args.at(-1)}`]
    } })
  }
  return plans
}

export function validCommandNumber(field: CommandField, text: string): boolean {
  const value = Number(text)
  return !!text.trim() && Number.isFinite(value) && (field.type !== 'Integer' || Number.isInteger(value)) &&
    (!field.range || value >= field.range.min && value <= field.range.max)
}

export function acceptsCommandField(field: CommandField, geometry: Geometry): boolean {
  if (field.kind !== 'object') return false
  return field.type.split(' | ').some(type => {
    switch (type) {
      case 'Object': return true
      case 'Point': return geometry.kind === 'point'
      case 'Curve': return geometry.kind === 'line' || geometry.kind === 'conic'
      case 'Line': case 'Ray': return geometry.kind === 'line'
      case 'Segment': return geometry.kind === 'line' && !!geometry.inequality && Number.isFinite(geometry.inequality.min) && Number.isFinite(geometry.inequality.max)
      case 'Conic': return geometry.kind === 'conic'
      case 'Circle': return geometry.kind === 'conic' && geometry.conic.a !== 0 && geometry.conic.b === 0 && geometry.conic.a === geometry.conic.c
      case 'Region': case 'Polygon': return geometry.kind === 'region'
      case 'Angle': return geometry.kind === 'angle'
      default: return false
    }
  })
}
