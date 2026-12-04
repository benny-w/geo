/* Prepares document-level restrictions and evaluates only their moving dependency slices.
 * Ordinary definitions keep source order; restriction conditions may reference any row.
 * Trial evaluations and numeric-search caches never become document history.
 */
import { createError, errorDiagnostic, errors, type Diagnostic } from '../errors'
import type { ConditionResidual, Point, PointInput } from '../geometry/types'
import { pointOnCurve } from '../geometry/parameterization'
import { restrictionSearch, type RestrictionSearch } from '../geometry/restriction-search'
import { getDependentRows } from './dependencies'
import { evaluateExpression } from './evaluator'
import type { Expression } from './parser'
import type { ProgramLine } from './program'
import type { ProgramResult, Value } from './types'
import type { Constructions } from './constructions'
import { sliderValue } from './slider'
import { isEditablePoint, literalPoint } from './editable-points'
import { locusProjection } from '../geometry/locus-projection'
import { restrictionHints } from './restriction-hints'
import { distanceNamePairs } from './distance-shorthand'
import { prepareRestrictionSystem, retryRestrictionSystem, solveRestrictionSystem, type RestrictionSystemCache } from './restriction-system'
import { clampArcAngle } from '../geometry/arcs'
import { conditionSatisfaction, conditionsHold } from '../geometry/conditions'
import { jointDimensionLimit } from '../geometry/joint-projection'
import { idleEvaluationLimit } from '../geometry/idle-projection'

type Call = Extract<Expression, { kind: 'call' }>
interface Restriction { line: ProgramLine; call: Call; condition: Expression }
interface Group {
  lines: readonly ProgramLine[]
  origin: ProgramLine
  origins: readonly ProgramLine[]
  restrictions: Restriction[]
  affected: Set<number>
  dynamic: Set<Expression>
  definitions: Map<string, ProgramLine>
  independent: Set<string>
  relevant: Set<number>
  tracked: boolean
  derivatives?: RestrictionSystemCache
  cache?: { key: string; search: RestrictionSearch; failures: Map<number, Diagnostic>; evaluated: Set<number> }
}
interface Prepared {
  restrictions: Restriction[]
  groups?: Group[]
  errors?: Map<number, Diagnostic>
  pointOrigins?: Map<number, number>
}
export interface RestrictionFailures {
  errors: ReadonlyMap<number, Diagnostic>
  blocked: ReadonlySet<number>
  literalPoints: ReadonlyMap<number, PointInput>
}
type Reevaluate = (inputs: ReadonlyMap<number, PointInput>, failures: RestrictionFailures) => ProgramResult
const prepared = new WeakMap<ProgramLine[], Prepared>()
interface Recovery { group: Group; baseline: ProgramResult; inputs: ReadonlyMap<number, PointInput>; allowance?: number }
const recovery = new WeakMap<ProgramResult, Recovery[]>()

export function isRestriction(expression: Expression): expression is Call & { name: 'Restrict' } {
  return expression.kind === 'call' && expression.name === 'Restrict'
}

function prepare(lines: ProgramLine[]): Prepared {
  let result = prepared.get(lines)
  if (!result) {
    result = { restrictions: lines.flatMap(line => {
      const call = line.statement?.expression
      return call && isRestriction(call) ? [{ line, call, condition: call.conditionExpression ?? call.arguments[1] }] : []
    }) }
    prepared.set(lines, result)
  }
  return result
}

export function hasRestrictions(lines: ProgramLine[]): boolean {
  return prepare(lines).restrictions.length > 0
}

// Include original definitions and aliases even when an unsatisfied restriction hides them.
export function restrictedPointOrigins(lines: ProgramLine[], result: ProgramResult): ReadonlyMap<number, number> {
  const plan = prepare(lines)
  if (!plan.restrictions.length) return plan.pointOrigins ??= new Map()
  if (!plan.pointOrigins) prepareGroups(lines, result, plan)
  return plan.pointOrigins!
}

export function restrictionArgument(call: Call): Expression {
  if (call.arguments.length !== 2 || call.arguments[0].kind !== 'variable') throw errors.restrictArguments()
  if (call.conditionError) throw createError(call.conditionError.message, call.conditionError.kind)
  return call.arguments[0]
}

function children(expression: Expression): Expression[] {
  switch (expression.kind) {
    case 'binary': return [expression.left, expression.right]
    case 'unary': return [expression.operand]
    case 'point': return [expression.x, expression.y]
    case 'member': return [expression.object]
    case 'index': return [expression.object, expression.index]
    case 'list': return expression.items
    case 'call': return isRestriction(expression) ? [expression.arguments[0]].filter(item => !!item) :
      [...expression.arguments, ...(expression.graphExpression ? [expression.graphExpression] : [])]
    default: return []
  }
}

function prepareGroups(lines: ProgramLine[], result: ProgramResult, plan: Prepared): Group[] {
  const failures = new Map<number, Diagnostic>()
  const definitions = new Map<string, ProgramLine>()
  for (const line of lines) for (const name of line.names ?? (line.name ? [line.name] : [])) {
    if (result.dependencyGraph.definitions.get(name)?.size === 1) definitions.set(name, line)
  }
  function origin(expression: Expression | undefined, before: number): ProgramLine | undefined {
    if (expression?.kind !== 'variable') return undefined
    const line = definitions.get(expression.name)
    if (!line?.statement || line.row >= before) return undefined
    const value = line.statement.expression
    if (isEditablePoint(value)) return line
    return origin(value, line.row)
  }
  const groups = new Map<number, Group>()
  for (const restriction of plan.restrictions) {
    try {
      const diagnostic = result.errors.find(error => error.row === restriction.line.row)
      if (diagnostic && (diagnostic.kind === 'syntax' || restriction.line.names)) {
        throw createError(diagnostic.message, diagnostic.kind)
      }
      const target = origin(restrictionArgument(restriction.call), restriction.line.row)
      if (!target) throw errors.restrictArguments()
      let group = groups.get(target.row)
      if (!group) {
        group = {
          lines, origin: target, origins: [target], restrictions: [], definitions,
          affected: getDependentRows(result.dependencyGraph, [target.row]),
          dynamic: new Set(), independent: new Set(), relevant: new Set(), tracked: false,
        }
        group.affected.add(target.row)
        groups.set(target.row, group)
      }
      group.restrictions.push(restriction)
    } catch (error) { failures.set(restriction.line.row, errorDiagnostic(error)) }
  }
  for (const group of groups.values()) prepareDependencySlice(group)
  plan.pointOrigins = new Map()
  for (const line of lines) {
    const expression = line.statement?.expression
    const target = groups.has(line.row) ? line : expression ?
      origin(isRestriction(expression) ? expression.arguments[0] : expression, line.row) : undefined
    if (target && groups.has(target.row)) plan.pointOrigins.set(line.row, target.row)
  }
  const ordered = orderGroups(groups, result)
  plan.errors = failures
  plan.groups = ordered
  return ordered
}

function prepareDependencySlice(group: Group) {
  const inspected = new Map<Expression, boolean>()
  const visit = (expression: Expression): boolean => {
    const cached = inspected.get(expression)
    if (cached !== undefined) return cached
    let dynamic = false
    if (expression.kind === 'variable') {
      const names = group.definitions.has(expression.name) ? [expression.name] :
        [expression.name, ...distanceNamePairs(expression.name).flat().filter(name => group.definitions.has(name))]
      for (const name of names) {
        const line = group.definitions.get(name)
        const moving = !!line && group.affected.has(line.row)
        if (moving && line?.statement && !group.relevant.has(line.row)) {
          group.relevant.add(line.row)
          if (!group.origins.includes(line)) visit(line.statement.expression)
        } else if (!moving) group.independent.add(name)
        dynamic ||= moving
      }
    }
    for (const child of children(expression)) if (visit(child)) dynamic = true
    if (expression.kind === 'call' && /^(Intersect|Tangent|ExternalTangent|InternalTangent)/.test(expression.name)) group.tracked = true
    if (dynamic) group.dynamic.add(expression)
    inspected.set(expression, dynamic)
    return dynamic
  }
  for (const restriction of group.restrictions) visit(restriction.condition)
  // Include the original curve's external inputs in the solution-cache fingerprint.
  for (const origin of group.origins) {
    const expression = origin.statement!.expression
    group.dynamic.add(expression)
    if (expression.kind === 'call' && expression.arguments[0]) visit(expression.arguments[0])
  }
}

// Extra inputs are a fallback only. Keep every other restriction in the solve so
// releasing an unmentioned free point cannot invalidate an earlier condition.
function recoveryGroup(groups: readonly Group[], result: ProgramResult, heldRow?: number,
  reserved?: ReadonlySet<number>): Group | undefined {
  if (!groups.length) return
  const first = groups[0]
  const restrictions = groups.flatMap(group => group.restrictions)
  const rows = new Set<number>(), pending = restrictions.map(item => item.line.row)
  while (pending.length) {
    const row = pending.pop()!
    if (rows.has(row)) continue
    rows.add(row)
    pending.push(...result.dependencyGraph.dependencies.get(row) ?? [])
  }
  const explicit = new Set(groups.flatMap(group => group.origins.map(origin => origin.row)))
  const origins = first.lines.filter(line => explicit.has(line.row) || !result.pointInputs.get(line.row)?.locked && line.row !== heldRow && !reserved?.has(line.row) && rows.has(line.row) &&
    line.statement && (literalPoint(line.statement.expression) ||
      line.statement.expression.kind === 'call' && line.statement.expression.name === 'Point' && !line.statement.expression.arguments.length))
  if (origins.filter(origin => !result.pointInputs.get(origin.row)?.locked).length > jointDimensionLimit / 2) return
  const group: Group = { lines: first.lines, origin: origins[0], origins, restrictions, definitions: first.definitions,
    affected: getDependentRows(result.dependencyGraph, origins.map(origin => origin.row)),
    dynamic: new Set(), independent: new Set(), relevant: new Set(), tracked: false }
  for (const origin of origins) group.affected.add(origin.row)
  prepareDependencySlice(group)
  return group
}

function orderGroups(groups: ReadonlyMap<number, Group>, result: ProgramResult): Group[] {
  // Collapse strongly connected components, then solve upstream components first.
  // One-way dependencies retain their existing single-point behavior.
  const ordered: Group[] = [], stack: Group[] = [], active = new Set<Group>()
  const indices = new Map<Group, number>(), low = new Map<Group, number>()
  const upstream = (group: Group): Set<number> => {
    const rows = new Set<number>(), pending = [...group.independent].map(name => group.definitions.get(name)?.row)
    for (const row of group.relevant) pending.push(row)
    while (pending.length) {
      const row = pending.pop()
      if (row === undefined || rows.has(row)) continue
      rows.add(row)
      for (const dependency of result.dependencyGraph.dependencies.get(row) ?? []) pending.push(dependency)
    }
    return rows
  }
  const visit = (group: Group) => {
    const index = indices.size
    indices.set(group, index); low.set(group, index)
    stack.push(group); active.add(group)
    for (const row of upstream(group)) {
      const dependency = groups.get(row)
      if (!dependency || dependency === group) continue
      if (!indices.has(dependency)) {
        visit(dependency)
        low.set(group, Math.min(low.get(group)!, low.get(dependency)!))
      } else if (active.has(dependency)) low.set(group, Math.min(low.get(group)!, indices.get(dependency)!))
    }
    if (low.get(group) !== index) return
    const component: Group[] = []
    let item: Group
    do {
      item = stack.pop()!; active.delete(item); component.push(item)
    } while (item !== group)
    if (component.length === 1) { ordered.push(group); return }
    const merged: Group = {
      lines: group.lines, origin: group.origin, definitions: group.definitions,
      origins: component.flatMap(item => item.origins).sort((a, b) => a.row - b.row),
      restrictions: component.flatMap(item => item.restrictions).sort((a, b) => a.line.row - b.line.row),
      affected: new Set(component.flatMap(item => [...item.affected])),
      dynamic: new Set(), independent: new Set(), relevant: new Set(), tracked: false,
    }
    prepareDependencySlice(merged)
    ordered.push(merged)
  }
  for (const group of groups.values()) if (!indices.has(group)) visit(group)
  return ordered
}

function candidateEvaluator(group: Group, result: ProgramResult, inputs: ReadonlyMap<number, PointInput>, sliders: ReadonlyMap<number, number>,
  fork: (excluded: ReadonlySet<Value>) => Constructions) {
  const constants = new Map<Expression, Value>()
  const values = new Map<number, Value>(), evaluating = new Set<number>()
  const excluded = new Set([...result.lineValues].flatMap(([row, value]) =>
    value.kind === 'point' || group.affected.has(row) ? [value] : []))
  const failures = new Map<number, Diagnostic>(), evaluated = new Set<number>()
  let moving: Extract<Value, { kind: 'point' }> | undefined
  let movingInputs: ReadonlyMap<number, PointInput> | undefined
  const resolved = new Map<number, PointInput>()
  let constructions: Constructions | undefined

  const evaluateLine = (line: ProgramLine): Value => {
    const cached = values.get(line.row)
    if (cached) return cached
    if (line.row === group.origin.row && moving) return moving
    if (evaluating.has(line.row) || !line.statement || line.error) throw errors.failedDefinition(line.name ?? '')
    evaluating.add(line.row)
    try {
      const expression = line.statement.expression
      if (isRestriction(expression)) throw errors.failedDefinition(line.name ?? '')
      const override = movingInputs?.get(line.row)
      const value: Value = override && literalPoint(expression) ? { kind: 'point', point: override } : evaluateExpression(expression,
        name => lookup(name, line.row), curve => {
          let input = override ?? result.pointInputs.get(line.row) ?? inputs.get(line.row) ?? { x: 0, y: 0 }
          if (override && curve) {
            const frame = curve.parameterization
            const parameter = override.parameters?.find(p => p.kind === frame.kind)
            if (!parameter) throw errors.pointParameterUndefined()
            const value = frame.kind === 'line' ? frame.segment ? Math.max(0, Math.min(1, parameter.value)) :
              frame.ray ? Math.max(0, parameter.value) : parameter.value :
              frame.kind === 'conic' && frame.range ? clampArcAngle(parameter.value, frame.range) : parameter.value
            input = { ...override, parameters: [{ ...parameter, value }] }
          }
          const point = curve ? pointOnCurve(curve, input) : input
          if (!point) throw errors.pointParameterUndefined()
          if (override) resolved.set(line.row, point)
          return point
        }, range => sliderValue(range, sliders.get(line.row)),
        { constants: group.tracked ? undefined : constants, dynamic: group.dynamic, constructions, definitionName: line.name,
          key: line.names ? `name:${line.names.join(',')}` : line.name ? `name:${line.name}` : `row:${line.row}` })
      if (override && literalPoint(expression)) resolved.set(line.row, override)
      values.set(line.row, value)
      constructions?.define(value, line.name ? `name:${line.name}` : `row:${line.row}`)
      return value
    } finally { evaluating.delete(line.row) }
  }

  const lookup = (name: string, before = Infinity): Value => {
    const line = group.definitions.get(name)
    if (!line || line.row >= before) throw errors.undefinedVariable(name)
    if (!group.affected.has(line.row)) {
      const value = result.variables.get(name)
      if (!value) throw errors.failedDefinition(name)
      return value
    }
    const value = evaluateLine(line)
    if (line.names && value.kind === 'polygon') return [...value.edges, value.region][line.names.indexOf(name)]
    return value
  }

  const test = (): readonly ConditionResidual[] | undefined => {
    values.clear(); evaluating.clear(); resolved.clear()
    constructions = group.tracked ? fork(excluded) : undefined
    if (constructions) {
      // Rebuild definition order for incidence-aware selectors. Unaffected values are reused.
      for (const line of group.lines) {
        if (line.statement && isRestriction(line.statement.expression)) continue
        try {
          const value = group.affected.has(line.row) ? evaluateLine(line) : result.lineValues.get(line.row)
          if (value) constructions.define(value, line.name ? `name:${line.name}` : `row:${line.row}`)
        } catch { /* Undefined trial intermediates invalidate only conditions using them. */ }
      }
    }
    const residuals: ConditionResidual[] = []
    if (movingInputs) {
      try { for (const origin of group.origins) evaluateLine(origin) }
      catch { return undefined }
    }
    for (const restriction of group.restrictions) {
      try {
        const value = evaluateExpression(restriction.condition, lookup, undefined, undefined, {
          constants: group.tracked ? undefined : constants, dynamic: group.dynamic, constructions, key: `restriction:${restriction.line.row}`,
        })
        if (value.kind !== 'condition') throw errors.restrictionCondition()
        evaluated.add(restriction.line.row)
        residuals.push(...value.residuals)
      } catch (error) {
        failures.set(restriction.line.row, errorDiagnostic(error))
        return undefined
      }
    }
    return residuals
  }
  return {
    failures, evaluated,
    test(point: Point) {
      moving = { kind: 'point', point }; movingInputs = undefined
      return test()
    },
    testInputs(inputs: ReadonlyMap<number, PointInput>) {
      moving = undefined; movingInputs = inputs
      const residuals = test()
      return residuals && { residuals, value: new Map(resolved) }
    },
  }
}

function solveSingleRestriction(group: Group, result: ProgramResult, inputs: ReadonlyMap<number, PointInput>,
  stored: ReadonlyMap<number, PointInput>, pointMove: { row: number; point: Point } | undefined,
  sliders: ReadonlyMap<number, number>, fork: (result: ProgramResult, excluded: ReadonlySet<Value>) => Constructions, continuation = false) {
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
    const evaluator = candidateEvaluator(group, result, inputs, sliders, excluded => fork(result, excluded))
    const residuals = evaluator.test(projected)
    return { chosen: residuals && conditionsHold(residuals) ? new Map([[group.origin.row, input]]) : undefined,
      failures: evaluator.failures, evaluated: evaluator.evaluated, error: errors.restrictionLocusUndefined() }
  }
  const target = pointMove?.row === group.origin.row ? pointMove.point : projected
  const key = JSON.stringify([curve ?? 'plane', [...group.independent].map(name => [name, result.variables.get(name)]),
    [...group.relevant].filter(row => row !== group.origin.row).map(row => [row, inputs.get(row)?.parameters, sliders.get(row)])])
  let cache = group.tracked ? undefined : group.cache
  if (cache?.key !== key) {
    const evaluator = candidateEvaluator(group, result, new Map(inputs), new Map(sliders), excluded => fork(result, excluded))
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
  const chosen = cache.search.nearest(target, projected, retained, continuing, continuation && pointMove?.row !== group.origin.row)
  return { chosen: chosen ? new Map([[group.origin.row, chosen]]) : undefined,
    failures: cache.failures, evaluated: cache.evaluated,
    error: curve ? errors.restrictionUndefined() : errors.restrictionLocusUndefined() }
}

// One finite difference per yield, at most four small systems per settled state.
// Completed caches contain only numbers and point inputs, never trial histories.
export function* prepareRestrictionCaches(lines: ProgramLine[], result: ProgramResult,
  fork: (result: ProgramResult, excluded: ReadonlySet<Value>) => Constructions,
  isCurrent: () => boolean): Generator<void, Map<number, PointInput> | undefined> {
  const plan = prepare(lines)
  if (!plan.groups) return
  const retries = recovery.get(result)
  for (const failed of retries ?? []) {
    const evaluator = candidateEvaluator(failed.group, failed.baseline, failed.inputs, result.sliderInputs,
      excluded => fork(failed.baseline, excluded))
    const task = retryRestrictionSystem(failed.group.origins, failed.baseline, failed.inputs, evaluator.testInputs, failed.allowance)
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
    const evaluator = candidateEvaluator(group, result, result.pointInputs, result.sliderInputs, excluded => fork(result, excluded))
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
  fork: (result: ProgramResult, excluded: ReadonlySet<Value>) => Constructions, heldRow = pointMove?.row,
  broadSearch = false): ProgramResult {
  const plan = prepare(lines)
  const groups = plan.groups ?? prepareGroups(lines, initial, plan)
  const continuation = !broadSearch && !!pointMove && groups.some(group => group.origins.some(origin => origin.row === pointMove.row))
  const failures = new Map(plan.errors)
  const blocked = new Set<number>()
  const literalPoints = new Map<number, PointInput>()
  const inputs = new Map([...stored, ...initial.pointInputs])
  let result = initial
  for (const [index, group] of groups.entries()) {
    if (group.restrictions.some(restriction => failures.has(restriction.line.row))) continue
    try {
      const evaluator = group.origins.length > 1 ?
        candidateEvaluator(group, result, inputs, sliders, excluded => fork(result, excluded)) : undefined
      const solution = evaluator ? {
        chosen: solveRestrictionSystem(group.origins, result, inputs, stored, pointMove, evaluator.testInputs, group.derivatives, continuation),
        failures: evaluator.failures, evaluated: evaluator.evaluated, error: errors.restrictionSystemUndefined(),
      } : solveSingleRestriction(group, result, inputs, stored, pointMove, sliders, fork, continuation)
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
  const combined = failures.size ? recoveryGroup(groups, initial, heldRow) : undefined
  let baseline: ProgramResult | undefined
  if (failures.size && groups.length) {
    baseline = reevaluate(inputs, { errors: new Map(), blocked: new Set(), literalPoints })
    // Do not pay for another live solve unless additional inputs can help.
    if (combined && combined.origins.length > new Set(groups.flatMap(group => group.origins.map(origin => origin.row))).size) {
      try {
        const evaluator = candidateEvaluator(combined, baseline, inputs, sliders, excluded => fork(baseline!, excluded))
        const chosen = solveRestrictionSystem(combined.origins, baseline, inputs, stored, pointMove, evaluator.testInputs,
          undefined, continuation)
        if (chosen) {
          for (const origin of combined.origins) {
            const input = chosen.get(origin.row)!
            inputs.set(origin.row, input)
            if (literalPoint(origin.statement!.expression)) literalPoints.set(origin.row, input)
          }
          for (const item of combined.restrictions) failures.delete(item.line.row)
          blocked.clear()
          result = reevaluate(inputs, { errors: failures, blocked, literalPoints })
        }
      } catch { /* Preserve the original row-local diagnostic on failed recovery. */ }
    }
  }
  const final = groups.length && result !== initial ? result : reevaluate(inputs, { errors: failures, blocked, literalPoints })
  final.restrictedPoints = new Set(groups.flatMap(group => group.origins.map(origin => origin.row)))
  // Helpers that actually moved need the same precision, rollback, and source
  // synchronization as explicit targets, without becoming permanent targets.
  for (const [row] of literalPoints) final.restrictedPoints.add(row)
  final.restrictionSatisfaction = restrictionScores(plan.restrictions, final, failures,
    groups.some(group => group.tracked) ? fork(final, new Set()) : undefined)
  if (baseline && failures.size) {
    const reserved = new Set(groups.flatMap(group => group.origins.map(origin => origin.row)))
    const failedGroups = groups.filter(group => group.restrictions.some(item => failures.has(item.line.row)))
    // Broader starts on explicit targets come before releasing unrelated inputs.
    // A shared budget keeps the additional recovery stage interruptible and bounded.
    const retryGroups = [...failedGroups, ...(combined ? [combined] : failedGroups.flatMap(group => {
      const expanded = recoveryGroup([group], baseline!, heldRow, reserved)
      return expanded && expanded.origins.length > group.origins.length ? [expanded] : []
    }))].filter((group, i, all) => !all.slice(0, i).some(previous =>
      previous.origins.length === group.origins.length && previous.origins.every((origin, j) => origin === group.origins[j])))
    recovery.set(final, retryGroups.filter(group => group.origins.filter(origin => !baseline!.pointInputs.get(origin.row)?.locked).length <= jointDimensionLimit / 2)
      .map(group => ({ group, baseline: baseline!, inputs, allowance: Math.floor(idleEvaluationLimit / retryGroups.length) })))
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
