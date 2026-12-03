/* Tests triangle-center identities in isolated, constraint-preserving program trials.
 * The caller owns reevaluation; no trial inputs, histories, or results are published.
 */
import { errors } from '../errors'
import { pointOnCurve } from '../geometry/parameterization'
import { supportedTriangleCenters, triangleCenter } from '../geometry/triangle-centers'
import { triangleFrame } from '../geometry/triangle-frame'
import type { Point, PointInput, Triangle } from '../geometry/types'
import { triangleArguments } from './builtins/triangle-centers'
import { referencedNames } from './dependencies'
import { isEditablePoint } from './editable-points'
import type { Expression } from './parser'
import type { ProgramLine } from './program'
import type { ProgramResult, Value } from './types'

type Call = Extract<Expression, { kind: 'call' }>
interface TrialContext {
  lines: readonly ProgramLine[]
  initial: ProgramResult
  evaluate(inputs: ReadonlyMap<number, PointInput>): ProgramResult
  read(expression: Expression, result: ProgramResult): Value
}
interface Sample { point: Point; triangle: Triangle; scale: number }

function sample(call: Call, result: ProgramResult, read: TrialContext['read']): Sample {
  const [point, ...args] = call.arguments.map(expression => read(expression, result))
  if (point.kind !== 'point') throw errors.identifyCenterArguments()
  const triangle = triangleArguments(args, errors.identifyCenterArguments)
  const frame = triangleFrame(triangle)
  if (!frame) throw errors.triangleCenterUndefined('IdentifyCenter')
  return { point: point.point, triangle, scale: frame.scale }
}

function matches({ point, triangle, scale }: Sample, index: number): boolean {
  const center = triangleCenter(triangle, index)
  if (!center) return false
  // Relative to triangle size, with a small allowance for world-coordinate ulps.
  const tolerance = 2e-7 * scale + 16 * Number.EPSILON * Math.max(
    Math.abs(point.x), Math.abs(point.y), Math.abs(center.x), Math.abs(center.y))
  return Math.hypot(point.x - center.x, point.y - center.y) <= tolerance
}

function relevantRows(call: Call, { lines, initial }: TrialContext): Set<number> {
  const graph = initial.dependencyGraph
  const relevant = new Set<number>()
  const pending = [...referencedNames(call)].flatMap(name => [...graph.definitions.get(name) ?? []])
  const restrictions = lines.filter(line => line.statement?.expression.kind === 'call' && line.statement.expression.name === 'Restrict')
  do {
    while (pending.length) {
      const row = pending.pop()!
      if (relevant.has(row)) continue
      relevant.add(row)
      pending.push(...graph.dependencies.get(row) ?? [])
    }
    // A condition can couple the queried construction to other original inputs.
    for (const restriction of restrictions) {
      if (!relevant.has(restriction.row) && [...graph.dependencies.get(restriction.row) ?? []].some(row => relevant.has(row))) {
        pending.push(restriction.row)
      }
    }
  } while (pending.length)
  return relevant
}

function different(first: Sample, second: Sample): boolean {
  const next = [...second.triangle, second.point]
  return [...first.triangle, first.point].some((point, i) => {
    return Math.hypot(point.x - next[i].x, point.y - next[i].y) > 1e-5 * first.scale
  })
}

export function identifyCenter(call: Call, context: TrialContext): number {
  const { initial, lines } = context
  const original = sample(call, initial, context.read)
  let candidates: readonly number[] = supportedTriangleCenters.filter(index => matches(original, index))
  if (!candidates.length) throw errors.identifyCenterNoMatch()
  const relevant = relevantRows(call, context)
  const origins = lines.filter(line => relevant.has(line.row) && line.statement &&
    isEditablePoint(line.statement.expression) && initial.lineValues.get(line.row)?.kind === 'point')
  if (!origins.length) throw errors.identifyCenterTrials()
  const samples = [original]
  type Motion = { row?: number; axis?: 'x' | 'y' }
  const motions: Motion[] = origins.flatMap(origin => [{ row: origin.row, axis: 'x' as const }, { row: origin.row, axis: 'y' as const }])
  let preferred: Motion | undefined, exploration = 0
  // Fixed seeds keep reevaluation deterministic. Move all relevant original inputs
  // independently, rather than applying a shared translation or triangle symmetry.
  for (let attempt = 0; attempt < 48 && samples.length < 7; attempt++) {
    const inputs = new Map(initial.pointInputs)
    const amplitude = original.scale * [0.15, 0.35, 0.7, 0.25, 1.2, 0.5][attempt % 6]
    // If moving all inputs breaks an implicit constraint on an upstream point,
    // try one coordinate at a time and reuse any feasible direction we discover.
    const motion: Motion = attempt < 6 ? {} : preferred && attempt % 3 !== 0 ? preferred : motions[exploration++ % motions.length]
    for (const origin of origins) {
      if (motion.row !== undefined && motion.row !== origin.row) continue
      const value = initial.lineValues.get(origin.row)!
      if (value.kind !== 'point') continue
      const phase = (origin.row + 1) * 2.399963229728653 + (attempt + 1) * 1.618033988749895
      const target = { x: value.point.x + (motion.axis === 'y' ? 0 : amplitude * Math.sin(phase * 1.7)),
        y: value.point.y + (motion.axis === 'x' ? 0 : amplitude * Math.cos(phase * 2.3)) }
      const curve = initial.pointCurves?.get(origin.row)
      const input = curve ? pointOnCurve(curve, initial.pointInputs.get(origin.row) ?? value.point, target) :
        { ...target, retainPrecision: true as const }
      if (input) inputs.set(origin.row, input)
    }
    const trial = context.evaluate(inputs)
    if (trial.errors.some(error => relevant.has(error.row) && !initial.errors.some(old => old.row === error.row))) continue
    let current: Sample
    try { current = sample(call, trial, context.read) } catch { continue }
    if (!samples.every(previous => different(previous, current))) continue
    candidates = candidates.filter(index => matches(current, index))
    if (!candidates.length) throw errors.identifyCenterNoMatch()
    samples.push(current)
    preferred = motion
  }
  if (samples.length < 4) throw errors.identifyCenterTrials()
  return Math.min(...candidates)
}
