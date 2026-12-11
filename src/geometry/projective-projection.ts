/* Continuation on a complex curve uses the existing real least-squares core.
 * Hermitian distance selects a nearby configuration; incidence stays bilinear. */
import { abs, c, div, mul, sub } from './complex'
import { dot, evaluateConic, homogeneous, lift, pointClass, projectiveDistance, projectivePoint, realityTolerance, type ComplexPoint } from './projective'
import { projectiveChart, pointInChart } from './projective-chart'
import { projectiveIntersections } from './projective-intersections'
import { jointProjection } from './joint-projection'
import { pointOnCurve } from './parameterization'
import type { ConditionResidual, Curve, Point, PointInput } from './types'

export function projectiveIncidence(point:Point,curve:Curve):ConditionResidual[] {
  const q=curve.projective
  if(!q) return []
  const p=lift(point),value=q.kind==='line'?dot(q.coefficients,p):evaluateConic(q.coefficients,p)
  return [{value:value.re,relation:'equal'},{value:value.im,relation:'equal'}]
}
export function projectivePointOnCurve(curve:Curve,input:PointInput,target?:Point):PointInput | undefined {
  const q=curve.projective
  if(!q)return pointOnCurve(curve,input,target)
  const real=q.coefficients.every(z=>Math.abs(z.im)<=realityTolerance)
  if(real&&curve.parameterization.kind!=='empty'&&(!input.cp||pointClass(input.cp)==='finite')&&(!target?.cp||pointClass(target.cp)==='finite')) {
    const point=pointOnCurve(curve,input,target)
    if(point)return {...point,...projectivePoint(homogeneous(point.x,point.y))}
  }
  const desired=target??input,p=lift(desired)
  if(q.kind==='line') {
    const normal=q.coefficients,norm=q.coefficients.reduce((s,z)=>s+abs(z)**2,0),v=div(dot(normal,p),norm)
    return {...input,...projectivePoint(homogeneous(...p.map((z,i)=>sub(z,mul(v,c(normal[i].re,-normal[i].im)))) as unknown as ComplexPoint))}
  }
  const chart=projectiveChart(desired)
  const solved=jointProjection(4,x=>{const point=pointInChart(chart,x,input);return {residuals:projectiveIncidence(point,curve),value:point}},[0,0,0,0])
  if(solved)return solved
  const candidates:ComplexPoint[]=[]
  for(const line of [homogeneous(1,0,0),homogeneous(0,1,0),homogeneous(1,1,0)]) {
    const direction=homogeneous(line[0],line[1],0)
    const source:ComplexPoint=[sub(mul(p[1],direction[2]),mul(p[2],direction[1])),sub(mul(p[2],direction[0]),mul(p[0],direction[2])),sub(mul(p[0],direction[1]),mul(p[1],direction[0]))]
    if(!Math.max(...source.map(abs)))continue
    const found=projectiveIntersections({kind:'line',coefficients:homogeneous(...source)},q)
    if(found)candidates.push(...found)
  }
  candidates.sort((a,b)=>projectiveDistance(a,p)-projectiveDistance(b,p))
  return candidates.length?{...input,...projectivePoint(candidates[0])}:undefined
}
