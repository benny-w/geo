import { abs, add, c, div, exp, mul, neg, pow, sqrt, sub, type Complex } from '../geometry/complex'
import { affine, cross, homogeneous, lift } from '../geometry/projective'
import type { ConditionResidual } from '../geometry/types'
import type { Value } from './types'
import { complexNumber, cpPointValue, isComplexDomain, realScalar, scalar } from './projective-values'

export function complexResiduals(values: readonly Complex[], scale = 1): ConditionResidual[] {
  return values.flatMap(z => [{ value: z.re / scale, relation: 'equal' as const, normalization: scale },
    { value: z.im / scale, relation: 'equal' as const, normalization: scale }])
}
export function angleClass(value: Value): Complex {
  if (value.kind === 'angle') return value.complexClass ?? exp(c(0,2 * (value.directed?value.sweep:Math.abs(value.sweep))))
  return exp(mul(c(0,Math.PI / 90),scalar(value)))
}
export function angleValue(z: Complex): Extract<Value,{kind:'angle'}> {
  if (!abs(z)) throw new Error('An isotropic direction has no directed angle class.')
  const sweep = ((Math.atan2(z.im,z.re) / 2) % Math.PI + Math.PI) % Math.PI
  return { kind: 'angle', vertex: { x: NaN,y: NaN }, start: 0, sweep, directed: true, complexClass: z }
}
export function projectiveBinary(operator: string, left: Value, right: Value, root:(z:Complex)=>Complex=sqrt): Value | undefined {
  if (!isComplexDomain(left) && !isComplexDomain(right)) return undefined
  if (operator === '&&' || operator === '!=') return undefined
  if (left.kind === 'point' && right.kind === 'point') {
    const p = lift(left.point), q = lift(right.point)
    if (operator === '==') return { kind: 'condition', residuals: complexResiduals(cross(p,q)) }
    if (operator === '+' || operator === '-') {
      const a = affine(p), b = affine(q), operation = operator === '+' ? add : sub
      return cpPointValue(homogeneous(operation(a[0],b[0]),operation(a[1],b[1])))
    }
    throw new Error('Point arithmetic requires affine addition or scalar multiplication.')
  }
  if (left.kind === 'point' || right.kind === 'point') {
    if (operator === '*' && right.kind === 'point') return projectiveBinary(operator,right,left)
    if (left.kind !== 'point' || !['*','/'].includes(operator)) throw new Error('Point arithmetic requires a scalar factor.')
    const p = affine(lift(left.point)), z = scalar(right), operation = operator === '*' ? mul : div
    return cpPointValue(homogeneous(operation(p[0],z),operation(p[1],z)))
  }
  if ((left.kind === 'angle' || right.kind === 'angle') && ['+','-','=='].includes(operator)) {
    const a = angleClass(left), b = angleClass(right)
    if (operator === '==') return { kind: 'condition', residuals: complexResiduals([sub(a,b)],Math.max(1,abs(a),abs(b))) }
    return angleValue(operator === '+' ? mul(a,b) : div(a,b))
  }
  if((left.kind==='angle'||right.kind==='angle')&&['*','/'].includes(operator)) {
    const angle=left.kind==='angle'?left:right,other=left.kind==='angle'?right:left
    if(other.kind==='angle'||operator==='/'&&left.kind!=='angle')throw new Error('Angle arithmetic requires a scalar factor.')
    const factor=operator==='/'?1/realScalar(other):realScalar(other)
    if(Number.isSafeInteger(factor))return angleValue(pow(angleClass(angle),factor))
    if(Number.isSafeInteger(2*factor))return angleValue(root(pow(angleClass(angle),2*factor)))
    throw new Error('Angle classes support integer and half-integer factors.')
  }
  const a = scalar(left), b = scalar(right)
  if (operator === '==') return { kind: 'condition', residuals: complexResiduals([sub(a,b)],Math.max(1,abs(a),abs(b))) }
  if (['<','<=','>','>='].includes(operator)) {
    const x = realScalar(left), y = realScalar(right), scale = Math.max(1,Math.abs(x),Math.abs(y))
    return { kind: 'condition', residuals: [{ value: (operator.startsWith('>') ? y - x : x - y) / scale, relation: 'lessEqual', normalization: scale }] }
  }
  const operations: Record<string,(a: Complex,b: Complex) => Complex> = { '+':add,'-':sub,'*':mul,'/':div,'^':pow }
  const operation = operations[operator]
  if (!operation) throw new Error(`Unknown complex operator '${operator}'.`)
  return complexNumber(operation(a,b))
}
export function projectiveUnary(operator: string, value: Value): Value | undefined {
  if (!isComplexDomain(value) || operator === '!') return undefined
  if (value.kind === 'point') {
    const p = affine(lift(value.point))
    return cpPointValue(homogeneous(operator === '-' ? neg(p[0]) : p[0],operator === '-' ? neg(p[1]) : p[1]))
  }
  if (value.kind === 'angle') return operator === '-' ? angleValue(div(1,angleClass(value))) : value
  return complexNumber(operator === '-' ? neg(scalar(value)) : scalar(value))
}
