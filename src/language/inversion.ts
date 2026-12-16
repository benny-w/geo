/* Maps evaluated constructions while retaining inverse-image region conditions. */
import { invertAngle, invertCurve, invertPoint, invertRegion } from '../geometry/inversion'
import { circleFrame, circleRadius } from '../geometry/circles'
import type { Inversion } from '../geometry/types'
import type { ProgramResult, Value } from './types'
import { numberValue } from './values'

export function inversionError(message: string): Error { return new Error(message) }
export function inversionArguments(center: Value, radius?: Value, negative = false): Inversion {
  if (!radius && center.kind === 'curve') {
    const frame = circleFrame(center), r = circleRadius(center)
    if (frame && r && Number.isFinite(r * r)) return { center: frame.focus, power: (negative ? -1 : 1) * r * r }
  }
  if (center.kind === 'point' && (radius?.kind === 'number' || radius?.kind === 'curve')) {
    const length = numberValue(radius)?.value
    if (length !== undefined && length > 0 && length ** 2 > 0 && Number.isFinite(length ** 2)) {
      return { center: center.point, power: (negative ? -1 : 1) * length ** 2 }
    }
  }
  throw inversionError('Expected a positive-radius circle, or a point and positive radius.')
}

export function inversionImage(value: Value, inversion: Inversion): Value {
  switch (value.kind) {
    case 'point': {
      const point = invertPoint(value.point, inversion)
      if (!point) throw inversionError('The inversion center has no finite image.')
      return { kind: 'point', point }
    }
    case 'curve': {
      const curve = invertCurve(value, inversion)
      if (!curve) throw inversionError('Only lines, circles and their bounded parts can be inverted.')
      return { kind: 'curve', ...curve }
    }
    case 'region': return invertRegion(value, inversion)
    case 'polygon': return { kind: 'polygon', edges: value.edges.map(edge => inversionImage(edge, inversion) as typeof edge), region: invertRegion(value.region, inversion) }
    case 'angle': {
      const angle = invertAngle(value, inversion)
      if (!angle) throw inversionError('An angle at the inversion center has no finite image.')
      return angle
    }
    case 'list': return { kind: 'list', items: value.items.map(item => inversionImage(item, inversion)) }
    case 'trace': return { kind: 'trace', object: inversionImage(value.object, inversion) as typeof value.object }
    case 'number': {
      const anchor = value.measurement && invertPoint(value.measurement.anchor, inversion)
      return { ...value, measurement: anchor && value.measurement ? { value: value.measurement.value, anchor } : undefined }
    }
    default: return value
  }
}

function unsupported(value: Value): boolean {
  if (value.kind === 'curve') return value.equation.kind === 'conic' && circleRadius(value) === undefined
  if (value.kind === 'list') return value.items.some(unsupported)
  if (value.kind === 'trace') return unsupported(value.object)
  if (value.kind === 'polygon') return value.edges.some(unsupported)
  return false
}

export function excludedInversionRows(result: ProgramResult): ReadonlySet<number> {
  const excluded = new Set([...result.lineValues].filter(([, value]) => unsupported(value)).map(([row]) => row))
  const pending = [...excluded]
  while (pending.length) for (const dependent of result.dependencyGraph.dependents.get(pending.pop()!) ?? []) {
    if (!excluded.has(dependent)) { excluded.add(dependent); pending.push(dependent) }
  }
  return excluded
}
