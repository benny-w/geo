import { add, c, cos, div, exp, log, mul, neg, sin, sqrt, sub, type Complex } from '../geometry/complex'
import { angleClass } from './projective-arithmetic'
import { complexNumber, scalar } from './projective-values'
import type { Value } from './types'

export function projectiveTrigonometry(name: string, value: Value, root:(z:Complex,key:string)=>Complex=sqrt): Value | undefined {
  if (!/^(?:Arc)?(?:Sin|Cos|Tan|Sec|Csc|Cot)h?$/i.test(name)) return undefined
  const key = name.toLowerCase(), inverse = key.startsWith('arc'), hyperbolic = key.endsWith('h')
  const family = key.replace(/^arc/,'').replace(/h$/,'')
  if(value.kind==='angle'&&!inverse&&!hyperbolic) {
    const half=root(angleClass(value),'angle-half'),reciprocal=div(1,half),s=div(sub(half,reciprocal),c(0,2)),co=div(add(half,reciprocal),2)
    return complexNumber(family==='sin'?s:family==='cos'?co:family==='tan'?div(s,co):family==='sec'?div(1,co):family==='csc'?div(1,s):div(co,s))
  }
  let z = value.kind === 'angle' ? div(log(angleClass(value)),c(0,2)) : scalar(value)
  if(value.kind==='angle'&&(inverse||hyperbolic))z=mul(z,180/Math.PI)
  if (!inverse && !hyperbolic && value.kind !== 'angle') z = mul(z,Math.PI / 180)
  if (inverse && ['sec','csc'].includes(family)) z = div(1,z)
  let result: Complex
  if (!inverse) {
    const quadrantal=!hyperbolic&&!z.im&&value.kind==='number'&&!scalar(value).im&&scalar(value).re%90===0
    const s = hyperbolic ? div(sub(exp(z),exp(neg(z))),2) : quadrantal?c([0,1,0,-1][((scalar(value).re/90)%4+4)%4]):sin(z)
    const co = hyperbolic ? div(add(exp(z),exp(neg(z))),2) : quadrantal?c([1,0,-1,0][((scalar(value).re/90)%4+4)%4]):cos(z)
    result = family === 'sin' ? s : family === 'cos' ? co : family === 'tan' ? div(s,co) :
      family === 'sec' ? div(1,co) : family === 'csc' ? div(1,s) : div(co,s)
  } else if (hyperbolic) {
    result = family === 'sin' || family === 'csc' ? log(add(z,root(add(mul(z,z),1),'asinh'))) :
      family === 'cos' || family === 'sec' ? log(add(z,mul(root(add(z,1),'acosh0'),root(sub(z,1),'acosh1')))) :
        family==='cot'?div(sub(log(add(z,1)),log(sub(z,1))),2):div(sub(log(add(1,z)),log(sub(1,z))),2)
  } else {
    if(['sin','csc','cos','sec'].includes(family)) {
      const arcsin = mul(c(0,-1),log(add(mul(c(0,1),z),root(sub(1,mul(z,z)),'asin'))))
      result=family==='sin'||family==='csc'?arcsin:sub(Math.PI/2,arcsin)
    } else result=mul(c(0,0.5),sub(log(sub(1,mul(c(0,1),z))),log(add(1,mul(c(0,1),z)))))
    if(family==='cot')result=sub(Math.PI/2,result)
    result = mul(result,180 / Math.PI)
  }
  return complexNumber(result)
}
