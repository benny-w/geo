/* Prepares restriction targets, moving dependency slices, and solver order.
 * Strongly connected target groups solve together; one-way dependencies stay ordered.
 */
import { createError, errorDiagnostic, errors, type Diagnostic } from '../errors'
import type { RestrictionSearch } from '../geometry/restriction-search'
import { getDependentRows } from './dependencies'
import { isEditablePoint } from './editable-points'
import { distanceNamePairs } from './distance-shorthand'
import type { Expression } from './parser'
import type { ProgramLine } from './program'
import type { ProgramResult } from './types'
import type { RestrictionSystemCache } from './restriction-system'
import { isComplexDomain } from './projective-values'

type Call = Extract<Expression, { kind: 'call' }>
export interface Restriction { line: ProgramLine; call: Call; condition: Expression }
export interface RestrictionGroup {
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
  groups?: RestrictionGroup[]
  errors?: Map<number, Diagnostic>
  pointOrigins?: Map<number, number>
}
const prepared = new WeakMap<ProgramLine[], Prepared>()

export function isRestriction(expression: Expression): expression is Call & { name: 'Restrict' } {
  return expression.kind === 'call' && expression.name === 'Restrict'
}

export function prepareRestrictionPlan(lines: ProgramLine[]): Prepared {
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
  return prepareRestrictionPlan(lines).restrictions.length > 0
}

// Include original definitions and aliases even when an unsatisfied restriction hides them.
export function restrictedPointOrigins(lines: ProgramLine[], result: ProgramResult): ReadonlyMap<number, number> {
  const plan = prepareRestrictionPlan(lines)
  if (!plan.restrictions.length) return plan.pointOrigins ??= new Map()
  if (!plan.pointOrigins) prepareRestrictionGroups(lines, result, plan)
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

export function prepareRestrictionGroups(lines: ProgramLine[], result: ProgramResult, plan: Prepared): RestrictionGroup[] {
  const failures = new Map<number, Diagnostic>()
  const definitions = new Map<string, ProgramLine>()
  for (const line of lines) for (const name of line.names ?? (line.name ? [line.name] : [])) {
    if (result.dependencyGraph.definitions.get(name)?.size === 1) definitions.set(name, line)
  }
  function origin(expression: Expression | undefined, before: number): ProgramLine | undefined {
    if (expression?.kind === 'call' && expression.name === 'CP' && expression.arguments.length === 1) return origin(expression.arguments[0],before)
    if (expression?.kind !== 'variable') return undefined
    const line = definitions.get(expression.name)
    if (!line?.statement || line.row >= before) return undefined
    const value = line.statement.expression
    if (isEditablePoint(value)) return line
    return origin(value, line.row)
  }
  const groups = new Map<number, RestrictionGroup>()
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
  for (const group of groups.values()) prepareDependencySlice(group,result)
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

function prepareDependencySlice(group: RestrictionGroup,result:ProgramResult) {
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
    if (expression.kind === 'call' && (/^(Intersect|Tangent|ExternalTangent|InternalTangent|Apollonius)/.test(expression.name) || ['sqrt','TriangleCenter','CP','Complex'].includes(expression.name))) group.tracked = true
    if(expression.kind==='variable'&&expression.name==='i'&&!group.definitions.has('i'))group.tracked=true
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
  group.tracked ||= [...group.origins.map(line=>line.row),...group.relevant].some(row=>{
    const value=result.lineValues.get(row);return value&&isComplexDomain(value)
  })||[...group.independent].some(name=>{const value=result.variables.get(name);return value&&isComplexDomain(value)})
}

function orderGroups(groups: ReadonlyMap<number, RestrictionGroup>, result: ProgramResult): RestrictionGroup[] {
  // Collapse strongly connected components, then solve upstream components first.
  // One-way dependencies retain their existing single-point behavior.
  const ordered: RestrictionGroup[] = [], stack: RestrictionGroup[] = [], active = new Set<RestrictionGroup>()
  const indices = new Map<RestrictionGroup, number>(), low = new Map<RestrictionGroup, number>()
  const upstream = (group: RestrictionGroup): Set<number> => {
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
  const visit = (group: RestrictionGroup) => {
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
    const component: RestrictionGroup[] = []
    let item: RestrictionGroup
    do {
      item = stack.pop()!; active.delete(item); component.push(item)
    } while (item !== group)
    if (component.length === 1) { ordered.push(group); return }
    const merged: RestrictionGroup = {
      lines: group.lines, origin: group.origin, definitions: group.definitions,
      origins: component.flatMap(item => item.origins).sort((a, b) => a.row - b.row),
      restrictions: component.flatMap(item => item.restrictions).sort((a, b) => a.line.row - b.line.row),
      affected: new Set(component.flatMap(item => [...item.affected])),
      dynamic: new Set(), independent: new Set(), relevant: new Set(), tracked: false,
    }
    prepareDependencySlice(merged,result)
    ordered.push(merged)
  }
  for (const group of groups.values()) if (!indices.has(group)) visit(group)
  return ordered
}
