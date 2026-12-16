/* Evaluates isolated restriction trials, reusing unaffected definitions and constants.
 * Branch-aware trials fork construction history and never publish candidate state.
 */
import { errorDiagnostic, errors, type Diagnostic } from '../errors'
import type { ConditionResidual, Point, PointInput } from '../geometry/types'
import { boundedParameterValue, pointOnCurve } from '../geometry/parameterization'
import { evaluateExpression } from './evaluator'
import { literalPoint } from './editable-points'
import { canonicalBuiltinFunction } from './function-aliases'
import { isRestriction, type RestrictionGroup } from './restriction-plan'
import { sliderValue } from './slider'
import type { Constructions } from './constructions'
import type { Expression } from './parser'
import type { ProgramLine } from './program'
import type { ProgramResult, Value } from './types'
import { projectiveIncidence, projectivePointOnCurve } from '../geometry/projective-projection'

// These calls read their values without consulting defined points or curve incidence.
const prefixSafeCalls = new Set([
  'Distance', 'IsCoincident', 'IsCollinear', 'IsConcurrent', 'IsContained', 'IsCyclic', 'IsDistinct',
  'IsIntersecting', 'IsOn', 'IsParallel', 'IsPerpendicular', 'IsSeparated', 'IsTangent',
])

function readsOnlyValues(expression: Expression): boolean {
  switch (expression.kind) {
    case 'number': case 'string': case 'variable': return true
    case 'unary': return readsOnlyValues(expression.operand)
    case 'binary': return readsOnlyValues(expression.left) && readsOnlyValues(expression.right)
    case 'point': return readsOnlyValues(expression.x) && readsOnlyValues(expression.y)
    case 'member': return readsOnlyValues(expression.object)
    case 'index': return readsOnlyValues(expression.object) && readsOnlyValues(expression.index)
    case 'list': return expression.items.every(readsOnlyValues)
    case 'call': return prefixSafeCalls.has(canonicalBuiltinFunction(expression.name)) && expression.arguments.every(readsOnlyValues)
  }
}

function trackedTrialPrefix(group: RestrictionGroup, required: ReadonlySet<number>): number {
  const { lines } = group
  // Inline selectors can depend on the completed incidence registry, even when
  // all their explicit operands were defined much earlier.
  if (!group.restrictions.every(({ condition }) => readsOnlyValues(condition))) return lines.length
  let last = group.origin.row
  for (const row of required) last = Math.max(last, row)
  const end = lines.findIndex(line => line.row > last)
  if (end < 0) return lines.length
  for (let i = end; i < lines.length; i++) {
    const line = lines[i], expression = line.statement?.expression
    // A downstream Point(curve) can add projective incidence residuals to a trial.
    if (group.affected.has(line.row) && expression?.kind === 'call' && expression.name === 'Point' &&
      expression.arguments.length) return lines.length
  }
  return end
}

export function restrictionEvaluator(group: RestrictionGroup, result: ProgramResult, inputs: ReadonlyMap<number, PointInput>, sliders: ReadonlyMap<number, number>,
  fork: (excluded: ReadonlySet<Value>) => Constructions) {
  const constants = new Map<Expression, Value>()
  const values = new Map<number, Value>(), evaluating = new Set<number>()
  const excluded = new Set([...result.lineValues].flatMap(([row, value]) =>
    value.kind === 'point' || group.affected.has(row) ? [value] : []))
  const required = group.tracked ? new Set([...group.relevant, ...group.origins.map(origin => origin.row)]) : undefined
  const prefix = required ? trackedTrialPrefix(group, required) : 0
  const failures = new Map<number, Diagnostic>(), evaluated = new Set<number>()
  let moving: Extract<Value, { kind: 'point' }> | undefined
  let movingInputs: ReadonlyMap<number, PointInput> | undefined
  const resolved = new Map<number, PointInput>()
  let constructions: Constructions | undefined
  let curveResiduals:ConditionResidual[]=[]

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
        name => lookup(name, line.row), (curve,seed) => {
          let input: PointInput = override ?? result.pointInputs.get(line.row) ?? inputs.get(line.row) ?? seed ?? { x: 0, y: 0 }
          if (override && curve && !curve.projective) {
            const frame = curve.parameterization
            const parameter = override.parameters?.find(p => p.kind === frame.kind)
            if (!parameter) throw errors.pointParameterUndefined()
            const value = boundedParameterValue(frame, parameter.value)
            input = { ...override, parameters: [{ ...parameter, value }] }
          }
          const point = curve ? curve.projective ? override??projectivePointOnCurve(curve,input) : pointOnCurve(curve, input) : input
          if (!point) throw errors.pointParameterUndefined()
          if(curve?.projective)curveResiduals.push(...projectiveIncidence(point,curve))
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
    values.clear(); evaluating.clear(); resolved.clear();curveResiduals=[]
    constructions = group.tracked ? fork(excluded) : undefined
    if (constructions) {
      // Rebuild definition order for incidence-aware selectors. Unaffected values are reused.
      for (let i = 0, end = prefix; i < end; i++) {
        const line = group.lines[i]
        if (line.statement && isRestriction(line.statement.expression)) continue
        try {
          const value = group.affected.has(line.row) ? evaluateLine(line) : result.lineValues.get(line.row)
          if (value) constructions.define(value, line.name ? `name:${line.name}` : `row:${line.row}`)
        } catch {
          // A needed definition can be retried on demand against the completed registry.
          if (required?.has(line.row)) end = group.lines.length
        }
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
    return [...residuals,...curveResiduals]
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
