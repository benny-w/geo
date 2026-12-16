/*
 * Prepares and evaluates documents top to bottom with errors scoped to rows.
 * parseProgram() parses nonempty rows, optionally previews closing brackets, and retains syntax errors; definedNames()
 * collects single or multiple assignment targets; isStoredPoint()
 * recognizes Point() and Point(curve); isEditablePoint() recognizes editable points.
 * evaluateProgram() resolves values, editable point origins,
 * and displayed geometry; its lookup() rejects missing or failed definitions.
 * centerIdentifier() runs isolated constraint-preserving center probes.
 * runProgram() combines parsing and evaluation for source text.
 */
import type { Point, PointInput } from '../geometry/types'
import { homogeneous, pointClass, projectiveDistance, realAffinePoint, realityTolerance } from '../geometry/projective'
import { projectivePointOnCurve } from '../geometry/projective-projection'
import { pointOnCurve } from '../geometry/parameterization'
import { inversionArguments } from './inversion'
import { finite } from './arithmetic'
import { errors, createError, errorDiagnostic, type Diagnostic } from '../errors'
import { evaluateExpression } from './evaluator'
import { isReservedName } from './builtins'
import { assignmentNames, parseStatement, type Expression, type Statement } from './parser'
import { languagePreferences } from './preferences'
import { closingBrackets } from './completion'
import { uncommented } from './comments'
import type { ProgramResult, Value } from './types'
import { buildDependencyGraph } from './dependencies'
import { sliderValue, type SliderRange } from './slider'
import { Constructions } from './constructions'
import type { IntersectionChoice } from './intersection-selection'
import type { IntersectionHistory } from '../geometry/intersection-tracking'
import { applyRestrictions, hasRestrictions, isRestriction, restrictionArgument, prepareRestrictionCaches, hasIsolatedRestrictionRoot, type RestrictionEvaluation, type RestrictionFailures } from './restrictions'
import { isStoredPoint, isEditablePoint } from './editable-points'
import { identifyCenter } from './identify-center'
import type { CallContext } from './builtins'
import { conditionsHold } from '../geometry/conditions'
import { isComplexDomain } from './projective-values'
export { isStoredPoint, isEditablePoint } from './editable-points'

const evaluationConstructions = new WeakMap<ProgramResult, Constructions>()
const evaluationIdentifiers = new WeakMap<ProgramResult, CallContext['identifyCenter']>()

export interface ProgramLine { row: number; name?: string; names?: string[]; statement?: Statement; error?: Diagnostic; completion?: string }

export function definedNames(line: ProgramLine): readonly string[] {
  return line.names ?? (line.name ? [line.name] : [])
}

// Parsing is separate so dragging can reuse statements, graph syntax, and dependencies.
export function parseProgram(source: string, completeBrackets = false): ProgramLine[] {
  const lines: ProgramLine[] = []
  source.split('\n').forEach((text, index) => {
    const code = uncommented(text)
    const hasComment = code.length < text.length
    text = code
    if (!text.trim()) return
    // Keep every declared name even when tokenizing/parsing the right side fails.
    const names = assignmentNames(text)
    const definition = names.length > 1 ? { names } : { name: names[0] }
    try { lines.push({ row: index + 1, ...definition, statement: parseStatement(text) }) }
    catch (error) {
      const completion = completeBrackets && languagePreferences.bracketPreview && !hasComment ? closingBrackets(text) : ''
      if (completion) {
        try {
          const statement = parseStatement(text + completion)
          // The default policy waits for explicitly closed restrictions before moving points.
          if (!languagePreferences.requireClosedRestrict || !isRestriction(statement.expression)) {
            lines.push({ row: index + 1, ...definition, statement, completion })
            return
          }
        } catch { /* Keep the original diagnostic if closing brackets cannot repair the row. */ }
      }
      lines.push({ row: index + 1, ...definition, error: errorDiagnostic(error) })
    }
  })
  return lines
}

export function isSlider(expression: Expression): boolean {
  return expression.kind === 'call' && expression.name === 'Slider'
}

export function evaluateProgram(lines: ProgramLine[], pointInputs: ReadonlyMap<number, PointInput> = new Map(), dependencyGraph = buildDependencyGraph(lines), pointMove?: { row: number; point: Point }, sliderInputs: ReadonlyMap<number, number> = new Map(), intersectionHistory?: IntersectionHistory,
  knownCenters?: ReadonlyMap<Expression, number>, restrictionEvaluation?: RestrictionEvaluation): ProgramResult {
  const identify = centerIdentifier(lines, pointInputs, dependencyGraph, pointMove, sliderInputs, intersectionHistory, knownCenters)
  const initial = evaluatePass(lines, pointInputs, dependencyGraph, pointMove, sliderInputs, intersectionHistory, undefined, identify)
  if (!hasRestrictions(lines)) return initial
  return applyRestrictions(lines, initial, pointInputs, pointMove, sliderInputs,
    (inputs, failures) => evaluatePass(lines, inputs, dependencyGraph, undefined, sliderInputs, intersectionHistory, failures, identify),
    (result, excluded) => evaluationConstructions.get(result)!.fork(excluded), restrictionEvaluation)
}

export function prepareProgramRestrictions(lines: ProgramLine[], result: ProgramResult,
  isCurrent: () => boolean): Generator<void, Map<number, PointInput> | undefined> {
  return prepareRestrictionCaches(lines, result, (baseline, excluded) => evaluationConstructions.get(baseline)!.fork(excluded), isCurrent)
}

export function hasIsolatedProgramRestriction(lines: ProgramLine[], result: ProgramResult, row: number): boolean {
  return hasIsolatedRestrictionRoot(lines, result, row, (baseline, excluded) => evaluationConstructions.get(baseline)!.fork(excluded))
}

// The configuration wizard solves Restrict residuals in its joint numerical
// system. Trials evaluate their arguments without starting nested searches.
export function evaluateProgramTrial(lines: ProgramLine[], pointInputs: ReadonlyMap<number, PointInput>,
  dependencyGraph: ProgramResult['dependencyGraph'], sliderInputs: ReadonlyMap<number, number>, intersectionHistory: IntersectionHistory,
  chooseIntersection?: IntersectionChoice): ProgramResult {
  return evaluatePass(lines, pointInputs, dependencyGraph, undefined, sliderInputs, intersectionHistory, undefined,
    centerIdentifier(lines, pointInputs, dependencyGraph, undefined, sliderInputs, intersectionHistory), chooseIntersection)
}

function centerIdentifier(lines: ProgramLine[], pointInputs: ReadonlyMap<number, PointInput>, dependencyGraph: ProgramResult['dependencyGraph'],
  pointMove: { row: number; point: Point } | undefined, sliderInputs: ReadonlyMap<number, number>, intersectionHistory?: IntersectionHistory,
  knownCenters?: ReadonlyMap<Expression, number>): NonNullable<CallContext['identifyCenter']> {
  const identified = new Map(knownCenters)
  let trialLines: ProgramLine[] | undefined
  return call => {
    const known = identified.get(call)
    if (known !== undefined) return known
    // During a probe, completed earlier identifications are constants. The call
    // being tested and its dependents cannot start recursive identification trials.
    if (knownCenters) throw errors.identifyCenterContext()
    // Restriction preparation uses the line-array identity for mutable search caches.
    // Give probes their own array while retaining the prepared expression trees.
    trialLines ??= lines.map(line => ({ ...line }))
    const initial = evaluateProgram(trialLines, pointInputs, dependencyGraph, pointMove, sliderInputs, intersectionHistory, identified)
    const index = identifyCenter(call, {
      lines: trialLines, initial,
      evaluate: inputs => evaluateProgram(trialLines!, inputs, dependencyGraph, undefined, initial.sliderInputs, initial.intersectionHistory, identified),
      read: (expression, result) => evaluateInProgram(expression, result, 'identify-center'),
    })
    identified.set(call, index)
    return index
  }
}

function evaluatePass(lines: ProgramLine[], pointInputs: ReadonlyMap<number, PointInput>, dependencyGraph: ProgramResult['dependencyGraph'], pointMove: { row: number; point: Point } | undefined,
  sliderInputs: ReadonlyMap<number, number>, intersectionHistory?: IntersectionHistory, restrictions?: RestrictionFailures,
  identify?: CallContext['identifyCenter'], chooseIntersection?: IntersectionChoice): ProgramResult {
  const constructions = new Constructions(intersectionHistory, chooseIntersection)
  const result: ProgramResult = {
    intersectionHistory: constructions.history,
    intersections: (first, second) => constructions.intersections(first, second, false),
    isPointOnCurve: (point, equation) => constructions.isPointOnCurve(point, equation),
    dependencyGraph, editablePoints: new Map(), pointInputs: new Map(), restrictedPoints: new Set(),
    sliders: [], sliderInputs: new Map(),
    measurements: [], graphs: [], traces: new Map(), variables: new Map(), lineValues: new Map(), errors: [], completions: new Map(),
  }
  const failed = new Set<string>()
  const editableDefinitions = new Map<string, number>()
  const traceDefinitions = new Set<string>()
  evaluationConstructions.set(result, constructions)
  evaluationIdentifiers.set(result, identify)

  function lookup(name: string): Value {
    if (failed.has(name)) throw errors.failedDefinition(name)
    const value = result.variables.get(name)
    if (!value) throw errors.undefinedVariable(name)
    return value
  }
  function editableOrigin(expression:Expression):number|undefined {
    if(expression.kind==='variable')return editableDefinitions.get(expression.name)
    if(expression.kind==='call'&&expression.name==='CP'&&expression.arguments.length===1)return editableOrigin(expression.arguments[0])
  }

  for (const line of lines) {
    const names = definedNames(line)
    const expression = line.statement?.expression
    if (expression?.kind === 'call' && expression.name === 'Trace' ||
      expression?.kind === 'variable' && traceDefinitions.has(expression.name)) {
      result.traces.set(line.row, line.name ? `name:${line.name}` : `row:${line.row}`)
      if (line.name) traceDefinitions.add(line.name)
    }
    if (restrictions?.blocked.has(line.row)) {
      for (const name of names) failed.add(name)
      continue
    }
    try {
      const seen = new Set<string>()
      for (const name of names) {
        if (isReservedName(name)) throw errors.reservedName(name)
        if (seen.has(name) || result.dependencyGraph.definitions.get(name)!.size > 1) {
          throw errors.duplicateDefinition(name)
        }
        seen.add(name)
      }
      if (line.error) throw createError(line.error.message, line.error.kind)
      const restrictionError = restrictions?.errors.get(line.row)
      if (restrictionError) throw createError(restrictionError.message, restrictionError.kind)
      const statement = line.statement!
      const expression = statement.expression
      if (isRestriction(expression)) {
        if (names.length) throw errors.restrictAssignment()
        evaluateExpression(restrictionArgument(expression), lookup)
        if (line.completion) result.completions.set(line.row, line.completion)
        continue
      }
      const literalOverride = expression.kind === 'point' && isEditablePoint(expression) ?
        pointMove?.row === line.row && !pointInputs.get(line.row)?.locked ? pointMove.point : restrictions?.literalPoints.get(line.row) ??
          (pointInputs.get(line.row)?.retainPrecision ? pointInputs.get(line.row) : undefined) : undefined
      let resolvedInput: PointInput | undefined = literalOverride
      let range: SliderRange | undefined
      const value: Value = literalOverride ? { kind: 'point', point: { x: finite(literalOverride.x), y: finite(literalOverride.y) } } :
        evaluateExpression(expression, lookup, isStoredPoint(expression) ? (curve,seed) => {
        if (curve) { result.pointCurves ??= new Map(); result.pointCurves.set(line.row, curve) }
        const stored=pointInputs.get(line.row)
        const input: PointInput = seed?.cp&&stored?.cpInitial&&projectiveDistance(seed.cp,stored.cpInitial)>1e-12 ?
          {...seed,...(stored.locked?{locked:true as const}:{})}:stored??seed??{ x: 0, y: 0 }
        const target = pointMove?.row === line.row && (!input.locked || curve) ? pointMove.point : undefined
        resolvedInput = curve ? curve.projective?projectivePointOnCurve(curve,input,target):pointOnCurve(curve, input, target) : target && seed?.cp ? { ...target,cp:target.cp ?? homogeneous(target.x,target.y) } : target ?? input
        if (!resolvedInput) throw curve?.parameterization.kind === 'empty' ? errors.emptyPointCurve() : errors.pointParameterUndefined()
        if(seed?.cp)resolvedInput={...resolvedInput,cpInitial:seed.cp}
        return { x:finite(resolvedInput.x),y:finite(resolvedInput.y),...(resolvedInput.cp?{cp:resolvedInput.cp}:{}) }
      } : undefined, isSlider(expression) ? bounds => {
        range = bounds
        return sliderValue(bounds, sliderInputs.get(line.row))
      } : undefined, { constructions, identifyCenter: identify, definitionName: line.name,
        key: names.length ? `name:${names.join(',')}` : `row:${line.row}` })
      if (line.names) {
        if (value.kind !== 'polygon') throw errors.polygonAssignment()
        if (line.names.length !== value.edges.length + 1) throw errors.polygonNames(value.edges.length)
      }
      if (value.kind === 'point' && isEditablePoint(expression) && !result.pointCurves?.has(line.row) && pointInputs.get(line.row)?.locked) {
        resolvedInput = { ...(resolvedInput ?? value.point), locked: true }
      }
      if (resolvedInput) result.pointInputs.set(line.row, resolvedInput)
      if (value.kind === 'point') {
        const origin = isEditablePoint(expression) ? line.row :editableOrigin(expression)
        if (origin !== undefined) {
          result.editablePoints.set(line.row, origin)
          if (line.name) editableDefinitions.set(line.name, origin)
        }
      }
      if (value.kind === 'point' && expression.kind === 'call' && expression.name === 'InversionImage' && expression.arguments[0]?.kind === 'variable') {
        const source = expression.arguments[0].name
        const origin = editableDefinitions.get(source)
        const sourceRow = [...(dependencyGraph.definitions.get(source) ?? [])][0]
        if (origin !== undefined && sourceRow !== undefined) {
          const inversion = inversionArguments(evaluateExpression(expression.arguments[1], lookup), evaluateExpression(expression.arguments[2], lookup))
          result.inversionHandles ??= new Map()
          result.inversionHandles.set(line.row, { row: sourceRow, inversion })
          result.editablePoints.set(line.row, origin)
          if (line.name) editableDefinitions.set(line.name, origin)
        }
      }
      if (value.kind === 'point' && expression.kind === 'variable') {
        const sourceRow = [...(dependencyGraph.definitions.get(expression.name) ?? [])][0]
        const handle = sourceRow === undefined ? undefined : result.inversionHandles?.get(sourceRow)
        if (handle) { result.inversionHandles ??= new Map(); result.inversionHandles.set(line.row, handle) }
      }
      if (line.name) result.variables.set(line.name, value)
      result.lineValues.set(line.row, value)
      if (expression.kind === 'call') {
        const index = expression.arguments.at(-1)
        const center = expression.name === 'IdentifyCenter' && value.kind === 'number' ? value.value :
          expression.name === 'TriangleCenter' && index?.kind === 'number' ? index.value : undefined
        if (center !== undefined) {
          result.triangleCenterIndices ??= new Map()
          result.triangleCenterIndices.set(line.row, center)
        }
      }
      if (line.completion) result.completions.set(line.row, line.completion)
      constructions.define(value, names.length ? `name:${names.join(',')}` : `row:${line.row}`)
      if (value.kind === 'polygon') {
        const outputs: Value[] = [...value.edges, value.region]
        outputs.forEach((output, index) => {
          const name = line.names?.[index] ?? (output.kind === 'region' ? line.name : undefined)
          if (line.names && name) result.variables.set(name, output)
          display(output, line.row, name)
        })
      }
      if (range && value.kind === 'number') {
        result.sliderInputs.set(line.row, value.value)
        result.sliders.push({ row: line.row, name: line.name, ...range, value: value.value })
      }
      display(value, line.row, line.name)
    } catch (error) {
      result.errors.push({ row: line.row, ...errorDiagnostic(error) })
      for (const name of names) failed.add(name)
    }
  }
  const complexProgram=restrictions&&[...result.lineValues.values()].some(isComplexDomain)
  if(restrictions)for(const line of lines) {
    const call=line.statement?.expression
    if(!call||!isRestriction(call)||result.errors.some(error=>error.row===line.row))continue
    const condition=call.conditionExpression??call.arguments[1]
    if(!complexProgram&&!complexSyntax(condition,result.dependencyGraph.definitions.has('i')))continue
    // Reevaluate accepted conditions once in isolation. Only root sheets become
    // document history; incidental condition constructions remain local.
    const trial=constructions.fork(new Set())
    try {
      const value=evaluateExpression(condition,lookup,undefined,undefined,
        {constructions:trial,key:`restriction:${line.row}`,identifyCenter:identify})
      if(value.kind==='condition'&&conditionsHold(value.residuals))constructions.acceptRoots(trial)
    } catch { /* Existing restriction diagnostics own failures, never this history pass. */ }
  }
  constructions.finish()
  return result

  function display(value: Value, row: number, name?: string, trace?: string) {
    if (value.kind === 'trace') {
      const key = name ? `name:${name}` : `row:${row}`
      result.traces.set(row, key)
      display(value.object, row, name, key)
      return
    }
    if (value.kind === 'polygon' && trace) {
      value.edges.forEach(edge => display(edge, row, undefined, trace))
      display(value.region, row, name, trace)
      return
    }
    if (value.kind === 'number' && value.measurement) {
      result.measurements.push({ ...value.measurement, row, ...(name ? { name } : {}) })
    }
    if (value.kind !== 'curve' && value.kind !== 'point' && value.kind !== 'region' && value.kind !== 'angle') return
    if (value.kind === 'point' && value.point.cp && pointClass(value.point.cp) === 'nonreal') return
    if(value.kind==='point'&&value.point.cp&&pointClass(value.point.cp)==='finite'&&!realAffinePoint(value.point.cp))return
    if (value.kind === 'curve' && value.projective && value.projective.coefficients.some(z => Math.abs(z.im) > realityTolerance)) return
    if (value.kind === 'region' && value.points.some(p => p.cp && pointClass(p.cp) !== 'finite')) return
    if (value.kind === 'angle' && value.complexClass && (!Number.isFinite(value.vertex.x) || Math.abs(Math.hypot(value.complexClass.re,value.complexClass.im) - 1) > 1e-10)) return
    result.graphs.push({
      row,
      equation: value.kind === 'curve' ? value.equation : value.kind === 'point' ? { kind: 'point', point: value.point } : value,
      ...(trace ? { trace } : {}),
      ...(name ? { name } : {}),
    })
  }
}

function complexSyntax(expression:Expression,definedI:boolean):boolean {
  switch(expression.kind) {
    case 'variable':return expression.name==='i'&&!definedI
    case 'call':return ['CP','Complex'].includes(expression.name)||expression.arguments.some(e=>complexSyntax(e,definedI))||
      !!expression.graphExpression&&complexSyntax(expression.graphExpression,definedI)
    case 'binary':return complexSyntax(expression.left,definedI)||complexSyntax(expression.right,definedI)
    case 'unary':return complexSyntax(expression.operand,definedI)
    case 'point':return complexSyntax(expression.x,definedI)||complexSyntax(expression.y,definedI)
    case 'list':return expression.items.some(e=>complexSyntax(e,definedI))
    case 'member':return complexSyntax(expression.object,definedI)
    case 'index':return complexSyntax(expression.object,definedI)||complexSyntax(expression.index,definedI)
    default:return false
  }
}

export function runProgram(source: string): ProgramResult {
  return evaluateProgram(parseProgram(source))
}

// External conditions share program lookup and proven incidence, but their inline
// constructions cannot mutate the document's intersection/tangent branch history.
export function evaluateInProgram(expression: Expression, result: ProgramResult, key: string): Value {
  return evaluateExpression(expression, name => {
    const value = result.variables.get(name)
    if (value) return value
    if (result.dependencyGraph.definitions.has(name)) throw errors.failedDefinition(name)
    throw errors.undefinedVariable(name)
  }, undefined, undefined, { key, constructions: evaluationConstructions.get(result)?.fork(new Set()),
    identifyCenter: evaluationIdentifiers.get(result) })
}

