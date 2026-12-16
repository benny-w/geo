/* Promotion never mutates the source value or creates an editable input. */
import { c, div, exp, type Complex } from '../geometry/complex'
import { homogeneous, lift, normalize, projectivePoint, realityTolerance, type ComplexCurve, type ComplexPoint } from '../geometry/projective'
import { parameterizeEquation } from '../geometry/parameterization'
import type { Equation } from '../geometry/types'
import type { Value } from './types'
import { segmentLength } from './values'

export const complexNumber = (value: Complex): Extract<Value, { kind: 'number' }> => ({ kind: 'number', value: value.im === 0 ? value.re : NaN, complex: value })
export function scalar(value: Value): Complex {
  if (value.kind === 'number') return value.complex ?? c(value.value)
  if (value.kind === 'angle' && value.complexClass) throw new Error('An angle class requires an explicit trigonometric operation.')
  if (value.kind === 'curve') {
    const length = segmentLength(value)
    if (length !== undefined) return c(length)
  }
  throw new Error('A scalar is required.')
}
export function cpPoint(value: Value): ComplexPoint {
  if (value.kind !== 'point') throw new Error('A point is required.')
  return lift(value.point)
}
export const cpPointValue = (point: ComplexPoint): Extract<Value, { kind: 'point' }> => ({ kind: 'point', point: projectivePoint(point) })
export function cpCurve(value: Value): ComplexCurve {
  if (value.kind !== 'curve') throw new Error('A curve is required.')
  if (value.projective) return value.projective
  const equation = value.equation
  if (equation.kind === 'line') return { kind: 'line', coefficients: homogeneous(equation.line.a,equation.line.b,-equation.line.c) }
  const q = equation.conic
  return { kind: 'conic', coefficients: [q.a,q.b,q.c,q.d,q.e,q.f].map(v => c(v)) as unknown as Extract<ComplexCurve,{kind:'conic'}>['coefficients'] }
}
export function cpCurveValue(curve: ComplexCurve): Extract<Value, { kind: 'curve' }> {
  const normalized = normalize(curve.coefficients), real = normalized.every(z => Math.abs(z.im) <= realityTolerance)
  let equation: Equation
  if (curve.kind === 'line') {
    const [a,b,d] = normalized.map(z => z.re)
    equation = { kind: 'line', line: { a,b,c:-d } }
  } else {
    const [a,b,c0,d,e,f] = normalized.map(z => z.re)
    equation = { kind: 'conic', conic: { a,b,c:c0,d,e,f } }
  }
  const projective:ComplexCurve=curve.kind==='line'?{kind:'line',coefficients:normalized as unknown as Extract<ComplexCurve,{kind:'line'}>['coefficients']}:
    {kind:'conic',coefficients:normalized as unknown as Extract<ComplexCurve,{kind:'conic'}>['coefficients']}
  return { kind: 'curve', equation, parameterization: real ? parameterizeEquation(equation) : { kind: 'empty' }, projective }
}
export function isComplexDomain(value: Value): boolean {
  switch (value.kind) {
    case 'number': return !!value.complex
    case 'point': return !!value.point.cp
    case 'curve': return !!value.projective
    case 'angle': return !!value.complexClass
    case 'region': return value.points.some(p => !!p.cp)
    case 'polygon': return value.edges.some(isComplexDomain) || isComplexDomain(value.region)
    case 'list': return value.items.some(isComplexDomain)
    case 'trace': return isComplexDomain(value.object)
    default: return false
  }
}
export function promote(value: Value): Value {
  switch (value.kind) {
    case 'number': return value.complex ? value : { ...value, ...complexNumber(c(value.value)),
      ...(value.lineFallback ? { lineFallback: { ...value.lineFallback, projective: cpCurve(value.lineFallback) } } : {}) }
    case 'point': return value.point.cp ? value : cpPointValue(lift(value.point))
    case 'curve': return value.projective ? value : { ...value,projective:cpCurve(value) }
    case 'list': return { kind: 'list', items: value.items.map(promote) }
    case 'region': return { ...value, points: value.points.map(p => projectivePoint(lift(p))) }
    case 'polygon': return { ...value, edges: value.edges.map(v => promote(v) as typeof v), region: promote(value.region) as typeof value.region }
    case 'trace': return { ...value, object: promote(value.object) as typeof value.object }
    case 'angle': return value.complexClass ? value : { ...value,complexClass:exp(c(0,2 * (value.directed?value.sweep:Math.abs(value.sweep)))) }
    default: return value
  }
}
export function realScalar(value: Value): number {
  const z = scalar(value)
  if (z.im!==0) throw new Error('Ordering requires real scalars.')
  return z.re
}
export function coordinate(point: ComplexPoint, name: string): Complex {
  if (name === 'X') return point[0]
  if (name === 'Y') return point[1]
  if (name === 'Z') return point[2]
  if (name === 'x') return div(point[0],point[2])
  if (name === 'y') return div(point[1],point[2])
  throw new Error(`Unknown coordinate '${name}'.`)
}
