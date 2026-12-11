/* Quadratic equation evaluation over C; constants use ordinary language
 * evaluation, never JavaScript or an independent function registry. */
import { abs, add, c, div, mul, pow, sub, type Complex } from '../geometry/complex'
import { normalize, type ComplexCurve } from '../geometry/projective'
import type { CallContext } from './builtins'
import { parseGraphExpression, type Expression } from './parser'
import { cpCurveValue, isComplexDomain, scalar } from './projective-values'
import type { Value } from './types'

const powers = [[2,0],[1,1],[0,2],[1,0],[0,1],[0,0]]
export function projectiveGraph(source: string | Expression, context: CallContext): {value:Value;promoted:boolean} {
  let promoted = false
  const constant = (z:Complex) => [c(0),c(0),c(0),c(0),c(0),z]
  const isConstant = (p:Complex[]) => p.slice(0,5).every(z => !abs(z))
  const scale = (p:Complex[],z:Complex) => p.map(v => mul(v,z))
  const multiply = (p:Complex[],q:Complex[]) => {
    const result = constant(c(0))
    p.forEach((a,i) => q.forEach((b,j) => {
      if (!abs(a) || !abs(b)) return
      const x=powers[i][0]+powers[j][0], y=powers[i][1]+powers[j][1]
      if(x+y>2) throw new Error('Graph equations must have degree at most two.')
      const k=powers.findIndex(([u,v])=>x===u && y===v)
      result[k]=add(result[k],mul(a,b))
    }))
    return result
  }
  const usesCoordinates = (e:Expression):boolean => e.kind==='variable' ? ['x','y','xy'].includes(e.name) :
    e.kind==='binary' ? usesCoordinates(e.left)||usesCoordinates(e.right) : e.kind==='unary' ? usesCoordinates(e.operand) :
    e.kind==='call' ? e.arguments.some(usesCoordinates) : false
  function evaluate(e:Expression):Complex[] {
    if(!usesCoordinates(e)) {
      const value=context.evaluate(e);promoted ||= isComplexDomain(value)
      return constant(scalar(value))
    }
    if(e.kind==='variable') {
      const result=constant(c(0)),index=e.name==='x'?3:e.name==='y'?4:1;result[index]=c(1);return result
    }
    if(e.kind==='unary' && e.operator!=='!') return scale(evaluate(e.operand),c(e.operator==='-'?-1:1))
    if(e.kind!=='binary') throw new Error('Graph coordinates require polynomial arithmetic.')
    const p=evaluate(e.left),q=evaluate(e.right)
    switch(e.operator) {
      case '+':return p.map((z,i)=>add(z,q[i]))
      case '-':return p.map((z,i)=>sub(z,q[i]))
      case '*':return multiply(p,q)
      case '/':if(isConstant(q)) return p.map(z=>div(z,q[5]));break
      case '^':
        if(isConstant(p)&&isConstant(q)) return constant(pow(p[5],q[5]))
        if(isConstant(q)&&!q[5].im&&Number.isInteger(q[5].re)&&q[5].re>=0&&q[5].re<=2) return q[5].re===0?constant(c(1)):q[5].re===1?p:multiply(p,p)
    }
    throw new Error('Graph equations require a constant divisor and quadratic polynomial powers.')
  }
  const coefficients=normalize(evaluate(typeof source==='string'?parseGraphExpression(source):source))
  const q:ComplexCurve=coefficients.slice(0,3).every(z=>!abs(z)) ? {kind:'line',coefficients:coefficients.slice(3) as unknown as Extract<ComplexCurve,{kind:'line'}>['coefficients']} :
    {kind:'conic',coefficients:coefficients as unknown as Extract<ComplexCurve,{kind:'conic'}>['coefficients']}
  return {value:cpCurveValue(q),promoted}
}
