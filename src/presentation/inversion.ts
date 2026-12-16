/* Builds an independent inverse construction, retaining dynamic preimage definitions. */
import type { Equation, Inversion, Point, PointInput } from '../geometry/types'
import { invertEquation, invertPoint } from '../geometry/inversion'
import { excludedInversionRows } from '../language/inversion'
import type { ProgramResult } from '../language/types'
import { parseProgram, definedNames, evaluateInProgram, isSlider, isEditablePoint } from '../language/program'
import { rewriteExpressionReferences } from '../language/rename'
import { expressionSource } from '../language/source'
import type { Expression } from '../language/parser'
import { literalPoint } from '../language/editable-points'
import { remapConstructionHistory } from '../language/clipboard-history'
import { isRestriction } from '../language/restrictions'
import type { DocumentSnapshot, SliderInput } from '../document/model'
import { defaultAttributes, type ObjectAttributes } from './attributes'
import { lineDisplayGeometry, pointsOnLine } from './line-extent'
import type { AttributeSnapshot, SavedAttributes } from './attribute-store'

export function chooseInversionRadius(result: ProgramResult, center: Point): number {
  const distances = result.graphs.flatMap(graph => {
    const p = graph.equation.kind === 'point' ? graph.equation.point : undefined
    const d = p && Math.hypot(p.x - center.x, p.y - center.y)
    return d && Number.isFinite(d) ? [d] : []
  }).sort((a, b) => a - b)
  return distances.length ? Math.max(1e-6, Math.min(1e100, distances[Math.floor(distances.length / 2)])) : 1
}

export function invertedPointLabel(label: string | undefined, starred: boolean): string | undefined {
  return label && starred ? `${label}^{*}` : label
}

export interface PreparedInversion {
  document: DocumentSnapshot
  attributes: AttributeSnapshot
  outputs: Map<number, number>
  inputs: Map<number, number>
  constrainedInputs: Set<number>
}

export function prepareInvertedDocument(state: DocumentSnapshot, result: ProgramResult, centerName: string,
  radius: number, attributes: ReadonlyMap<number, ObjectAttributes>, starred: boolean, fullCircles = false): PreparedInversion {
  const center = result.variables.get(centerName)
  if (center?.kind !== 'point') throw new Error('Choose a defined point as the inversion center.')
  const inversion = { center: center.point, power: radius * radius }
  const lines = parseProgram(state.source, true), excluded = excludedInversionRows(result)
  const centerRow = [...(result.dependencyGraph.definitions.get(centerName) ?? [])][0]!
  const roots = new Map<string, number>(), inputLines = new Map<number, typeof lines[number]>()
  for (const line of lines) {
    const expression = line.statement?.expression
    if (!expression) continue
    if (isEditablePoint(expression)) inputLines.set(line.row, line)
    const origin = isEditablePoint(expression) ? line.row : expression.kind === 'variable' ? roots.get(expression.name) : undefined
    if (origin !== undefined && line.name) roots.set(line.name, origin)
  }
  const centerOrigin = roots.get(centerName)
  const helpers = new Map<string, string>(), used = new Set(lines.flatMap(definedNames))
  function helper(name: string) {
    let next = `_preimage_${name}`, i = 1
    while (used.has(next)) next = `_preimage_${name}_${i++}`
    used.add(next)
    return next
  }
  const references = new Map<string, string>()
  const sliderNames = new Set(result.sliders.flatMap(slider => slider.name ? [slider.name] : []))
  for (const line of lines) for (const name of definedNames(line)) {
    if (name === centerName || centerOrigin !== undefined && roots.get(name) === centerOrigin) references.set(name, centerName)
    else if (roots.has(name)) references.set(name, `Invert(${name},${centerName},${radius})`)
    else if (sliderNames.has(name)) references.set(name, name)
    else { const ref = helper(name); helpers.set(name, ref); references.set(name, ref) }
  }
  const definitions = new Set(references.keys())
  const points = new Set([...result.variables].filter(([, value]) => value.kind === 'point').map(([name]) => name))
  function original(expression: Expression): string {
    return rewriteExpressionReferences(expressionSource(expression), references, definitions, points)
  }
  function imageCurve(expression: Expression, row?: number): string {
    if (row !== undefined && result.pointCurves?.has(row)) {
      const value = evaluateInProgram(expression, result, `inversion-domain:${row}`)
      if (value.kind === 'number' && value.lineFallback) {
        // Select the same line that Point used before inverting the domain.
        return `InversionImage(Translate(${original(expression)},(0,0)),${centerName},${radius})`
      }
    }
    if (expression.kind === 'variable') return expression.name
    if (expression.kind === 'index') return `${imageCurve(expression.object)}[${original(expression.index)}]`
    return `InversionImage(${original(expression)},${centerName},${radius})`
  }
  const constrainedInputs = new Set<number>()
  const source: string[] = [], outputs = new Map<number, number>(), inputs = new Map<number, number>()
  const namedInputs = new Map<string, PointInput>(), lineInputs = new Map<number, PointInput>()
  const namedSliders = new Map<string, SliderInput>()
  const lineSliders = new Map<number, SliderInput>()
  const historyRows = new Map<number, number>(), promotedRows = new Map<number, string>()
  function append(text: string) { source.push(text); return source.length }
  function output(text: string, name: string | undefined, sourceRow: number, input?: PointInput) {
    const row = append(text)
    outputs.set(row, sourceRow)
    if (input) { lineInputs.set(row, input); if (name) namedInputs.set(name, input) }
    return row
  }
  const markerRow = output(`${centerName} = Point()`, centerName, centerRow, center.point)
  if (centerOrigin !== undefined) inputs.set(centerOrigin, markerRow)
  const restrictions: typeof lines = []
  for (const line of lines) {
    if (line.row === centerRow || !line.statement || excluded.has(line.row)) continue
    const expression = line.statement.expression, names = [...definedNames(line)]
    const origin = line.name ? roots.get(line.name) : inputLines.has(line.row) ? line.row : undefined
    if (origin !== undefined) {
      if (origin === centerOrigin) continue
      const root = inputLines.get(origin)!
      if (origin !== line.row) {
        if (root.name) output(`${line.name} = ${root.name}`, line.name, line.row)
        continue
      }
      const value = result.lineValues.get(line.row)
      const position = value?.kind === 'point' && invertPoint(value.point, inversion)
      const constrained = expression.kind === 'call' && expression.arguments.length === 1
      const input = position || undefined
      const literal = literalPoint(expression)
      const code = constrained ? `Point(${imageCurve(expression.arguments[0], origin)})` : literal && position ?
        `(${position.x},${position.y})` : 'Point()'
      const row = output(line.name ? `${line.name} = ${code}` : code, line.name, line.row, input)
      inputs.set(origin, row)
      if (constrained) constrainedInputs.add(origin)
      continue
    }
    if (isRestriction(expression)) { restrictions.push(line); continue }
    if (isSlider(expression)) {
      const row = output(line.name ? `${line.name} = ${original(expression)}` : original(expression), line.name, line.row)
      const input = (line.name ? state.namedSliders.get(line.name) : undefined) ?? state.lineSliders.get(line.row)
      if (input) { lineSliders.set(row, input); if (line.name) namedSliders.set(line.name, input) }
      historyRows.set(line.row, row)
      continue
    }
    const refs = names.length ? names.map(name => helpers.get(name)!) : [helper(String(line.row))]
    const row = append(`${refs.join(',')} = ${original(expression)}`)
    historyRows.set(line.row, row)
    if (!names.length) promotedRows.set(line.row, refs[0])
    refs.forEach((ref, index) => {
      const name = names[index]
      const code = `InversionImage(${ref},${centerName},${radius})`
      output(name ? `${name} = ${code}` : code, name, line.row)
    })
  }
  for (const line of restrictions) {
    const expression = line.statement!.expression
    const target = expression.kind === 'call' && expression.arguments[0]
    let code = original(expression)
    if (target && target.kind === 'variable') code = code.replace(references.get(target.name)!, target.name)
    append(code)
  }
  const historyNames = new Map<string, string>()
  for (const [name, ref] of references) {
    if (helpers.has(name) || sliderNames.has(name)) historyNames.set(name, ref)
    else {
      const root = roots.get(name)
      const native = inputLines.get(root!)?.name ?? name
      historyNames.set(name, name === centerName || root === centerOrigin ? centerName :
        `${native}/inverse/point:name:${centerName}:radius:${radius}`)
    }
  }
  const code = source.join('\n')
  return { outputs, inputs, constrainedInputs,
    attributes: invertedAttributes(result, attributes, outputs, code, centerName, starred, fullCircles), document: {
    source: code, named: namedInputs, byLine: lineInputs, namedSliders, lineSliders,
    intersections: remapConstructionHistory(state.intersections, historyNames, historyRows, promotedRows),
  } }
}

export function inversionCenter(result: ProgramResult, name: string, radius: number): Inversion | undefined {
  const value = result.variables.get(name)
  return value?.kind === 'point' ? { center: value.point, power: radius * radius } : undefined
}

export function inversionPositions(result: ProgramResult, inversion: Inversion): Point[] {
  return result.graphs.flatMap(graph => {
    const p = graph.equation.kind === 'point' && invertPoint(graph.equation.point, inversion)
    return p ? [p] : []
  })
}

export function invertedLineDisplay(equation: Equation, extent: ObjectAttributes['lineExtent'], result: ProgramResult): Equation {
  const image = equation.image
  if (!image || image.source.kind !== 'line' || !extent) return equation
  let points = pointsOnLine(result, image.source)
  if (!points.length) points = pointsOnLine(result, equation).flatMap(point => {
    const original = invertPoint(point.point, image.inversion)
    return original ? [{ ...point, point: original }] : []
  })
  const source = lineDisplayGeometry(image.source, extent, points)
  return source.kind === 'line' || source.kind === 'conic' ? invertEquation(source, image.inversion) ?? equation : equation
}

export function invertedAttributes(result: ProgramResult, attributes: ReadonlyMap<number, ObjectAttributes>,
  outputs: ReadonlyMap<number, number>, source: string, centerName: string, starred: boolean, fullCircles: boolean): AttributeSnapshot {
  const named = new Map<string, SavedAttributes>(), byLine = new Map<number, SavedAttributes>()
  const lines = parseProgram(source)
  const visible = new Set(outputs.keys()), hidden = { ...defaultAttributes, hidden: true }
  for (const line of lines) {
    const names = definedNames(line)
    if (!visible.has(line.row)) {
      byLine.set(line.row, hidden); for (const name of names) named.set(name, hidden)
      continue
    }
    const name = names[0], row = outputs.get(line.row)!, style = attributes.get(row)
    if (!style) continue
    const value = name ? result.variables.get(name) : result.lineValues.get(row)
    const marker = name === centerName, edge = result.lineValues.get(row)?.kind === 'polygon' && value?.kind === 'curve'
    const placement = style.labelPlacements?.[`edge:${name}`]
    const saved = { ...style, inversionFullCircles: fullCircles,
      label: marker ? centerName : edge ? undefined : value?.kind === 'point' ? invertedPointLabel(style.label ?? name, starred) : style.label,
      labelPlacements: edge ? placement ? { '': placement } : undefined : style.labelPlacements,
      ...(marker ? { hidden: false, labelVisible: true } : {}),
    }
    byLine.set(line.row, saved); if (name) named.set(name, saved)
  }
  return { named, byLine }
}
