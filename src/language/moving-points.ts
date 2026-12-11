/* Structural projective degree bounds for one moving point; no sampling or document edits. */
import type { Equation } from '../geometry/types'
import { getDependentRows, referencedNames } from './dependencies'
import type { Expression } from './parser'
import { definedNames, parseProgram, type ProgramLine } from './program'
import { restrictedPointOrigins } from './restrictions'
import { expressionSource } from './source'
import type { ProgramResult, Value } from './types'
import { abs, c } from '../geometry/complex'
import { conicDeterminant } from '../geometry/projective-constructions'

export interface MovingPointDriver {
  row: number; name?: string; label: string; pathLabel: string; baseDegree: 1 | 2
}
export interface MovingPointEntry {
  row: number; name?: string; kind: string
  status: 'exact' | 'bound' | 'unsupported'; degree?: number; reason?: string
}
export interface MovingPointsAnalysis { driver: MovingPointDriver; entries: MovingPointEntry[] }

type Kind = 'point' | 'line' | 'conic' | 'number' | 'list' | 'other'
interface Node {
  kind: Kind; degree?: number; reason?: string; exact?: boolean; value?: Value
  rational?: { numerator: number; denominator: number }
  items?: Node[]; driver?: true; foot?: { line: Node }
}
const unsupported = (reason: string): Node => ({ kind: 'other', reason })
function bound(kind: Kind, degree: number): Node {
  return Number.isSafeInteger(degree) && degree <= 1_000_000 ? { kind, degree, exact: degree === 0 } :
    unsupported('The degree bound exceeds the analysis limit.')
}
function fixed(value?: Value): Node {
  if (!value) return bound('other', 0)
  if (value.kind === 'trace') return fixed(value.object)
  if (value.kind === 'list') return { ...bound('list', 0), items: value.items.map(fixed), value }
  const kind = value.kind === 'curve' ? value.equation.kind :
    value.kind === 'point' || value.kind === 'number' ? value.kind : 'other'
  return { ...bound(kind, 0), value, ...(kind === 'number' ? { rational: { numerator: 0, denominator: 0 } } : {}) }
}
function restrictionRows(lines: ProgramLine[], result: ProgramResult): Set<number> {
  const roots = new Set([...result.restrictedPoints, ...restrictedPointOrigins(lines, result).values()])
  return new Set([...roots, ...getDependentRows(result.dependencyGraph, roots)])
}
function drivers(lines: ProgramLine[], result: ProgramResult): MovingPointDriver[] {
  const restricted = restrictionRows(lines, result)
  return lines.flatMap(line => {
    const call = line.statement?.expression, curve = result.pointCurves?.get(line.row)
    if (call?.kind !== 'call' || call.name !== 'Point' || call.arguments.length !== 1 ||
      !curve || restricted.has(line.row) || result.editablePoints.get(line.row) !== line.row ||
      result.lineValues.get(line.row)?.kind !== 'point') return []
    const baseDegree = curve.projective ? curve.projective.kind==='line'?1:abs(conicDeterminant(curve.projective))>1e-12?2:undefined : curve.parameterization.kind === 'line' ? 1 :
      curve.parameterization.kind === 'conic' && curve.parameterization.l !== 0 ? 2 : undefined
    if (!baseDegree) return []
    return [{ row: line.row, name: line.name, label: line.name ?? `Row ${line.row}`,
      pathLabel: expressionSource(call.arguments[0]!), baseDegree }]
  })
}
export function getMovingPointDrivers(program: string | ProgramLine[], result: ProgramResult): MovingPointDriver[] {
  return drivers(typeof program === 'string' ? parseProgram(program, true) : program, result)
}

/** Degrees are upper bounds for reduced homogeneous coordinates, except fixed inputs and the driver. */
export function analyzeMovingPoints(program: string | ProgramLine[], result: ProgramResult, driverRow: number, degree: number): MovingPointsAnalysis {
  const lines = typeof program === 'string' ? parseProgram(program, true) : program
  const driver = drivers(lines, result).find(item => item.row === driverRow)
  if (!driver) throw new Error('Choose a point on a fixed line or nondegenerate conic without restrictions.')
  if (!Number.isSafeInteger(degree) || degree <= 0 || degree > 10_000 || degree % driver.baseDegree !== 0) {
    throw new Error(driver.baseDegree === 2 ? 'Enter a positive even animation degree, at most 10000.' :
      'Enter a positive integer animation degree, at most 10000.')
  }
  const baseDegree = driver.baseDegree
  const restricted = restrictionRows(lines, result)
  const dynamic = new Set([driverRow, ...getDependentRows(result.dependencyGraph, [driverRow]), ...restricted])
  const path = result.pointCurves!.get(driverRow)!, names = new Map<string, Node>(), entries: MovingPointEntry[] = []
  const movingNames = new Set(lines.flatMap(line => dynamic.has(line.row) ? [...definedNames(line)] : []))
  const hasMovingSource = (node: Expression) => [...referencedNames(node)].some(name => movingNames.has(name))
  const knownFixedPoints: Value[] = [...result.lineValues].flatMap(([row, value]) =>
    !dynamic.has(row) && value.kind === 'point' ? [value] : [])
  const on = (point: Value, equation: Equation) => point.kind === 'point' && result.isPointOnCurve(point, equation)
  const curve = (node: Node) => node.value?.kind === 'curve' ? node.value : undefined
  const pointOnPath = (node: Node) => node.degree === 0 && node.value?.kind === 'point' && on(node.value, path.equation)
  const scalar = (node: Node) => node.rational ?? (node.degree === 0 ? { numerator: 0, denominator: 0 } : undefined)
  function numeric(numerator: number, denominator: number): Node {
    return { ...bound('number', Math.max(numerator, denominator)), rational: { numerator, denominator } }
  }
  function inherited(nodes: Node[]): Node | undefined {
    return nodes.find(node => node.degree === undefined)
  }
  function join(a: Node, b: Node): Node {
    if (a.kind !== 'point' || b.kind !== 'point') return unsupported('This line form is not supported.')
    let total = a.degree! + b.degree!
    if (a.driver && pointOnPath(b) || b.driver && pointOnPath(a)) total = baseDegree === 1 ? 0 : degree / 2
    const first = a.foot && curve(a.foot.line), second = b.foot && curve(b.foot.line)
    if (first && second && first.equation !== second.equation && knownFixedPoints.some(point =>
      on(point, path.equation) && on(point, first.equation) && on(point, second.equation))) {
      total = Math.min(total, 2 * degree - degree / baseDegree)
    }
    return bound('line', total)
  }
  function expression(node: Expression): Node {
    switch (node.kind) {
      case 'number': return { ...numeric(0, 0), value: { kind: 'number', value: node.value } }
      case 'string': return bound('other', 0)
      case 'variable': return names.get(node.name) ?? (result.variables.has(node.name) ? fixed(result.variables.get(node.name)) :
        node.name==='i'&&!result.dependencyGraph.definitions.has('i')?fixed({kind:'number',value:NaN,complex:c(0,1)}):unsupported('The referenced value is unavailable.'))
      case 'unary': {
        const operand = expression(node.operand)
        if (node.operator !== '+' && node.operator !== '-') return unsupported('Logical operations have no projective degree.')
        if (node.operator === '+') return operand
        if (operand.degree === undefined) return operand
        return operand.kind === 'number' && operand.degree === 0 && operand.value?.kind === 'number' ?
          { ...operand, value: { kind: 'number', value: -operand.value.value } } :
          { ...bound(operand.kind, operand.degree), rational: operand.rational }
      }
      case 'point': {
        const x = expression(node.x), y = expression(node.y), failure = inherited([x, y])
        if (failure) return failure
        const a = scalar(x), b = scalar(y)
        return a && b ? bound('point', Math.max(a.numerator + b.denominator, b.numerator + a.denominator, a.denominator + b.denominator)) :
          unsupported('Point coordinates must be rational functions of the animation parameter.')
      }
      case 'binary': {
        const a = expression(node.left), b = expression(node.right), failure = inherited([a, b])
        if (failure) return failure
        if ((node.operator === '+' || node.operator === '-') && a.kind === 'point' && b.kind === 'point') return bound('point', a.degree! + b.degree!)
        if ((node.operator === '*' || node.operator === '/') && a.kind === 'point' && b.kind === 'number' ||
          node.operator === '*' && a.kind === 'number' && b.kind === 'point') return bound('point', a.degree! + b.degree!)
        const x = scalar(a), y = scalar(b)
        if (!x || !y || a.kind !== 'number' || b.kind !== 'number') return unsupported('Only rational numeric arithmetic is supported.')
        if (node.operator === '+' || node.operator === '-') return numeric(Math.max(x.numerator + y.denominator, y.numerator + x.denominator), x.denominator + y.denominator)
        if (node.operator === '*') return numeric(x.numerator + y.numerator, x.denominator + y.denominator)
        if (node.operator === '/') return numeric(x.numerator + y.denominator, x.denominator + y.numerator)
        const power = b.degree === 0 && b.value?.kind === 'number' ? b.value.value : undefined
        if (node.operator === '^' && power !== undefined && Number.isSafeInteger(power)) return power >= 0 ?
          numeric(x.numerator * power, x.denominator * power) : numeric(-x.denominator * power, -x.numerator * power)
        return unsupported('Variable powers and conditions have no supported rational degree.')
      }
      case 'member': {
        const object = expression(node.object)
        if (object.degree === undefined) return object
        return object.kind === 'point' && ['x', 'y','X','Y','Z'].includes(node.name) ? numeric(object.degree, object.degree) :
          unsupported('This member has no supported degree rule.')
      }
      case 'list': {
        const items = node.items.map(expression), failure = inherited(items)
        return { ...(failure ?? bound('list', Math.max(0, ...items.map(item => item.degree!)))), kind: 'list', items }
      }
      case 'index': {
        const object = expression(node.object), index = expression(node.index)
        const offset = index.degree === 0 && index.value?.kind === 'number' ? index.value.value : undefined
        return offset !== undefined && Number.isInteger(offset) && object.items?.[offset] ? object.items[offset]! :
          object.degree === undefined ? object : unsupported('Use a fixed integer list index for degree analysis.')
      }
      case 'call': return call(node)
    }
  }
  function call(node: Extract<Expression, { kind: 'call' }>): Node {
    if (node.name === 'Graph') return hasMovingSource(node) ? unsupported('Moving graph coefficients have no supported degree rule.') : bound('other', 0)
    const args = node.arguments.map(expression), failure = inherited(args)
    if (failure) return failure
    const [a, b, c] = args, d = args.map(arg => arg.degree!), sum = d.reduce((x, y) => x + y, 0)
    const output = (kind: Kind, value = sum) => bound(kind, value)
    if (node.name === 'Trace') return a ?? unsupported('The trace has no object.')
    if(node.name==='CP') {
      if(args.length===1)return a!
      if(args.length===0)return output('point',0)
      return output('point',sum)
    }
    if(node.name==='Complex')return numeric(sum,sum)
    if(node.name==='DistanceSquared')return numeric(2*sum,2*sum)
    if (node.name === 'Point') return !hasMovingSource(node) ? output('point', 0) : unsupported('A stored point on a moving curve frame has no supported degree rule.')
    if (node.name === 'Line' || node.name === 'Segment' || node.name === 'Ray') {
      return a && b && a.kind === 'point' && b.kind === 'point' ? join(a, b) :
        a?.kind === 'point' && b?.kind === 'line' ? output('line') : unsupported('This line form is not supported.')
    }
    if (node.name === 'ParallelLine' || node.name === 'PerpendicularLine') return output('line')
    if (node.name === 'Foot') {
      const line = args.length === 3 ? join(b!, c!) : b!
      return { ...output('point', d[0]! + 2 * line.degree!),
        ...(a?.driver && line.degree === 0 && line.kind === 'line' ? { foot: { line } } : {}) }
    }
    if (node.name === 'Midpoint') return args.length === 2 ? output('point') : unsupported('Arc midpoints can involve variable radicals.')
    if (node.name === 'PerpendicularBisector') return args.length === 2 ? output('line', 2 * sum) : unsupported('Use two points for bisector degree analysis.')
    if (node.name === 'Intersect' || node.name === 'IntersectList') {
      if (a?.kind !== 'line' || b?.kind !== 'line') return unsupported('General conic intersections may involve radicals; no rational degree is assigned.')
      const item = output('point', d[0]! + d[1]!)
      return node.name === 'IntersectList' ? { ...item, kind: 'list', items: [item] } :
        args.slice(2).every(arg => arg.degree === 0) ? item : unsupported('An intersection selector must remain fixed.')
    }
    if (node.name === 'Polar') {
      return a?.kind === 'point' && b?.kind === 'conic' ? output('line') :
        a?.kind === 'line' && b?.kind === 'conic' ? output('point', d[0]! + 2 * d[1]!) : unsupported('This polarity form is not supported.')
    }
    if (node.name === 'Tangent' || node.name === 'TangentList') {
      if (a?.kind === 'point' && b?.degree === 0 && b.kind === 'conic' &&
        a.driver && curve(b)?.equation === path.equation) {
        const item = output('line', d[0]!)
        return node.name === 'TangentList' ? { ...item, kind: 'list', items: [item] } : item
      }
      return unsupported('General tangents can involve radicals; no rational degree is assigned.')
    }
    if (node.name === 'Circle' || node.name === 'Circumcircle' || node.name === 'Conic') return output('conic', 2 * sum)
    if (node.name === 'Center' && a?.kind === 'conic') return output('point', 2 * d[0]!)
    if (node.name === 'Center' && args.length === 1) return unsupported('Segment centers depend on their construction frame.')
    if (node.name === 'Center' && args.length === 2 || node.name === 'Centroid') return output('point')
    if (node.name === 'Circumcenter') return output('point', 2 * sum)
    if (node.name === 'Orthocenter') return output('point', 3 * sum)
    if (node.name === 'RatioPoint' && a?.kind === 'point' && b?.kind === 'point' && c?.kind === 'number') {
      const ratio = scalar(c)!
      return output('point', d[0]! + d[1]! + Math.max(ratio.numerator, ratio.denominator))
    }
    if (node.name === 'Reflect' && b?.degree === 0 && b.kind !== 'conic' || node.name === 'Translate' && b?.degree === 0 ||
      node.name === 'Rotate' && b?.degree === 0 && c?.degree === 0) return { ...output(a!.kind, d[0]!), exact: a?.exact }
    if (node.name === 'sqrt' || node.name === 'abs' || node.name === 'Distance' || node.name === 'Radius' ||
      node.name.includes('Bisector') || node.name.includes('Incenter')) return !hasMovingSource(node) ? output('other', 0) :
        unsupported(`${node.name} can involve variable radicals or branch choices.`)
    if (!hasMovingSource(node)) return output('other', 0)
    return unsupported(`No rational degree rule is available for ${node.name}.`)
  }
  for (const line of lines) {
    if (!line.statement) continue
    let value: Node
    if (restricted.has(line.row)) value = unsupported('Restrict() controls this object or one of its dependencies.')
    else if (line.row === driverRow) value = { ...bound('point', degree), exact: true, driver: true }
    else if (!dynamic.has(line.row)) value = fixed(result.lineValues.get(line.row))
    else value = expression(line.statement.expression)
    const actual = result.lineValues.get(line.row)
    if (actual) value = { ...value, value: actual }
    const definitions = definedNames(line)
    for (const [index, name] of definitions.entries()) names.set(name, definitions.length > 1 ?
      value.items?.[index] ?? (value.degree === 0 ? fixed(result.variables.get(name)) : unsupported('This list output has no supported degree rule.')) : value)
    const outputs = definitions.length > 1 ? definitions.map(name => ({ name, node: names.get(name)! })) : [{ name: line.name, node: value }]
    for (const output of outputs) {
      const actualValue = output.name ? result.variables.get(output.name) : actual
      if (!actualValue || actualValue.kind === 'condition') continue
      const node = actualValue.kind === 'list' || actualValue.kind === 'polygon' || actualValue.kind === 'region' ?
        unsupported('This collection has no single projective degree; inspect its points or curves separately.') : output.node
      entries.push({ row: line.row, name: output.name,
        kind: actualValue.kind === 'curve' ? actualValue.equation.kind : actualValue.kind,
        status: node.degree === undefined ? 'unsupported' : node.exact ? 'exact' : 'bound',
        ...(node.degree !== undefined ? { degree: node.degree } : { reason: node.reason }) })
    }
  }
  return { driver, entries }
}
