/* Signed complex cycle tangencies reduce to the same linear-plus-quadratic
 * system as real Apollonius geometry. No positivity or real-root filter. */
import { abs, add, div, mul, neg, sub, type Complex } from './complex'
import { affine, circle, homogeneous, projectiveDistance, type ComplexCurve, type ComplexPoint } from './projective'
import { circleData, nullspace } from './projective-constructions'
import { quadratic } from './projective-intersections'

export type ComplexApolloniusObject = {kind:'line';line:ComplexPoint} | {kind:'circle';center:ComplexPoint;radius:Complex}
export function projectiveApollonius(objects: readonly ComplexApolloniusObject[], root: (z:Complex,key:string) => Complex): ComplexCurve[] | null {
  const result:ComplexCurve[] = [], signatures:ComplexPoint[] = []
  for (let mask=0;mask<8;mask++) {
    if (objects.some((o,i) => o.kind==='circle' && !abs(o.radius) && (mask & (1<<i)))) continue
    const signed = objects.map((o,i) => ({object:o,sign:mask & (1<<i) ? -1 : 1}))
    const circles = signed.filter(o => o.object.kind==='circle')
    const base = circles[0]?.object
    const rows:Complex[][] = signed.flatMap(({object:o,sign},i) => {
      if (o.kind!=='line') return []
      const [a,b,d]=o.line,n=root(add(mul(a,a),mul(b,b)),`normal${i}`)
      return [[a,b,mul(-sign,n),d]]
    })
    if (base?.kind==='circle') {
      const [x,y]=affine(base.center),r=mul(circles[0].sign,base.radius)
      for (const {object:o,sign} of circles.slice(1)) {
        if(o.kind!=='circle') continue
        const [u,v]=affine(o.center),s=mul(sign,o.radius)
        rows.push([mul(2,sub(u,x)),mul(2,sub(v,y)),mul(2,sub(s,r)),neg(sub(sub(add(mul(u,u),mul(v,v)),mul(s,s)),sub(add(mul(x,x),mul(y,y)),mul(r,r))))])
      }
    }
    const space=nullspace(rows,4)
    if(space.length>2 || !base && space.length>1) return null
    let candidates:Complex[][]
    if(!base) candidates=space
    else if(base.kind==='circle') {
      const [x,y]=affine(base.center),r=mul(circles[0].sign,base.radius)
      const shifted=(v:Complex[]) => [sub(v[0],mul(x,v[3])),sub(v[1],mul(y,v[3])),add(v[2],mul(r,v[3]))]
      const lorentz=(u:Complex[],v:Complex[])=>sub(add(mul(u[0],v[0]),mul(u[1],v[1])),mul(u[2],v[2]))
      if(space.length===1) candidates=abs(lorentz(shifted(space[0]),shifted(space[0])))<1e-9 ? space : []
      else if(space.length===2) {
        const [u,v]=space,p=shifted(u),q=shifted(v),A=lorentz(p,p),B=mul(2,lorentz(p,q)),C=lorentz(q,q)
        if(Math.max(abs(A),abs(B),abs(C))<1e-12) return null
        candidates=quadratic(A,B,C).map(([t,s])=>u.map((z,i)=>add(mul(z,t),mul(v[i],s))))
      } else candidates=[]
    } else candidates=[]
    for(const candidate of candidates) {
      if(abs(candidate[3])<1e-12) continue // Base locus of the finite-center cycle chart.
      const [x,y,r]=candidate.slice(0,3).map(z=>div(z,candidate[3])), r2=mul(r,r)
      const signature=homogeneous(x,y,1)
      if(signatures.some((p,i)=>projectiveDistance(p,signature)<1e-8 && abs(sub(circleData(result[i]).radiusSquared,r2))<1e-8)) continue
      signatures.push(signature);result.push(circle(signature,r2))
    }
  }
  return result
}
