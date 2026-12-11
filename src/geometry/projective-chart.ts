/* Four real coordinates in a normalized tangent chart of CP². The exponential
 * map crosses affine infinity at a finite parameter; every solve recenters its
 * chart. Hermitian products belong only to this numerical chart, not geometry. */
import { abs, add, c, div, mul, sub, sum, type Complex } from './complex'
import { homogeneous, lift, projectivePoint, type ComplexPoint } from './projective'
import type { Point, PointInput } from './types'

export interface ProjectiveChart { origin: ComplexPoint; basis: readonly ComplexPoint[]; values: readonly number[] }
const inner = (a: readonly Complex[], b: readonly Complex[]) => sum(a.map((z,i) => mul(c(z.re,-z.im),b[i])))
const unit = (p: readonly Complex[]) => { const n = Math.hypot(...p.map(abs)); return p.map(z => div(z,n)) as unknown as ComplexPoint }
export function projectiveChart(point: Point): ProjectiveChart {
  const origin = unit(lift(point)), basis: ComplexPoint[] = []
  const indices = [0,1,2].sort((a,b) => abs(origin[a]) - abs(origin[b]))
  for (const i of indices) {
    let v = [c(0),c(0),c(0)]; v[i] = c(1)
    for (const u of [origin,...basis]) { const z = inner(u,v); v = v.map((w,j) => sub(w,mul(z,u[j]))) }
    if (Math.hypot(...v.map(abs)) > 1e-10) basis.push(unit(v))
    if (basis.length === 2) break
  }
  return {origin,basis,values:[0,0,0,0]}
}
export function chartCoordinates(point: Point, chart: ProjectiveChart): number[] {
  let p = unit(lift(point)), phase = inner(chart.origin,p)
  if (abs(phase)) p = p.map(z => div(mul(z,abs(phase)),phase)) as unknown as ComplexPoint
  const r = Math.acos(Math.min(1,abs(phase))), scale = Math.sin(r) > 1e-12 ? r / Math.sin(r) : 1
  return chart.basis.flatMap(u => { const z = mul(scale,inner(u,p)); return [z.re,z.im] })
}
export function pointInChart(chart: ProjectiveChart, values: readonly number[], input: PointInput = {x:0,y:0}): PointInput {
  const r = Math.hypot(...values), scale = r > 1e-12 ? Math.sin(r) / r : 1
  if(r===0&&input.cp)return input
  const p = chart.origin.map((z,i) => add(mul(Math.cos(r),z),mul(scale,sum(chart.basis.map((u,j) => mul(c(values[2*j],values[2*j+1]),u[i]))))))
  const cleaned = p.map(z => c(Math.abs(z.re) < 16 * Number.EPSILON ? 0 : z.re,Math.abs(z.im) < 16 * Number.EPSILON ? 0 : z.im))
  return { ...input,...projectivePoint(homogeneous(...cleaned as unknown as ComplexPoint)) }
}
export function interpolateProjectivePoint(a:Point,b:Point,t:number):Point {
  const chart=projectiveChart(a)
  return pointInChart(chart,chartCoordinates(b,chart).map(v=>t*v))
}
