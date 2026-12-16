/* Coordinates restriction solving, corrected document passes, and idle recovery.
 * Planning, isolated trial evaluation, and numerical projection have separate owners.
 */
import { errorDiagnostic, errors, type Diagnostic } from '../errors'
import type { Point, PointInput } from '../geometry/types'
import { pointOnCurve } from '../geometry/parameterization'
import { restrictionSearch, type RestrictionSeeds } from '../geometry/restriction-search'
import { locusProjection } from '../geometry/locus-projection'
import { conditionsHold, conditionSatisfaction } from '../geometry/conditions'
import { jointDimensionLimit } from '../geometry/joint-projection'
import { idleEvaluationLimit } from '../geometry/idle-projection'
import { evaluateExpression } from './evaluator'
import { literalPoint } from './editable-points'
import { restrictionHints, restrictionSeeds } from './restriction-hints'
import { prepareRestrictionPlan, prepareRestrictionGroups, type Restriction, type RestrictionGroup } from './restriction-plan'
import { restrictionEvaluator } from './restriction-evaluator'
import { prepareRestrictionSystem, retryRestrictionSystem, solveRestrictionSystem } from './restriction-system'
import type { Constructions } from './constructions'
import type { ProgramLine } from './program'
import type { ProgramResult, Value } from './types'
export { hasRestrictions, restrictedPointOrigins, isRestriction, restrictionArgument } from './restriction-plan'

export interface RestrictionFailures {
  errors: ReadonlyMap<number, Diagnostic>
  blocked: ReadonlySet<number>
  literalPoints: ReadonlyMap<number, PointInput>
}
export type RestrictionEvaluation = { kind: 'source-edit'; previous: ProgramResult } |
  { kind: 'dependency-drag' } | { kind: 'broad-search' }
type Reevaluate = (inputs: ReadonlyMap<number, PointInput>, failures: RestrictionFailures) => ProgramResult
interface Recovery {
  group: RestrictionGroup; baseline: ProgramResult; inputs: ReadonlyMap<number, PointInput>; allowance?: number
  previousPoints?: ReadonlyMap<string, Point>
}
const recovery = new WeakMap<ProgramResult, Recovery[]>()

export function hasIsolatedRestrictionRoot(lines: ProgramLine[], result: ProgramResult, row: number,
  fork: (result: ProgramResult, excluded: ReadonlySet<Value>) => Constructions): boolean {
  const group = prepareRestrictionPlan(lines).groups?.find(group =>
    group.origins.length === 2 && group.origins.some(origin => origin.row === row))
  if (!group || group.origins.some(origin => !result.pointInputs.has(origin.row) || result.pointInputs.get(origin.row)?.cp) ||
    group.restrictions.some(restriction => result.errors.some(error => error.row === restriction.line.row))) return false
  const evaluator = restrictionEvaluator(group, result, result.pointInputs, result.sliderInputs, excluded => fork(result, excluded))
  const task = prepareRestrictionSystem(group.origins, result, evaluator.testInputs)
  try {
    let step = task.next()
    while (!step.done) step = task.next()
    return step.value?.derivatives.isolated === true
  } catch { return false }
}

function solveSingleRestriction(group: RestrictionGroup, result: ProgramResult, inputs: ReadonlyMap<number, PointInput>,
  stored: ReadonlyMap<number, PointInput>, pointMove: { row: number; point: Point } | undefined,
  sliders: ReadonlyMap<number, number>, fork: (result: ProgramResult, excluded: ReadonlySet<Value>) => Constructions,
  continuation: boolean, seeds: () => RestrictionSeeds) {
  const expression = group.origin.statement!.expression
  const lookup = (name: string) => {
    if ((group.definitions.get(name)?.row ?? Infinity) >= group.origin.row) throw errors.undefinedVariable(name)
    const value = result.variables.get(name)
    if (!value) throw errors.failedDefinition(name)
    return value
  }
  const value = expression.kind === 'call' && expression.arguments.length ? evaluateExpression(expression.arguments[0], lookup) : undefined
  if (value && value.kind !== 'curve') throw errors.pointArguments()
  const curve = value?.kind === 'curve' ? value : undefined
  const pointValue = result.lineValues.get(group.origin.row)
  const literal = literalPoint(expression)
  const input: PointInput = result.pointInputs.get(group.origin.row) ?? inputs.get(group.origin.row) ?? literal ?? { x: 0, y: 0 }
  let projected: PointInput | undefined = result.pointInputs.get(group.origin.row) ??
    (literal ? stored.get(group.origin.row) : undefined) ?? (pointValue?.kind === 'point' ? pointValue.point : undefined)
  if (!projected && curve) {
    projected = pointOnCurve(curve, input, input)
    if (projected && pointMove?.row !== group.origin.row) projected = { ...projected, parameters: [
      ...(input.parameters ?? []).filter(parameter => parameter.kind !== curve.parameterization.kind),
      ...(projected.parameters ?? []),
    ] }
  }
  if (!projected) throw errors.restrictionUndefined()
  if (input.locked) {
    const evaluator = restrictionEvaluator(group, result, inputs, sliders, excluded => fork(result, excluded))
    const residuals = evaluator.test(projected)
    return { chosen: residuals && conditionsHold(residuals) ? new Map([[group.origin.row, input]]) : undefined,
      failures: evaluator.failures, evaluated: evaluator.evaluated, error: errors.restrictionLocusUndefined() }
  }
  const target = pointMove?.row === group.origin.row ? pointMove.point : projected
  const key = group.tracked ? '' : JSON.stringify([curve ?? 'plane', [...group.independent].map(name => [name, result.variables.get(name)]),
    [...group.relevant].filter(row => row !== group.origin.row).map(row => [row, inputs.get(row)?.parameters, sliders.get(row)])])
  let cache = group.tracked ? undefined : group.cache
  if (cache?.key !== key) {
    const evaluator = restrictionEvaluator(group, result, new Map(inputs), new Map(sliders), excluded => fork(result, excluded))
    const hints = curve ? undefined : restrictionHints(group.restrictions.map(item => item.condition), group.dynamic, name => {
      const value = result.variables.get(name)
      if (!value) throw errors.failedDefinition(name)
      return value
    }, { value: pointValue, definition: name => group.definitions.get(name)?.statement?.expression })
    cache = { key, search: curve ? restrictionSearch(curve, evaluator.test, projected) : locusProjection(evaluator.test, hints),
      failures: evaluator.failures, evaluated: evaluator.evaluated }
    if (!group.tracked) group.cache = cache
  }
  const retained = curve ? pointOnCurve(curve, stored.get(group.origin.row) ?? input) : stored.get(group.origin.row) ?? literal ?? input
  const continuing = pointMove?.row !== group.origin.row && (curve ? !!stored.get(group.origin.row)?.parameters?.length : true)
  const chosen = cache.search.nearest(target, projected, retained, continuing, continuation && pointMove?.row !== group.origin.row, seeds)
  return { chosen: chosen ? new Map([[group.origin.row, chosen]]) : undefined,
    failures: cache.failures, evaluated: cache.evaluated,
    error: curve ? errors.restrictionUndefined() : errors.restrictionLocusUndefined() }
}

// One finite difference per yield, at most four small systems per settled state.
// Completed caches contain only numbers and point inputs, never trial histories.
export function* prepareRestrictionCaches(lines: ProgramLine[], result: ProgramResult,
  fork: (result: ProgramResult, excluded: ReadonlySet<Value>) => Constructions,
  isCurrent: () => boolean): Generator<void, Map<number, PointInput> | undefined> {
  const plan = prepareRestrictionPlan(lines)
  if (!plan.groups) return
  const retries = recovery.get(result)
  for (const failed of retries ?? []) {
    const evaluator = restrictionEvaluator(failed.group, failed.baseline, failed.inputs, result.sliderInputs,
      excluded => fork(failed.baseline, excluded))
    const task = retryRestrictionSystem(failed.group.origins, failed.baseline, failed.inputs, evaluator.testInputs, failed.allowance,
      () => restrictionSeeds(failed.group, failed.baseline, failed.previousPoints))
    try {
      while (isCurrent()) {
        const step = task.next()
        if (step.done) {
          if (isCurrent() && step.value) return step.value
          break
        }
        yield
      }
    } catch { /* Failed trials remain local to this optional search. */ }
    finally { task.return(undefined) }
    if (!isCurrent()) return
  }
  let count = 0
  for (const group of plan.groups) {
    if (group.origins.length < 2 || group.origins.some(origin => !result.pointInputs.has(origin.row)) ||
      group.restrictions.some(restriction => result.errors.some(error => error.row === restriction.line.row))) continue
    if (!isCurrent() || count++ === 4) return
    const evaluator = restrictionEvaluator(group, result, result.pointInputs, result.sliderInputs, excluded => fork(result, excluded))
    const task = prepareRestrictionSystem(group.origins, result, evaluator.testInputs)
    try {
      while (isCurrent()) {
        const step = task.next()
        if (step.done) {
          if (isCurrent() && step.value) group.derivatives = step.value
          break
        }
        yield
      }
    } catch { /* Optional preparation must not affect document errors. */ }
    finally { task.return(undefined) }
  }
}

export function applyRestrictions(lines: ProgramLine[], initial: ProgramResult, stored: ReadonlyMap<number, PointInput>,
  pointMove: { row: number; point: Point } | undefined, sliders: ReadonlyMap<number, number>, reevaluate: Reevaluate,
  fork: (result: ProgramResult, excluded: ReadonlySet<Value>) => Constructions, evaluation?: RestrictionEvaluation): ProgramResult {
  const plan = prepareRestrictionPlan(lines)
  const groups = plan.groups ?? prepareRestrictionGroups(lines, initial, plan)
  const continuation = evaluation?.kind !== 'broad-search' && !!pointMove && groups.some(group => group.origins.some(origin => origin.row === pointMove.row))
  const previous = evaluation?.kind === 'source-edit' ? evaluation.previous : undefined
  const previousPoints = (group: RestrictionGroup) => previous && new Map([...group.independent].flatMap(name => {
    const value = previous.variables.get(name)
    return value?.kind === 'point' ? [[name, value.point] as const] : []
  }))
  const failures = new Map(plan.errors)
  const blocked = new Set<number>()
  const literalPoints = new Map<number, PointInput>()
  const inputs = new Map([...stored, ...initial.pointInputs])
  let result = initial
  for (const [index, group] of groups.entries()) {
    if (group.restrictions.some(restriction => failures.has(restriction.line.row))) continue
    try {
      const seeds = () => restrictionSeeds(group, result, previousPoints(group))
      const evaluator = group.origins.length > 1 || group.origins.some(origin => inputs.get(origin.row)?.cp) ?
        restrictionEvaluator(group, result, inputs, sliders, excluded => fork(result, excluded)) : undefined
      const solution = evaluator ? {
        chosen: solveRestrictionSystem(group.origins, result, inputs, stored, pointMove, evaluator.testInputs, group.derivatives,
          continuation, previous ? seeds : undefined, evaluation?.kind === 'dependency-drag'),
        failures: evaluator.failures, evaluated: evaluator.evaluated, error: errors.restrictionSystemUndefined(),
      } : solveSingleRestriction(group, result, inputs, stored, pointMove, sliders, fork, continuation, seeds)
      if (!solution.chosen) {
        for (const restriction of group.restrictions) failures.set(restriction.line.row,
          !solution.evaluated.has(restriction.line.row) && solution.failures.has(restriction.line.row)
            ? solution.failures.get(restriction.line.row)! : errorDiagnostic(solution.error))
        for (const origin of group.origins) if (!inputs.get(origin.row)?.locked) blocked.add(origin.row)
      } else for (const origin of group.origins) {
        const chosen = solution.chosen.get(origin.row)!
        inputs.set(origin.row, chosen)
        if (literalPoint(origin.statement!.expression)) literalPoints.set(origin.row, chosen)
      }
    } catch (error) {
      for (const restriction of group.restrictions) failures.set(restriction.line.row, errorDiagnostic(error))
      for (const origin of group.origins) if (!inputs.get(origin.row)?.locked) blocked.add(origin.row)
    }
    // Independent groups can share a single document pass. Only publish an
    // intermediate pass when a later group's inputs depend on this correction.
    const downstream = groups.slice(index + 1).some(next =>
      next.restrictions.some(item => group.affected.has(item.line.row)) ||
      next.origins.some(origin => group.affected.has(origin.row)))
    if (index === groups.length - 1 || downstream) {
      result = reevaluate(inputs, { errors: failures, blocked, literalPoints })
      for (const [row, input] of result.pointInputs) inputs.set(row, input)
    }
  }
  const baseline = failures.size && groups.length
    ? reevaluate(inputs, { errors: new Map(), blocked: new Set(), literalPoints }) : undefined
  const final = groups.length && result !== initial ? result : reevaluate(inputs, { errors: failures, blocked, literalPoints })
  final.restrictedPoints = new Set(groups.flatMap(group => group.origins.map(origin => origin.row)))
  final.restrictionSatisfaction = restrictionScores(plan.restrictions, final, failures,
    groups.some(group => group.tracked) ? fork(final, new Set()) : undefined)
  if (baseline && failures.size) {
    const retryGroups = groups.filter(group => group.restrictions.some(item => failures.has(item.line.row)))
    recovery.set(final, retryGroups.filter(group => group.origins.filter(origin => !baseline!.pointInputs.get(origin.row)?.locked).length <= jointDimensionLimit / 2)
      .map(group => ({ group, baseline: baseline!, inputs, previousPoints: previousPoints(group),
        allowance: Math.floor(idleEvaluationLimit / retryGroups.length) })))
  }
  return final
}

function restrictionScores(restrictions: readonly Restriction[], result: ProgramResult,
  failures: ReadonlyMap<number, Diagnostic>, constructions?: Constructions): Map<number, number> {
  return new Map(restrictions.map(item => {
    if (failures.has(item.line.row)) return [item.line.row, 0]
    try {
      const value = evaluateExpression(item.condition, name => {
        const value = result.variables.get(name)
        if (!value) throw result.dependencyGraph.definitions.has(name) ? errors.failedDefinition(name) : errors.undefinedVariable(name)
        return value
      }, undefined, undefined, { constructions, key: `restriction:${item.line.row}` })
      return [item.line.row, value.kind === 'condition' ? conditionSatisfaction(value.residuals) : 0]
    } catch { return [item.line.row, 0] }
  }))
}
