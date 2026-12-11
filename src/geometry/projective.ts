/* Complex homogeneous geometry, independent of language and presentation. */
import { abs, add, c, complex, div, mul, neg, sub, sum, type Complex, type Scalar } from './complex'
import type { Point } from './types'

export type ComplexPoint = readonly [Complex, Complex, Complex]
export const realityTolerance=64*Number.EPSILON
export type ComplexCurve = { kind: 'line'; coefficients: ComplexPoint } |
  { kind: 'conic'; coefficients: readonly [Complex, Complex, Complex, Complex, Complex, Complex] }

export function normalize(values: readonly Scalar[]): Complex[] {
  const scale = Math.max(...values.map(abs))
  if (!scale) throw new Error('Undefined homogeneous coordinates [0:0:0].')
  const scaled = values.map(z => div(z, scale))
  const pivot = scaled.reduce((best, z) => abs(z) > abs(best) ? z : best)
  return scaled.map(z => div(z, pivot))
}
export const homogeneous = (x: Scalar, y: Scalar, z: Scalar = 1): ComplexPoint => normalize([x, y, z]) as unknown as ComplexPoint
export const cross = (a: ComplexPoint, b: ComplexPoint): ComplexPoint => [
  sub(mul(a[1], b[2]), mul(a[2], b[1])), sub(mul(a[2], b[0]), mul(a[0], b[2])), sub(mul(a[0], b[1]), mul(a[1], b[0])),
]
export const dot = (a: readonly Scalar[], b: readonly Scalar[]): Complex => sum(a.map((z, i) => mul(z, b[i])))
export const lift = (point: Point): ComplexPoint => point.cp ?? homogeneous(point.x, point.y)
export function affine(point: ComplexPoint): readonly [Complex, Complex] {
  if (!abs(point[2])) throw new Error('Affine operation is undefined at infinity.')
  return [div(point[0], point[2]), div(point[1], point[2])]
}
export function realCoordinates(point: ComplexPoint): readonly [number, number, number] | undefined {
  const p = normalize(point)
  if (p.some(z => Math.abs(z.im) > realityTolerance)) return undefined
  return p.map(z => z.re) as unknown as readonly [number, number, number]
}
export function projectivePoint(point: ComplexPoint): Point {
  const cp = homogeneous(...point), real = realAffinePoint(cp)
  return { x: real?.x??0,y:real?.y??0,cp }
}
export function realAffinePoint(point:ComplexPoint):Point|undefined {
  const real=realCoordinates(point)
  if(!real||real[2]===0)return
  const x=real[0]/real[2],y=real[1]/real[2]
  return Number.isFinite(x)&&Number.isFinite(y)?{x,y}:undefined
}
export function pointClass(point: ComplexPoint): 'finite' | 'infinite' | 'nonreal' {
  const real = realCoordinates(point)
  return !real ? 'nonreal' : real[2] === 0 ? 'infinite' : 'finite'
}
export function projectiveDistance(a: ComplexPoint, b: ComplexPoint): number {
  const p = normalize(a), q = normalize(b)
  const wedge = cross(p as unknown as ComplexPoint, q as unknown as ComplexPoint)
  return Math.sqrt(sum(wedge.map(z => abs(z) ** 2)).re / (dot(p.map(abs), p.map(abs)).re * dot(q.map(abs), q.map(abs)).re))
}
export function lineThrough(a: ComplexPoint, b: ComplexPoint): ComplexCurve {
  return { kind: 'line', coefficients: homogeneous(...cross(a, b)) }
}
export function meet(a: ComplexPoint, b: ComplexPoint): ComplexPoint { return homogeneous(...cross(a, b)) }
export function distanceSquared(a: ComplexPoint, b: ComplexPoint): Complex {
  const p = affine(a), q = affine(b), x = sub(p[0], q[0]), y = sub(p[1], q[1])
  return add(mul(x, x), mul(y, y))
}
export function evaluateConic(coefficients: readonly Complex[], p: ComplexPoint): Complex {
  const [a,b,c0,d,e,f] = coefficients, [x,y,z] = p
  return sum([mul(a,mul(x,x)), mul(b,mul(x,y)), mul(c0,mul(y,y)), mul(d,mul(x,z)), mul(e,mul(y,z)), mul(f,mul(z,z))])
}
export function polar(coefficients: readonly Complex[], p: ComplexPoint): ComplexPoint {
  const [a,b,c0,d,e,f] = coefficients, [x,y,z] = p
  return homogeneous(sum([mul(2,mul(a,x)),mul(b,y),mul(d,z)]), sum([mul(b,x),mul(2,mul(c0,y)),mul(e,z)]), sum([mul(d,x),mul(e,y),mul(2,mul(f,z))]))
}
export function circle(center: ComplexPoint, radiusSquared: Scalar): ComplexCurve {
  const [x,y] = affine(center)
  return { kind: 'conic', coefficients: [c(1),c(0),c(1),mul(-2,x),mul(-2,y), sub(add(mul(x,x),mul(y,y)),complex(radiusSquared))] }
}
export const infinityLine: ComplexPoint = [c(0),c(0),c(1)]
export const circularPoints: readonly ComplexPoint[] = [homogeneous(1,c(0,1),0), homogeneous(1,c(0,-1),0)]
export const negatePoint = (p: ComplexPoint): ComplexPoint => homogeneous(neg(p[0]),neg(p[1]),p[2])
