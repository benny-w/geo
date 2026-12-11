/* Evaluates isolated restriction trials, reusing unaffected definitions and constants.
 * Branch-aware trials fork construction history and never publish candidate state.
 */
import { errorDiagnostic, errors, type Diagnostic } from '../errors'
import type { ConditionResidual, Point, PointInput } from '../geometry/types'
import { boundedParameterValue, pointOnCurve } from '../geometry/parameterization'
import { evaluateExpression } from './evaluator'
import { literalPoint } from './editable-points'
import { isRestriction, type RestrictionGroup } from './restriction-plan'
import { sliderValue } from './slider'
import type { Constructions } from './constructions'
import type { Expression } from './parser'
import type { ProgramLine } from './program'
import type { ProgramResult, Value } from './types'
import { projectiveIncidence, projectivePointOnCurve } from '../geometry/projective-projection'

export function restrictionEvaluator(group: RestrictionGroup, result: ProgramResult, inputs: ReadonlyMap<number, PointInput>, sliders: ReadonlyMap<number, number>,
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
