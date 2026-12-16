/* Compile the evaluated construction in source order, retaining its editable inputs. */
import { conditionsHold } from '../../geometry/conditions'
import { parameterAt } from '../../geometry/parameterization'
import type { Geometry } from '../../geometry/types'
import { distanceNamePairs, pointPairArgument } from '../../language/distance-shorthand'
import { isEditablePoint, isStoredPoint } from '../../language/editable-points'
import { canonicalFunction } from '../../language/preferences'
import { parseGraphExpression, type Expression } from '../../language/parser'
import { definedNames, evaluateInProgram, isSlider, type ProgramLine } from '../../language/program'
import type { ProgramResult, Value } from '../../language/types'
import { numberValue } from '../../language/values'
import { symbolicCall } from './symbolic-calls'
import { centerHelpers } from './symbolic-centers'
import { constructionHelpers } from './symbolic-construction-helpers'
import { graphCoefficients } from './symbolic-graph'
import { createSymbolicHelpers } from './symbolic-helpers'
import { array, asyType, call, coordinate, numeric, real, scalar, type SymbolicValue } from './symbolic-values'

export interface SymbolicGeometry {
  kind: 'point' | 'line' | 'conic' | 'region' | 'angle'
  expression: string
  circle?: true
}

export function compileSymbolic(lines: readonly ProgramLine[], program: ProgramResult, unique: (name: string) => string) {
  const inputs: string[] = [], definitions: string[] = []
  const names = new Map<string, SymbolicValue>(), rows = new Map<number, SymbolicValue>()
  const curveHelpers = createSymbolicHelpers(unique)
  const helperNames = new Map<string, string>(), helpers: string[] = []
  const customHelpers = { ...constructionHelpers, ...centerHelpers }
  function require(helper: string): string {
    const writer = customHelpers[helper]
    if (!writer) return curveHelpers.require(helper)
    const existing = helperNames.get(helper)
    if (existing) return existing
    const name = unique(helper)
    helperNames.set(helper, name)
    helpers.push(writer(name, require))
    return name
  }
  const h = (helper: string, ...args: string[]) => call(require(helper), ...args)
  let usesSnapshot = false

  function read(expression: Expression, key: string): Value {
    if (expression.kind === 'variable' && expression.name === 'i' && !program.variables.has('i')) {
      return { kind: 'number', value: 0, complex: { re: 0, im: 1 } }
    }
    return evaluateInProgram(expression, program, key)
  }
  function evaluated(value: Value): SymbolicValue {
    usesSnapshot = true
    const type = asyType(value, require)
    if (!type && value.kind !== 'list') throw new Error('This value has no finite real Asymptote representation.')
    const entry = (expression: string, items?: readonly SymbolicValue[]) => ({ value, expression, ...(items ? { items } : {}) })
    switch (value.kind) {
      case 'point': return entry(coordinate(value.point))
      case 'number': return entry(value.complex?.im ? coordinate({ x: value.complex.re, y: value.complex.im }) : real(value.value))
      case 'condition': return entry(String(conditionsHold(value.residuals)))
      case 'trace': return { ...evaluated(value.object), value }
      case 'curve': {
        const frame = value.parameterization, equation = value.equation
        if (equation.kind === 'line' && frame.kind === 'line') return entry(h('geoLine', coordinate(frame.origin), coordinate(frame.direction),
          frame.segment ? '1' : frame.ray ? '2' : '0'))
        if (equation.kind === 'conic' && equation.arc) {
          const arc = equation.arc
          const at = (t: number) => coordinate({ x: arc.center.x+arc.radius*Math.cos(t), y: arc.center.y+arc.radius*Math.sin(t) })
          return entry(h('geoArc', at(arc.start), at(arc.start+arc.sweep/2), at(arc.start+arc.sweep), '0'))
        }
        const q = equation.kind === 'conic' ? Object.values(equation.conic) : [0,0,0,equation.line.a,equation.line.b,-equation.line.c]
        return entry(h('geoImplicit', array('real', q.map(real))))
      }
      case 'angle': {
        if (![value.vertex.x, value.vertex.y, value.start, value.sweep].every(Number.isFinite)) throw new Error('An angle class has no display vertex.')
        return entry(h('geoAngle', coordinate(value.vertex), `expi(${real(value.start)})`,
          `expi(${real(value.start+value.sweep)})`, String(!!value.directed)))
      }
      case 'polygon':
      case 'region': return entry(array('pair', (value.kind === 'polygon' ? value.region.points : value.points).map(coordinate)))
      case 'list': {
        const items = value.items.map(evaluated)
        return entry(type ? array(type.slice(0,-2), items.map(item => item.expression)) : '', items)
      }
    }
  }
  function pair(first: SymbolicValue, second: SymbolicValue, value: Value): SymbolicValue {
    const difference = `(${second.expression}-${first.expression})`
    const line = () => h('geoLine', first.expression, difference)
    if (value.kind === 'curve') return { value, expression: line() }
    if (value.kind === 'number' && value.complex?.im) return evaluated(value)
    return { value, expression: call('length', difference),
      ...(value.kind === 'number' && value.lineFallback ? { lineFallback: line } : {}) }
  }
  function argumentAt(argument: SymbolicValue, name: string, index: number, arity: number): SymbolicValue {
    const value = pointPairArgument(argument.value, name, index, arity)
    if (value === argument.value) return argument
    return argument.lineFallback ? { value, expression: argument.lineFallback() } : evaluated(value)
  }
  function expressionAt(expression: Expression, key: string, actual?: Value): SymbolicValue {
    if (expression.kind === 'variable') {
      const known = names.get(expression.name)
      if (known) return known
    }
    const value = actual ?? read(expression, key)
    const entry = (expression: string, items?: readonly SymbolicValue[]) => ({ value, expression, ...(items ? { items } : {}) })
    const translate = (e: Expression, part: string) => expressionAt(e, `${key}/${part}`)
    if (value.kind === 'point' && !asyType(value, require)) throw new Error('The point has no finite real coordinates.')
    if (value.kind === 'curve' && value.projective?.coefficients.some(z => Math.abs(z.im) > 1e-10)) {
      throw new Error('The curve has nonreal coefficients.')
    }
    switch (expression.kind) {
      case 'number': return entry(real(expression.value))
      case 'variable': {
        if (expression.name === 'i' && !program.variables.has('i')) return entry('(0,1)')
        for (const [a, b] of distanceNamePairs(expression.name)) {
          const first = names.get(a), second = names.get(b)
          if (first?.value.kind === 'point' && second?.value.kind === 'point') return pair(first,second,value)
        }
        break
      }
      case 'point': return entry(`(${numeric(translate(expression.x,'x'),require)}, ${numeric(translate(expression.y,'y'),require)})`)
      case 'member': {
        const object = translate(expression.object, 'object')
        const field = expression.name === 're' ? 'x' : expression.name === 'im' ? 'y' : expression.name
        if (object.value.kind === 'number' && !object.value.complex?.im) return entry(field === 'x' ? object.expression : '0.0')
        if (field === 'x' || field === 'y') return entry(`(${object.expression}).${field}`)
        break
      }
      case 'unary': {
        const operand = translate(expression.operand,'operand')
        if (operand.value.kind === 'point' || value.kind === 'condition') return entry(`(${expression.operator}${operand.expression})`)
        return entry(`(${expression.operator}${numeric(operand,require)})`)
      }
      case 'binary': {
        const left = translate(expression.left,'left'), right = translate(expression.right,'right')
        if (expression.implicit && left.value.kind === 'point' && right.value.kind === 'point') return pair(left,right,value)
        if (value.kind === 'angle') break
        if (value.kind === 'point' && [left, right].some(item => item.value.kind === 'number' && item.value.complex?.im)) break
        const term = (item: SymbolicValue) => item.value.kind === 'point' ? item.expression : numeric(item,require)
        const a = term(left), b = term(right)
        const operation = expression.operator === '^' ? `(${a}^${b})` : `(${a} ${expression.operator} ${b})`
        const complex = [left,right].some(item => item.value.kind === 'number' && item.value.complex?.im)
        return entry(value.kind === 'number' && !value.complex?.im && complex ? `${operation}.x` : operation)
      }
      case 'index': {
        const object = translate(expression.object, 'object'), index = translate(expression.index,'index')
        const i = numberValue(index.value)?.value ?? -1
        const indexSource = `(int)(${numeric(index,require)})`
        if (object.value.kind === 'polygon') return entry(value.kind === 'region' ? object.expression : h('geoSide',object.expression,indexSource))
        if (object.items && !object.expression) return object.items[i] ?? evaluated(value)
        const alternatives = object.items?.map(item => item.lineFallback)
        const lineFallback = alternatives?.every(line => line !== undefined) ?
          () => `(${array(require('GeoCurve'), alternatives.map(line => line()))})[${indexSource}]` : alternatives?.[i]
        return { ...entry(`(${object.expression})[${indexSource}]`), ...(lineFallback ? { lineFallback } : {}) }
      }
      case 'list': {
        const items = expression.items.map((item, i) => translate(item,`item${i}`))
        const type = asyType(value, require)
        return entry(type ? array(type.slice(0,-2),items.map(item => item.expression)) : '', items)
      }
      case 'call': {
        if (expression.name === 'Graph') {
          const equation = expression.graphExpression ?? (expression.arguments[0]?.kind === 'string' ?
            parseGraphExpression(expression.arguments[0].value) : undefined)
          if (!equation) break
          const coefficients = graphCoefficients(equation, node => numeric(translate(node,'coordinate'), require),
            node => numberValue(read(node,`${key}/coordinate`))?.value)
          return entry(h('geoImplicit', coefficients))
        }
        // The already-evaluated point pins the intersection's branch even when
        // its selection used a filter or a tracked index.
        const arguments_ = expression.name === 'Intersect' ? expression.arguments.slice(0,3) : expression.arguments
        const args = arguments_.map((argument, i) => argumentAt(translate(argument,`arg${i}`), expression.name, i, expression.arguments.length))
        const code = symbolicCall(expression.name,args,value,require)
        if (code !== undefined) {
          const name = canonicalFunction(expression.name)
          const circular = value.kind === 'curve' && value.equation.kind === 'conic' && !value.equation.arc && (
            name === 'Circle' && args.length === 2 || ['Incircle','Excircle','Apollonius'].includes(name) ||
            ['Rotate','Translate','Trace','CP'].includes(name) && args[0]?.circle ||
            name === 'Reflect' && args[0]?.circle && (args[1].value.kind === 'point' ||
              args[1].value.kind === 'curve' && args[1].value.equation.kind === 'line'))
          return { ...entry(code), ...(circular ? { circle:true as const } : {}) }
        }
        break
      }
    }
    return evaluated(value)
  }

  function editable(expression: Expression, row: number, name: string, value: Value, key: string): SymbolicValue | undefined {
    if (value.kind === 'number' && isSlider(expression)) {
      if (value.complex?.im) throw new Error('Nonreal slider.')
      inputs.push(`real ${name} = ${scalar(value.value)};`)
      return { value, expression: name }
    }
    if (value.kind !== 'point' || !isEditablePoint(expression) || !asyType(value, require)) return
    const curve = program.pointCurves?.get(row)
    if (!curve || !isStoredPoint(expression) || expression.kind !== 'call') {
      inputs.push(`pair ${name} = ${coordinate(value.point)};`)
      return { value, expression: name }
    }
    const domain = argumentAt(expressionAt(expression.arguments[0],`${key}/arg0`), 'Point', 0, 1)
    const frame = curve.parameterization
    if (frame.kind === 'empty') return
    const parameter = program.pointInputs.get(row)?.parameters?.find(p => p.kind === frame.kind) ?? parameterAt(frame,value.point)
    const t = unique(`${name}_t`)
    inputs.push(`real ${t} = ${scalar(parameter.value)};`)
    let branch: string | undefined
    if ('branch' in parameter) {
      branch = unique(`${name}_branch`)
      inputs.push(`real ${branch} = ${parameter.branch};`)
    }
    return { value, expression: h('geoPointAt', domain.expression,t,...(branch ? [branch] : [])) }
  }

  for (const line of lines) {
    const expression = line.statement?.expression, value = program.lineValues.get(line.row)
    if (!expression || !value) continue
    const rowName = line.name ?? line.names?.at(-1) ?? (value.kind === 'point' ? `P${line.row+1}` : `row${line.row+1}`)
    const name = unique(rowName), aliases = definedNames(line)
    const key = aliases.length ? `name:${aliases.join(',')}` : `row:${line.row}`
    usesSnapshot = false
    let translated: SymbolicValue
    try {
      try { translated = editable(expression,line.row,name,value,key) ?? expressionAt(expression,key,value) }
      catch { translated = evaluated(value) }
    } catch { continue }
    const type = asyType(value,require)
    if (type && translated.expression !== name) {
      definitions.push(`${type} ${name} = ${translated.expression};${usesSnapshot ? ' // Includes evaluated snapshot values.' : ''}`)
      translated = { ...translated, value, expression: name }
    }
    rows.set(line.row,translated)
    if (line.name) names.set(line.name,translated)
    if (value.kind === 'polygon' && line.names) {
      value.edges.forEach((edge, i) => {
        const original = line.names![i], name = unique(original)
        definitions.push(`${require('GeoCurve')} ${name} = ${h('geoSide',translated.expression,String(i))};`)
        names.set(original, { value: edge, expression: name })
      })
      const regionName = line.names.at(-1)!
      names.set(regionName, { value: value.region, expression: translated.expression })
    }
  }

  function geometry(row: number | undefined, name?: string, labelKey?: string, sourceEquation?: Geometry): SymbolicGeometry | undefined {
    const rowValue = row === undefined ? undefined : rows.get(row)
    const reference = rowValue ?? (name ? names.get(name) : undefined)
    if (!reference) return
    const { expression } = reference
    let { value } = reference
    if (value.kind === 'trace') value = value.object
    if (value.kind === 'polygon') {
      if (labelKey?.startsWith('edge:') || sourceEquation?.kind === 'line') {
        const byName = name && names.get(name)
        if (byName && byName.value.kind === 'curve') return { kind:'line', expression: byName.expression }
        const i = value.edges.findIndex(edge => edge.equation === sourceEquation)
        if (i < 0) return
        return { kind: 'line', expression: h('geoSide',expression,String(i)) }
      }
      return { kind:'region', expression }
    }
    if (value.kind === 'curve') return { kind: value.equation.kind, expression, ...(reference.circle ? { circle:true as const } : {}) }
    if (value.kind === 'point' || value.kind === 'region' || value.kind === 'angle') return { kind:value.kind, expression }
  }

  return { inputs, definitions, require, geometry, helpers: () => [...curveHelpers.definitions(), ...helpers] }
}
