/*
 * Owns source, prepared programs, constructor input caches, and reversible moves.
 * createDocument() builds the document; evaluate() resolves stored positions and
 * runs evaluation; snapshot() copies persistent state; restoreInputs() reinstates it.
 * beginPointMove(), beginTranslation(), and beginSliderMove() return move()/cancel() to update
 * coordinates without reparsing or roll back. updateSource() reconciles line history
 * and rebuilds parsing/dependencies, optionally renaming references for editor edits.
 * appendPoint()/appendLine()/appendPolygon()
 * add named objects; appendConstruction() and appendLengthSegment() add tool outputs.
 * objectReference() reuses existing objects; previewConstruction(), previewLine(), and
 * previewPolygon() construct temporary equations. restore() rebuilds a snapshot.
 * The source/result getters expose current document text and evaluation.
 */
import type { Curve, Equation, Geometry, Inversion, Point, PointInput } from '../geometry/types'
import { invertCurve, invertPoint } from '../geometry/inversion'
import { closestPoint } from '../geometry/projection'
import { lineThroughPoints } from '../geometry/lines'
import { languagePreferences } from '../language/preferences'
import { functionNames, reservedNames } from '../language/builtins'
import { parseStatement } from '../language/parser'
import { expressionSource } from '../language/source'
import { assignmentPrefix } from '../language/names'
import { buildDependencyGraph } from '../language/dependencies'
import { definedNames, evaluateInProgram, evaluateProgram, hasIsolatedProgramRestriction, isSlider, isStoredPoint, parseProgram, prepareProgramRestrictions, type ProgramLine } from '../language/program'
import type { ProgramResult } from '../language/types'
import { formatDraggedCoordinate } from '../utils/rounding'
import { reconcileLineInputs, type SourceEdit } from './input-history'
import { placementCurves, type PointConstraint } from './point-placement'
import { emptyIntersectionHistory, type IntersectionHistory } from '../geometry/intersection-tracking'
import { translationTargets } from './translation-targets'
import { constructionPreview } from './construction-preview'
import { triangleCenterName } from './construction-names'
import { isRestriction, restrictedPointOrigins, type RestrictionEvaluation } from '../language/restrictions'
import { literalPoint } from '../language/editable-points'
import { createDefinitionRenamer, prepareObjectRenames, type ObjectRename, type ObjectRenameConflict } from './renaming'
import { remapConstructionHistory } from '../language/clipboard-history'
import { configurationConditions, configurationResiduals, findConfigurations, type ConfigurationOptions } from '../language/configuration'
import { conditionsHold } from '../geometry/conditions'
import { uncommented } from '../language/comments'
import { restrictionContinuation } from './restriction-continuation'
import { validCanvasComment, type CanvasComment, type CommentChange } from './comments'
import { validCanvasImage, validImagePlacement, type CanvasImage, type ImagePlacement } from './images'
import { getMovingPointDrivers, analyzeMovingPoints } from '../language/moving-points'
import { pointClass, homogeneous, lift, projectiveDistance, projectivePoint } from '../geometry/projective'
import { interpolateProjectivePoint } from '../geometry/projective-chart'

export interface SliderInput { id: number; value: number }

export interface DocumentSnapshot {
  comments?: readonly CanvasComment[]
  images?: readonly CanvasImage[]
  intersections: IntersectionHistory
  source: string
  named: ReadonlyMap<string, PointInput>
  byLine: ReadonlyMap<number, PointInput>
  namedSliders: ReadonlyMap<string, SliderInput>
  lineSliders: ReadonlyMap<number, SliderInput>
}

export interface PointMove {
  constrained: boolean
  move(point: Point): boolean
  cancel(): void
}

export interface SliderMove { move(value: number): boolean; cancel(): void }
export interface TranslationMove { move(delta: Point): boolean; cancel(): void }

// Owns editable document data; evaluation remains in language/program.ts.
export interface DocumentPreferences { deletedNames: boolean; lineHistory: boolean; renameReferences: boolean }

export function createDocument(source = '', preferences: () => DocumentPreferences = () => ({ deletedNames: true, lineHistory: true, renameReferences: true })) {
  let comments: readonly CanvasComment[] = []
  let images: readonly CanvasImage[] = []
  const renamer = createDefinitionRenamer()
  let sourceLines = source.split('\n')
  let lines = parseProgram(source, true)
  let dependencies = buildDependencyGraph(lines)
  let namedPoints = new Map<string, PointInput>()
  let linePoints = new Map<number, PointInput>()
  let namedSliders = new Map<string, SliderInput>()
  let lineSliders = new Map<number, SliderInput>()
  let nextSliderId = 0
  let intersections = emptyIntersectionHistory()
  let result = evaluate()

  function evaluate(pointMove?: { row: number; point: Point }, restrictionEvaluation?: RestrictionEvaluation) {
    const inputs = new Map<number, PointInput>()
    const sliderInputs = new Map<number, number>()
    for (const line of lines) {
      if (line.statement && isSlider(line.statement.expression)) {
        const input = (line.name ? namedSliders.get(line.name) : undefined) ?? lineSliders.get(line.row)
        if (input) sliderInputs.set(line.row, input.value)
      }
      if (!line.statement) continue
      const expression = line.statement.expression
      const point = (line.name ? namedPoints.get(line.name) : undefined) ?? linePoints.get(line.row)
      if (isStoredPoint(expression)) {
        const initialized=expression.kind==='call'&&expression.name==='CP'&&expression.arguments.length>=2
        if(point&&(!initialized||point.cpInitial))inputs.set(line.row,point)
      }
      else {
        const literal = literalPoint(expression)
        // A compact generated literal represents its exact cached solution. An
        // explicit coordinate edit takes precedence over that retained input.
        if (literal && point?.locked) {
          const retained = literal.x === point.x && literal.y === point.y ||
            literal.x === Number(formatDraggedCoordinate(point.x)) && literal.y === Number(formatDraggedCoordinate(point.y))
          inputs.set(line.row, { ...(retained ? point : literal), locked: true, retainPrecision: true })
        } else if (literal && point && (literal.x === point.x && literal.y === point.y ||
          literal.x === Number(formatDraggedCoordinate(point.x)) && literal.y === Number(formatDraggedCoordinate(point.y)))) {
          inputs.set(line.row, point)
        }
      }
    }
    const evaluated = evaluateProgram(lines, inputs, dependencies, pointMove, sliderInputs, intersections, undefined, restrictionEvaluation)
    intersections = evaluated.intersectionHistory
    const sliderOwners = new Map(evaluated.sliders.flatMap(slider => {
      const input = lineSliders.get(slider.row)
      return input ? [[input.id, slider.row] as const] : []
    }))
    const usedSliderIds = new Set<number>()
    for (const line of lines) {
      const value = evaluated.sliderInputs.get(line.row)
      if (value !== undefined) {
        const previous = (line.name ? namedSliders.get(line.name) : undefined) ?? lineSliders.get(line.row)
        // A renamed definition and its reused old name are independent controls.
        const owner = previous && sliderOwners.get(previous.id)
        const id = previous && !usedSliderIds.has(previous.id) && (owner === undefined || owner === line.row)
          ? previous.id : ++nextSliderId
        usedSliderIds.add(id)
        const input = { id, value }
        if (line.name) namedSliders.set(line.name, input)
        lineSliders.set(line.row, input)
      }
      const input = evaluated.pointInputs.get(line.row)
      if (!input) continue
      const literal = line.statement && literalPoint(line.statement.expression)
      if (literal && evaluated.restrictedPoints.has(line.row)) {
        preparePointPosition(line, input)?.()
      }
      if (line.name) namedPoints.set(line.name, input)
      linePoints.set(line.row, input)
    }
    return evaluated
  }

  function snapshot(): DocumentSnapshot {
    return {
      intersections,
      ...(images.length ? { images } : {}),
      ...(comments.length ? { comments } : {}),
      source: sourceLines.join('\n'), named: new Map(namedPoints), byLine: new Map(linePoints),
      namedSliders: new Map(namedSliders), lineSliders: new Map(lineSliders),
    }
  }

  function restoreInputs(state: DocumentSnapshot) {
    comments = state.comments ?? []
    images = state.images ?? []
    renamer.reset()
    intersections = state.intersections
    sourceLines = state.source.split('\n')
    namedPoints = new Map(state.named)
    linePoints = new Map(state.byLine)
    namedSliders = new Map(state.namedSliders)
    lineSliders = new Map(state.lineSliders)
    for (const input of [...namedSliders.values(), ...lineSliders.values()]) {
      nextSliderId = Math.max(nextSliderId, input.id)
    }
  }

  function beginSliderMove(row: number): SliderMove | undefined {
    if (!result.sliderInputs.has(row)) return undefined
    const line = lines.find(line => line.row === row)!
    const before = snapshot()
    const previousResult = result
    const preparedLines = lines
    const restoreLiterals = retainLiterals()
    return {
      move(value) {
        if (lines !== preparedLines || !Number.isFinite(value)) return false
        const input = { ...lineSliders.get(row)!, value }
        lineSliders.set(row, input)
        if (line.name) namedSliders.set(line.name, input)
        result = evaluate(undefined, { kind: 'dependency-drag' })
        return result.sliderInputs.has(row)
      },
      cancel() {
        if (lines !== preparedLines) return
        restoreInputs(before)
        restoreLiterals()
        result = previousResult
      },
    }
  }

  function beginPointMove(row: number): PointMove | undefined {
    const handle = result.inversionHandles?.get(row)
    if (handle) return beginInvertedPointMove(handle.row, handle.inversion)
    const origin = result.editablePoints.get(row)
    const line = lines.find(line => line.row === origin)
    if (!line?.statement) return undefined
    if (result.pointInputs.get(line.row)?.locked) return undefined
    const original=result.lineValues.get(row)
    if(original?.kind==='point' && original.point.cp && pointClass(original.point.cp)==='nonreal') return undefined
    const infinity=original?.kind==='point' && original.point.cp && pointClass(original.point.cp)==='infinite'
    const statement = line.statement
    const expression = statement.expression
    const completion = line.completion
    const before = snapshot()
    const previousResult = result
    const preparedLines = lines
    const restricted = result.restrictedPoints.has(line.row)
    const continuation = restricted ? restrictionContinuation(result, line.row,
      lines.filter(line => line.statement && isRestriction(line.statement.expression)).map(line => line.row)) : undefined
    let moves = 0
    let checked: ProgramResult | undefined, isolated = false
    const isIsolated = (state: ProgramResult) => {
      if (checked !== state) {
        checked = state
        isolated = hasIsolatedProgramRestriction(lines, state, line.row)
      }
      return isolated
    }
    const restoreLiterals = retainLiterals()
    const restart = () => { restoreInputs(before); restoreLiterals(); result = previousResult }
    return {
      constrained: !!infinity || restricted || expression.kind === 'call' && expression.arguments.length === 1,
      move(point) {
        if (lines !== preparedLines || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return false
        const originValue=previousResult.lineValues.get(line.row)
        if(originValue?.kind==='point'&&!originValue.point.cp&&point.cp) {
          if(pointClass(point.cp)!=='finite')return false
          point={x:point.x,y:point.y}
        }
        if(infinity) {
          if(!point.cp && point.x===0 && point.y===0) return false
          point=point.cp?projectivePoint(point.cp):projectivePoint(homogeneous(point.x,point.y,0))
        }
        if (isStoredPoint(expression) || restricted) {
          return restricted ? moveRestrictedPoint(line, point, continuation!, isIsolated, moves++ % 8 === 0 ? restart : undefined) : moveStoredPoint(line.row, point)
        } else {
          const apply = preparePointPosition(line, point)
          if (!apply) return false
          apply()
        }
        result = evaluate(undefined, { kind: 'dependency-drag' })
        return true
      },
      cancel() {
        if (lines !== preparedLines) return
        restoreInputs(before)
        restoreLiterals()
        statement.expression = expression
        line.completion = completion
        result = previousResult
      },
    }
  }

  function moveStoredPoint(row: number, point: Point): boolean {
    result = evaluate({ row, point }, { kind: 'dependency-drag' })
    return result.pointInputs.has(row)
  }

  // A restricted drag changes several groups in sequence. Commit the whole trial
  // only when it preserves previously working restrictions; otherwise continue
  // from the last feasible state with a shorter pointer step.
  function moveRestrictedPoint(line: ProgramLine, target: Point, continuation: ReturnType<typeof restrictionContinuation>,
    isIsolated: (state: ProgramResult) => boolean, restart?: () => void): boolean {
    const before = snapshot(), previous = result, restoreLiterals = retainLiterals()
    const nearSingularity = continuation.coupled && continuation.needsRecovery(previous)
    if (!nearSingularity) restart = undefined
    const start = previous.pointInputs.get(line.row) ?? literalPoint(line.statement!.expression)
    const working = new Set(lines.filter(line => line.statement && isRestriction(line.statement.expression) &&
      !previous.errors.some(error => error.row === line.row)).map(line => line.row))
    const rollback = () => { restoreInputs(before); restoreLiterals(); result = previous }
    const distanceTo=(a:Point,b:Point)=>a.cp||b.cp?projectiveDistance(lift(a),lift(b)):Math.hypot(a.x-b.x,a.y-b.y)
    const length = start ? distanceTo(target,start) : 0
    const step = continuation.step(previous, line.row)
    const fraction = Math.min(0.5, step / (length || 1))
    let fallback: { snapshot: DocumentSnapshot; result: typeof previous; restoreLiterals: () => void; distance: number } | undefined
    for (const stride of [1, fraction, fraction / 2, fraction / 4]) {
      if (stride !== 1) rollback()
      const point = start ? start.cp||target.cp?interpolateProjectivePoint(start,target,stride):{ x: start.x + stride * (target.x - start.x), y: start.y + stride * (target.y - start.y) } : target
      const next = evaluate({ row: line.row, point })
      const input = next.pointInputs.get(line.row)
      // A retained feasible solution can leave the dragged point unchanged.
      // Retry a smaller pointer step instead of treating that fallback as progress.
      const advances = input && (!continuation.coupled || !start || length < 1e-10 ||
        distanceTo(input,target) < length - 1e-10 * Math.max(1, length))
      if (input && !next.errors.some(error => working.has(error.row))) {
        const distance = distanceTo(input,target)
        if (advances && (!restart || !continuation.coupled || length - distance >= 0.01 * Math.min(length, step))) {
          result = next
          return true
        }
        if (!fallback || distance < fallback.distance) fallback = { snapshot: snapshot(), result: next, restoreLiterals: retainLiterals(), distance }
        if (stride === 1 && !advances && length <= step && !nearSingularity) {
          // The first trial reached the same root. A locally isolated solution
          // cannot slide toward a closer pointer position via shorter steps.
          rollback()
          if (isIsolated(previous)) return true
        }
      }
      if (!start) break
    }
    rollback()
    // Near a singularity, a valid retained state can defeat every tiny local
    // correction. Occasionally restart from the gesture's saved feasible state;
    // keep the local result if that bounded solve cannot improve pointer fitting.
    if (fallback && restart && continuation.coupled) {
      restart()
      const next = evaluate({ row: line.row, point: target }, { kind: 'broad-search' })
      const input = next.pointInputs.get(line.row)
      if (input && !next.errors.some(error => working.has(error.row)) &&
        distanceTo(input,target) < fallback.distance - 1e-10 * Math.max(1, length)) {
        result = next
        return true
      }
      rollback()
    }
    if (fallback) {
      restoreInputs(fallback.snapshot)
      fallback.restoreLiterals()
      result = fallback.result
      return true
    }
    return false
  }

  // Prepare every edit before applying a batch, so invalid coordinates never move part of a group.
  function preparePointPosition(line: ProgramLine, point: Point): (() => void) | undefined {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return undefined
    if (isStoredPoint(line.statement!.expression)) return () => {
      const previous=result.pointInputs.get(line.row)
      const input:PointInput={...previous,...point,...(previous?.cp&&!point.cp?{cp:homogeneous(point.x,point.y)}:{})}
      linePoints.set(line.row, input)
      if (line.name) namedPoints.set(line.name, input)
    }
    // Ordinary literals use these coordinates exactly; restrictions retain their
    // full-precision solution separately in the point input caches.
    const x = formatDraggedCoordinate(point.x), y = formatDraggedCoordinate(point.y)
    if (!Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) return undefined
    const text = sourceLines[line.row - 1]
    const code = uncommented(text)
    const prefix = line.name ? text.match(assignmentPrefix)![0] : text.match(/^\s*/)![0]
    const replacement = `${prefix}(${x},${y})${code.match(/\s*$/)![0]}${text.slice(code.length)}`
    const preciseLine = linePoints.get(line.row)?.retainPrecision
    const preciseName = line.name && namedPoints.get(line.name)?.retainPrecision
    if (replacement === text && !line.completion && !preciseLine && !preciseName) return () => {}
    return () => {
      line.statement!.expression = { kind: 'point', x: { kind: 'number', value: Number(x) }, y: { kind: 'number', value: Number(y) } }
      line.completion = undefined
      sourceLines[line.row - 1] = replacement
      const input = { x: Number(x), y: Number(y) }
      if (preciseLine) linePoints.set(line.row, input)
      if (preciseName && line.name) namedPoints.set(line.name, input)
    }
  }

  // Automatic restriction updates can rewrite literals other than the gesture's handle.
  function retainLiterals(): () => void {
    const saved = lines.flatMap(line => line.statement && literalPoint(line.statement.expression) ?
      [{ line, statement: line.statement, expression: line.statement.expression, completion: line.completion }] : [])
    return () => { for (const item of saved) { item.statement.expression = item.expression; item.line.completion = item.completion } }
  }

  function pointCurve(row: number): Curve | undefined {
    const handle = result.inversionHandles?.get(row)
    if (handle) {
      const source = pointCurve(handle.row)
      return source && invertCurve(source, handle.inversion)
    }
    return result.pointCurves?.get(result.editablePoints.get(row) ?? row)
  }

  function beginInvertedPointMove(row: number, inversion: Inversion): PointMove | undefined {
    const move = beginPointMove(row)
    if (!move) return undefined
    return { constrained: move.constrained, move(point) {
      const source = pointCurve(row)
      const image = source && invertCurve(source, inversion)
      // Project in the canvas being dragged: inversion does not preserve nearest
      // points, so projecting the inverse pointer on the source curve is different.
      const target = image ? closestPoint(image.equation, point) : point
      const original = target && invertPoint(target, inversion)
      return !!original && move.move(original)
    }, cancel: () => move.cancel() }
  }

  function beginInvertedTranslation(rows: readonly number[], inversion: Inversion): TranslationMove | undefined {
    const targets = translationTargets(lines, result)
    const origins = new Set(rows.flatMap(row => targets.get(row) ?? []))
    const vertices = lines.flatMap(line => {
      const value = result.lineValues.get(line.row)
      const point = value?.kind === 'point' && origins.has(line.row) ? invertPoint(value.point, inversion) : undefined
      return point ? [{ line, point }] : []
    })
    if (!vertices.length || vertices.length !== origins.size) return undefined
    const before = snapshot(), previousResult = result, preparedLines = lines, restoreLiterals = retainLiterals()
    return { move(delta) {
      if (lines !== preparedLines) return false
      const edits = vertices.map(({ line, point }) => {
        const target = invertPoint({ x: point.x + delta.x, y: point.y + delta.y }, inversion)
        return target && preparePointPosition(line, target)
      })
      if (edits.some(edit => !edit)) return false
      edits.forEach(edit => edit!())
      result = evaluate(undefined, { kind: 'dependency-drag' })
      return true
    }, cancel() {
      if (lines !== preparedLines) return
      restoreInputs(before); restoreLiterals(); result = previousResult
    } }
  }

  function beginTranslation(rows: readonly number[]): TranslationMove | undefined {
    const targets = translationTargets(lines, result)
    const origins = new Set(rows.flatMap(row => targets.get(row) ?? []))
    if (!origins.size) return undefined
    const vertices = lines.flatMap(line => {
      const value = result.lineValues.get(line.row)
      return origins.has(line.row) && value?.kind === 'point'
        ? [{ line, expression: line.statement!.expression, completion: line.completion, point: value.point }] : []
    })
    const before = snapshot()
    const previousResult = result
    const preparedLines = lines
    const restoreLiterals = retainLiterals()
    return {
      move(delta) {
        if (lines !== preparedLines) return false
        const edits = vertices.map(({ line, point }) => preparePointPosition(line, { x: point.x + delta.x, y: point.y + delta.y }))
        if (edits.some(edit => !edit)) return false
        for (const apply of edits) apply!()
        result = evaluate(undefined, { kind: 'dependency-drag' })
        return true
      },
      cancel() {
        if (lines !== preparedLines) return
        restoreInputs(before)
        restoreLiterals()
        for (const { line, expression, completion } of vertices) {
          line.statement!.expression = expression
          line.completion = completion
        }
        result = previousResult
      },
    }
  }

  function updateSource(source: string, edit?: SourceEdit, renameDefinitions = false) {
    renameDefinitions &&= preferences().renameReferences
    const nextLines = source.split('\n')
    const pointNames = renameDefinitions ? new Set([...result.variables].filter(([, value]) => value.kind === 'point').map(([name]) => name)) : undefined
    const rename = renameDefinitions ? renamer.rename(sourceLines.join('\n'), source, edit, pointNames) : undefined
    if (!renameDefinitions) renamer.reset()
    applySource(nextLines, edit, rename?.source ?? source)
    return rename
  }

  function applySource(nextLines: string[], edit: SourceEdit | undefined, source: string) {
    const lockedLiterals = new Map(lines.flatMap(line => {
      const point = line.statement && literalPoint(line.statement.expression)
      const input = (line.name ? namedPoints.get(line.name) : undefined) ?? linePoints.get(line.row)
      return point && input?.locked ? [[line.row, { point, name: line.name }] as const] : []
    }))
    const priorRows = reconcileLineInputs(sourceLines, nextLines, lockedLiterals, edit)
    const priorNames = new Map([...lockedLiterals.values()].flatMap(value => value.name ? [[value.name, value.point] as const] : []))
    linePoints = reconcileLineInputs(sourceLines, nextLines, linePoints, edit)
    lineSliders = reconcileLineInputs(sourceLines, nextLines, lineSliders, edit)
    // Reference updates keep the same rows and definitions, including standalone aliases.
    sourceLines = source.split('\n')
    lines = parseProgram(sourceLines.join('\n'), true)
    for (const line of lines) {
      const point = line.statement && literalPoint(line.statement.expression)
      const prior = priorRows.get(line.row)?.point ?? (line.name ? priorNames.get(line.name) : undefined)
      const input = (line.name ? namedPoints.get(line.name) : undefined) ?? linePoints.get(line.row)
      if (!point || !prior || !input?.locked || point.x === prior.x && point.y === prior.y) continue
      const next: PointInput = { ...point, locked: true, retainPrecision: true }
      linePoints.set(line.row, next)
      if (line.name) namedPoints.set(line.name, next)
    }
    prunePointMemory()
    dependencies = buildDependencyGraph(lines)
    result = evaluate(undefined, { kind: 'source-edit', previous: result })
  }

  function renameObjects(edits: readonly ObjectRename[], onConflict?: (conflict: ObjectRenameConflict) => void) {
    const objects = new Set([...result.graphs, ...result.measurements, ...result.sliders].map(object => object.row))
    if (edits.some(({ row }) => !objects.has(row))) return 'This object is no longer available.'
    const points = new Set([...result.variables].filter(([, value]) => value.kind === 'point').map(([name]) => name))
    const rename = prepareObjectRenames(sourceLines.join('\n'), edits, points, onConflict)
    if (typeof rename === 'string' || !rename.changes.length) return rename
    renamer.reset()
    // Row inputs survive cycles and take precedence over the destination's name cache.
    for (const { row, name, side } of rename.changes) {
      if (side) continue
      const input = linePoints.get(row)
      if (input) namedPoints.set(name, input)
      else namedPoints.delete(name)
      const slider = lineSliders.get(row)
      if (slider) namedSliders.set(name, slider)
      else namedSliders.delete(name)
    }
    const names = new Map(lines.flatMap(definedNames).map(name => [name, name]))
    const rows = new Map(lines.map(line => [line.row, line.row]))
    // Keep dormant tracks, and replace tracks keyed by active identities as a batch.
    const destinations = new Map(names)
    for (const { name } of rename.changes) destinations.set(name, name)
    const active = remapConstructionHistory(intersections, destinations, rows).pairs
    for (const [previous, next] of rename.replacements) names.set(previous, next)
    const remapped = remapConstructionHistory(intersections, names, rows, rename.promotions)
    intersections = { pairs: new Map([...intersections.pairs].filter(([key]) => !active.has(key)).concat([...remapped.pairs])) }
    // This edit preserves row identity even when multiple complete lines change.
    applySource(sourceLines, undefined, rename.source)
    return rename
  }

  function renameObject(row: number, name: string) { return renameObjects([{ row, name }]) }

  function prunePointMemory() {
    const active = lines.filter(line => line.statement && (isStoredPoint(line.statement.expression) || literalPoint(line.statement.expression)))
    if (!preferences().deletedNames) {
      const names = new Set(active.flatMap(line => line.name ? [line.name] : []))
      namedPoints = new Map([...namedPoints].filter(([name]) => names.has(name)))
    }
    if (!preferences().lineHistory) {
      const rows = new Set(active.map(line => line.row))
      linePoints = new Map([...linePoints].filter(([row]) => rows.has(row)))
    }
  }

  function applyConfiguration(inputs: ReadonlyMap<number, PointInput>, history: IntersectionHistory) {
    const edits = lines.flatMap(line => {
      const input = inputs.get(line.row)
      if (result.pointInputs.get(line.row)?.locked) return []
      return input && line.statement && (isStoredPoint(line.statement.expression) || literalPoint(line.statement.expression))
        ? [{ line, input, apply: preparePointPosition(line, input) }] : []
    })
    if (edits.some(edit => !edit.apply)) return false
    for (const { line, input, apply } of edits) {
      apply!()
      // Solver positions retain their precision, just like solved Restrict inputs.
      linePoints.set(line.row, input)
      if (line.name) namedPoints.set(line.name, input)
    }
    intersections = history
    result = evaluate()
    return true
  }

  async function configurations(conditions: string, options: ConfigurationOptions = {}): Promise<DocumentSnapshot[]> {
    const before = snapshot()
    const allowedErrors = new Set(result.errors.map(error => error.row))
    const restrictionRows = new Set(lines.flatMap(line => line.statement && isRestriction(line.statement.expression) ? [line.row] : []))
    const prepared = configurationConditions(conditions, options.alignment)
    const isolated = createDocument()
    const snapshots: DocumentSnapshot[] = []
    await findConfigurations(before.source, result.pointInputs, result.sliderInputs, before.intersections, prepared, candidate => {
      isolated.restore(before)
      if (!isolated.applyConfiguration(candidate.inputs, candidate.intersections)) return false
      if (isolated.result.errors.some(error => restrictionRows.has(error.row) || !allowedErrors.has(error.row))) return false
      try {
        if (!conditionsHold(configurationResiduals(prepared, isolated.result, options.alignment))) return false
      } catch { return false }
      snapshots.push(isolated.snapshot())
      return true
    }, options)
    return options.cancelled?.() ? [] : snapshots
  }

  function usedNames() { return new Set([
    ...reservedNames, ...Object.keys(languagePreferences.aliases), ...lines.flatMap(line => [...definedNames(line)]),
  ]) }

  function nextName(kind: 'point' | 'line', used = usedNames()): string {
    let index = 0
    let name: string
    do {
      const suffix = index < 26 ? '' : `${kind === 'point' ? '_' : ''}${Math.floor(index / 26)}`
      name = String.fromCharCode((kind === 'point' ? 65 : 97) + index % 26) + suffix
      index++
    } while (used.has(name))
    used.add(name)
    return name
  }

  function appendDefinition(name: string, expression: string): number {
    const source = sourceLines.join('\n')
    const pending = pendingDefinition()
    if (pending?.name === name) {
      const offset = sourceLines.slice(0, pending.row - 1).reduce((sum, text) => sum + text.length + 1, 0) +
        sourceLines[pending.row - 1].match(assignmentPrefix)![0].length
      const separator = source[offset] === '/' ? ' ' : ''
      updateSource(`${source.slice(0, offset)}${expression}${separator}${source.slice(offset)}`, { start: offset, end: offset })
      return pending.row
    }
    const separator = source && !source.endsWith('\n') ? '\n' : ''
    updateSource(`${source}${separator}${name} = ${expression}`, { start: source.length, end: source.length })
    return sourceLines.length
  }

  function pendingDefinition(): ProgramLine | undefined {
    return lines.find(line => line.name && !reservedNames.has(line.name) &&
      !Object.hasOwn(languagePreferences.aliases, line.name) &&
      uncommented(sourceLines[line.row - 1]).match(assignmentPrefix)?.[0] === uncommented(sourceLines[line.row - 1]))
  }

  function constructionName(kind: 'point' | 'line'): string { return pendingDefinition()?.name ?? nextName(kind) }

  function appendPoint(point: Point, constraint?: PointConstraint): number | undefined {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return undefined
    const x = formatDraggedCoordinate(point.x)
    const y = formatDraggedCoordinate(point.y)
    if (!Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) return undefined
    const name = constructionName('point')
    const expression = constraint?.kind === 'curve' ? `Point(${constraint.curve.reference})` :
      constraint?.kind === 'intersection' ? `Intersect(${constraint.first.reference}, ${constraint.second.reference}, ${constraint.index + 1})` :
      `(${x}, ${y})`
    // A new placement overrides any older cached position/angle for a reused name.
    if (constraint?.kind === 'curve') namedPoints.set(name, { x: point.x, y: point.y })
    return appendDefinition(name, expression)
  }

  function getPoint(name: string): Point | undefined {
    const value = result.variables.get(name)
    return value?.kind === 'point' ? value.point : undefined
  }

  function ensurePointName(row: number): string | undefined {
    if (result.lineValues.get(row)?.kind !== 'point') return undefined
    const line = lines.find(line => line.row === row)!
    if (line.name) return line.name
    const name = nextName('point')
    const input = result.pointInputs.get(row)
    if (input) namedPoints.set(name, input)
    const source = sourceLines.join('\n')
    const offset = sourceLines.slice(0, row - 1).reduce((sum, text) => sum + text.length + 1, 0)
    updateSource(`${source.slice(0, offset)}${name} = ${source.slice(offset)}`, { start: offset, end: offset })
    return name
  }

  function objectReference(row: number, equation: Geometry, name?: string): string | undefined {
    if (equation.kind === 'point') return ensurePointName(row)
    return previewReference(row, equation, name)
  }

  function previewReference(row: number, equation: Geometry, name?: string): string | undefined {
    if (name) return name
    if (equation.kind === 'point') return `(${equation.point.x},${equation.point.y})`
    const curve = placementCurves(sourceLines, result).find(curve => curve.row === row && curve.equation === equation)
    const line = lines.find(line => line.row === row)
    return curve?.reference ?? line?.name ?? (line?.statement && expressionSource(line.statement.expression))
  }

  function appendConstruction(command: string, inputs: readonly string[]): number {
    if (command === 'Intersect' && inputs.length === 2) {
      const curves = inputs.map(input => evaluateInProgram(parseStatement(input).expression, result, 'construction-intersections'))
      if (curves[0].kind === 'curve' && curves[1].kind === 'curve') {
        const points = result.intersections(curves[0], curves[1])
        if (points?.items.length) {
          let row = 0
          for (let index = 0; index < points.items.length; index++) {
            row = appendDefinition(constructionName('point'), `Intersect(${inputs.join(', ')}, ${index + 1})`)
          }
          return row
        }
      }
    }
    const expression = `${command}(${inputs.join(', ')})`
    if (['Tangent', 'InternalTangent', 'ExternalTangent'].includes(command)) {
      let count = 0
      try {
        const call = parseStatement(expression).expression
        if (call.kind === 'call' && call.arguments.length === 2) {
          const value = evaluateInProgram({ ...call, name: `${command}List` }, result, 'construction-tangents')
          if (value.kind === 'list') count = value.items.length
        }
      } catch { /* Invalid constructions retain their row-local diagnostic below. */ }
      if (count) {
        let row = 0
        for (let index = 0; index < count; index++) {
          row = appendDefinition(constructionName('line'), `${command}(${inputs.join(', ')}, ${index + 1})`)
        }
        return row
      }
    }
    let kind: 'point' | 'line' = 'line'
    let preferredName: string | undefined
    try {
      const call = parseStatement(expression).expression
      const value = evaluateInProgram(call, result, 'construction-name')
      if (value.kind === 'point' || value.kind === 'trace' && value.object.kind === 'point') kind = 'point'
      if (kind === 'point') preferredName = triangleCenterName(call, usedNames())
    } catch { /* Invalid constructions retain their row-local diagnostic below. */ }
    const name = pendingDefinition()?.name ?? preferredName ?? nextName(kind)
    const row = appendDefinition(name, expression)
    const value = result.lineValues.get(row)
    if (value?.kind === 'polygon' && (command === 'RegularPolygon' || command === 'RegularPolygonByCenter')) {
      appendRegularPolygonVertices(row, expression, command === 'RegularPolygonByCenter')
      return row
    }
    if (value?.kind !== 'list') return row
    let last = row
    value.items.forEach((item, index) => {
      last = appendDefinition(constructionName(item.kind === 'point' ? 'point' : 'line'), `${name}[${index}]`)
    })
    return last
  }

  function appendRegularPolygonVertices(row: number, expression: string, byCenter: boolean) {
    const call = parseStatement(expression).expression, value = result.lineValues.get(row)
    if (call.kind !== 'call' || value?.kind !== 'polygon') return
    const name = lines.find(line => line.row === row)!.name!
    const used = new Set([...reservedNames, ...Object.keys(languagePreferences.aliases), ...lines.flatMap(line => [...definedNames(line)])])
    const vertices: string[] = []
    value.region.points.forEach((_, index) => {
      const input = byCenter ? index === 0 ? call.arguments[1] : undefined : index < 2 ? call.arguments[index] : undefined
      // Picked input points already have their own rows; nested point
      // expressions need named outputs just like the remaining vertices.
      if (input?.kind === 'variable' && result.variables.get(input.name)?.kind === 'point') return
      const expression = `Vertex(${name}, ${index + 1})`
      const pending = pendingDefinition()
      if (pending?.name) appendDefinition(pending.name, expression)
      else vertices.push(`${nextName('point', used)} = ${expression}`)
    })
    if (!vertices.length) return
    const source = sourceLines.join('\n'), separator = source.endsWith('\n') ? '' : '\n'
    updateSource(`${source}${separator}${vertices.join('\n')}`, { start: source.length, end: source.length })
  }

  function restore(state: DocumentSnapshot) {
    restoreInputs(state)
    lines = parseProgram(state.source, true)
    prunePointMemory()
    dependencies = buildDependencyGraph(lines)
    result = evaluate()
  }

  // Command forms submit language expressions, with failed trials fully rolled back.
  function appendCommand(command: string, argumentsSource: string): number {
    if (!functionNames.includes(command) || /[\r\n]/.test(argumentsSource)) throw new Error('Invalid command arguments.')
    const expression = `${command}(${argumentsSource})`
    const statement = parseStatement(expression)
    if (statement.name || statement.expression.kind !== 'call' || statement.expression.name !== command ||
      uncommented(expression) !== expression) throw new Error('Enter only the command arguments.')
    const before = snapshot()
    const previousLines = sourceLines
    try {
      let row: number
      if (command === 'Restrict') {
        const separator = before.source && !before.source.endsWith('\n') ? '\n' : ''
        updateSource(`${before.source}${separator}${expression}`, { start: before.source.length, end: before.source.length })
        row = sourceLines.length
      } else row = appendConstruction(command, [argumentsSource])
      const error = result.errors.find(error => error.row === row ||
        sourceLines[error.row - 1] !== previousLines[error.row - 1])
      if (error) throw new Error(error.message)
      return row
    } catch (error) {
      restore(before)
      throw error
    }
  }

  function appendLengthSegment(first: string, length: number): number {
    const second = constructionName('point')
    const row = appendDefinition(second, `Point(Circle(${first}, ${length}))`)
    // Start at the rightmost point, retaining a draggable angle on the radius circle.
    const point = getPoint(first)!
    beginPointMove(row)?.move({ x: point.x + length, y: point.y })
    return appendConstruction('Segment', [first, second])
  }

  function previewLine(first: string, second: Point) {
    const point = getPoint(first)
    const line = point && lineThroughPoints(point, second)
    return line ? { kind: 'line' as const, line } : undefined
  }

  function appendLine(first: string, second: string): number | undefined {
    const point = getPoint(second)
    if (!point || !previewLine(first, point)) return undefined
    return appendDefinition(constructionName('line'), `Line(${first}, ${second})`)
  }

  function previewPolygon(vertices: readonly string[], target: Point): Equation[] {
    if (!vertices.length) return []
    const points: Point[] = []
    for (const name of vertices) {
      const point = getPoint(name)
      if (!point) return []
      points.push(point)
    }
    const path = [...points, target, points[0]]
    const edges = new Set<string>()
    return path.slice(1).flatMap<Equation>((second, index) => {
      const first = path[index]
      const line = lineThroughPoints(first, second)
      if (!line) return []
      // Retracing an edge with a new dash phase can fill its gaps. Preview it once.
      const key = [`${first.x},${first.y}`, `${second.x},${second.y}`].sort().join(';')
      if (edges.has(key)) return []
      edges.add(key)
      const axis = Math.abs(line.b) >= Math.abs(line.a) ? 'x' : 'y'
      return [{ kind: 'line', line, inequality: { axis,
        min: Math.min(first[axis], second[axis]), max: Math.max(first[axis], second[axis]) } }]
    })
  }

  function appendPolygon(vertices: readonly string[]): number | undefined {
    if (vertices.length < 3) return undefined
    const points = vertices.map(getPoint)
    if (points.some((point, index) => !point || !points[(index + 1) % points.length] ||
      !lineThroughPoints(point, points[(index + 1) % points.length]!))) return undefined
    const pending = pendingDefinition()
    if (pending?.name) return appendDefinition(pending.name, `Polygon(${vertices.join(', ')})`)
    const used = new Set([...reservedNames, ...Object.keys(languagePreferences.aliases), ...lines.flatMap(line => [...definedNames(line)])])
    function allocate(base: string) {
      let name = base, suffix = 1
      while (used.has(name)) name = `${base}${suffix++}`
      used.add(name)
      return name
    }
    let edges: string[], region: string
    if (vertices.length === 3) {
      edges = [vertices[2], vertices[0], vertices[1]].map(name => allocate(name.toLowerCase()))
      region = allocate('t')
    } else {
      region = nextName('line')
      used.add(region)
      let suffix = 1
      edges = vertices.map(() => {
        while (used.has(`${region}${suffix}`)) suffix++
        const name = `${region}${suffix++}`
        used.add(name)
        return name
      })
    }
    return appendDefinition([...edges, region].join(', '), `Polygon(${vertices.join(', ')})`)
  }

  function isPointLockable(row: number): boolean {
    const origin = result.editablePoints.get(row)
    const expression = lines.find(line => line.row === origin)?.statement?.expression
    return !!expression && (!!literalPoint(expression) || isStoredPoint(expression) && expression.kind==='call' && (expression.name==='CP'||!expression.arguments.length))
  }

  function isPointLocked(row: number): boolean {
    const origin = result.editablePoints.get(row)
    return origin !== undefined && !!result.pointInputs.get(origin)?.locked
  }

  return {
    isPointLockable,
    isPointLocked,
    setPointLocked(row: number, locked: boolean): boolean {
      if (!isPointLockable(row) || isPointLocked(row) === locked) return false
      const origin = result.editablePoints.get(row)!, line = lines.find(line => line.row === origin)!
      const value = result.lineValues.get(origin)
      if (value?.kind !== 'point') return false
      const { locked: _locked, ...input } = (result.pointInputs.get(origin) ?? value.point) as PointInput
      const next = { ...input, ...(locked ? { locked: true as const,
        ...(literalPoint(line.statement!.expression) ? { retainPrecision: true as const } : {}) } : {}) }
      linePoints.set(origin, next)
      if (line.name) namedPoints.set(line.name, next)
      result = evaluate()
      return true
    },
    get comments() { return comments },
    insertComment(position: Point): string | undefined {
      let index = 1
      while (comments.some(comment => comment.id === `comment-${index}`)) index++
      const comment: CanvasComment = { id: `comment-${index}`, text: '', position: { ...position }, minimized: false }
      if (!validCanvasComment(comment)) return
      comments = [...comments, comment]
      return comment.id
    },
    updateComment(id: string, change: CommentChange): boolean {
      const current = comments.find(comment => comment.id === id)
      if (!current) return false
      const next = { ...current, ...change, position: { ...change.position ?? current.position } }
      if (!validCanvasComment(next)) return false
      if (next.text === current.text && next.width === current.width && next.height === current.height && next.minimized === current.minimized &&
        next.color === current.color && next.backgroundColor === current.backgroundColor &&
        next.position.x === current.position.x && next.position.y === current.position.y) return false
      comments = comments.map(comment => comment.id === id ? next : comment)
      return true
    },
    deleteComment(id: string): boolean {
      const remaining = comments.filter(comment => comment.id !== id)
      if (remaining.length === comments.length) return false
      comments = remaining
      return true
    },
    get images() { return images },
    insertImage(source: string, name: string, placement: ImagePlacement): string | undefined {
      let index = 1
      while (images.some(image => image.id === `image-${index}`)) index++
      const image: CanvasImage = { id: `image-${index}`, source, name: name.slice(0, 256), ...placement, center: { ...placement.center } }
      if (!validCanvasImage(image)) return
      images = [...images, image]
      return image.id
    },
    placeImage(id: string, placement: ImagePlacement): boolean {
      if (!validImagePlacement(placement) || !images.some(image => image.id === id)) return false
      images = images.map(image => image.id === id ? { ...image, ...placement, center: { ...placement.center } } : image)
      return true
    },
    deleteImage(id: string): boolean {
      const remaining = images.filter(image => image.id !== id)
      if (remaining.length === images.length) return false
      images = remaining
      return true
    },
    get source() { return sourceLines.join('\n') },
    get result() { return result },
    get programLines(): readonly ProgramLine[] { return lines },
    get movingPointDrivers() { return getMovingPointDrivers(lines, result) },
    analyzeMovingPoints(row: number, degree: number) { return analyzeMovingPoints(lines, result, row, degree) },
    get translationTargets() { return translationTargets(lines, result) },
    get placementCurves() { return placementCurves(sourceLines, result) },
    get sliders() { return result.sliders.map(slider => ({ ...slider, id: lineSliders.get(slider.row)!.id })) },
    snapshot,
    *prepareRestrictions(): Generator<void> {
      const owner = result
      const inputs = yield* prepareProgramRestrictions(lines, owner, () => owner === result)
      if (!inputs || owner !== result) return
      const before = snapshot(), restoreLiterals = retainLiterals()
      for (const [row, input] of inputs) {
        const line = lines.find(line => line.row === row)
        if (!line?.statement) continue
        if (literalPoint(line.statement.expression)) preparePointPosition(line, input)?.()
        const retained = { ...input, ...(literalPoint(line.statement.expression) ? { retainPrecision: true as const } : {}) }
        linePoints.set(row, retained)
        if (line.name) namedPoints.set(line.name, retained)
      }
      const next = evaluate()
      const previousFailures = new Set(owner.errors.map(error => error.row))
      if (next.errors.some(error => !previousFailures.has(error.row)) || next.errors.length >= owner.errors.length) {
        restoreInputs(before); restoreLiterals()
      } else result = next
    },
    beginPointMove,
    beginTranslation,
    beginInvertedTranslation,
    beginInvertedPointMove,
    beginSliderMove,
    appendPoint,
    objectReference,
    appendConstruction,
    appendCommand,
    appendLengthSegment,
    previewCommand(command: string, inputs: readonly string[]) {
      return constructionPreview(command, inputs, result)
    },
    previewReference,
    previewConstruction(command: string, references: readonly string[], target: Point, number?: number) {
      const point = `(${target.x},${target.y})`
      const inputs = number !== undefined ? [...references, String(number)] :
        (command === 'ParallelLine' || command === 'PerpendicularLine') && references.length === 1 ?
          [point, ...references] : [...references, point]
      return constructionPreview(command, inputs, result)
    },
    ensurePointName,
    getPoint,
    traceRows(row: number): Set<number> {
      const object = result.lineValues.get(row)
      if (!object || object.kind !== 'point' && object.kind !== 'curve') return new Set()
      const line = lines.find(line => line.row === row)
      // Unnamed curves are referenced by their expression when adding a trace.
      const inline = object.kind === 'curve' && !line?.name && line?.statement ?
        expressionSource(line.statement.expression) : undefined
      const inlineObjects = new Set(lines.flatMap(line => {
        const expression = line.statement?.expression
        const value = result.lineValues.get(line.row)
        return inline && expression?.kind === 'call' && expression.name === 'Trace' && expression.arguments.length === 1 &&
          expressionSource(expression.arguments[0]!) === inline && value?.kind === 'trace' ? [value.object] : []
      }))
      return new Set([...result.lineValues].flatMap(([row, value]) =>
        value.kind === 'trace' && (value.object === object || inlineObjects.has(value.object)) ? [row] : []))
    },
    previewLine,
    appendLine,
    appendPolygon,
    previewPolygon,
    deleteRows(rows: ReadonlySet<number>) {
      renamer.reset()
      const origins = restrictedPointOrigins(lines, result)
      const commands = new Set(lines.flatMap(line => line.statement && isRestriction(line.statement.expression) ? [line.row] : []))
      const selectedOrigins = new Set([...rows].filter(row => !commands.has(row)).flatMap(row => origins.get(row) ?? []))
      const removed = new Set(rows)
      for (const [row, origin] of origins) if (selectedOrigins.has(origin)) removed.add(row)
      const retainedPoints = new Map<number, PointInput>()
      const retainedSliders = new Map<number, SliderInput>()
      const retainedLines: string[] = []
      sourceLines.forEach((text, index) => {
        if (removed.has(index + 1)) return
        retainedLines.push(text)
        const point = linePoints.get(index + 1)
        if (point) retainedPoints.set(retainedLines.length, point)
        const slider = lineSliders.get(index + 1)
        if (slider) retainedSliders.set(retainedLines.length, slider)
      })
      sourceLines = retainedLines.length ? retainedLines : ['']
      linePoints = retainedPoints
      lineSliders = retainedSliders
      lines = parseProgram(sourceLines.join('\n'), true)
      prunePointMemory()
      dependencies = buildDependencyGraph(lines)
      result = evaluate()
      return removed
    },
    updateSource,
    renameObject,
    renameObjects,
    configurations,
    applyConfiguration,
    restore,
  }
}
