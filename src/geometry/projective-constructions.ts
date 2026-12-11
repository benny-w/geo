/* Algebraic constructions and changes of projective chart over C. */
import { abs, add, c, div, mul, neg, sub, sum, type Complex, type Scalar } from './complex'
import { affine, cross, dot, homogeneous, lineThrough, normalize, type ComplexCurve, type ComplexPoint } from './projective'

export function kernel(rows: readonly (readonly Scalar[])[], columns: number): Complex[] {
  const space = nullspace(rows,columns)
  if (space.length !== 1) throw new Error('Construction is not uniquely defined.')
  return normalize(space[0])
}
export function nullspace(rows: readonly (readonly Scalar[])[], columns: number): Complex[][] {
  const matrix = rows.map(row => { const scale = Math.max(...row.map(abs)); return row.map(z => div(z,scale || 1)) })
  const pivots: number[] = []
  for (let column = 0, row = 0; column < columns && row < matrix.length; column++) {
    let best = row
    for (let i = row + 1; i < matrix.length; i++) if (abs(matrix[i][column]) > abs(matrix[best][column])) best = i
    if (abs(matrix[best][column]) < 1e-12) continue
    ;[matrix[row],matrix[best]] = [matrix[best],matrix[row]]
    const pivot = matrix[row][column]
    matrix[row] = matrix[row].map(z => div(z,pivot))
    for (let i = 0; i < matrix.length; i++) if (i !== row) {
      const factor = matrix[i][column]
      matrix[i] = matrix[i].map((z,j) => sub(z,mul(factor,matrix[row][j])))
    }
    pivots.push(column); row++
  }
  const free = Array.from({length:columns},(_,i) => i).filter(i => !pivots.includes(i))
  return free.map(index => {
    const result = Array.from({length:columns},() => c(0)); result[index] = c(1)
    pivots.forEach((column,row) => { result[column] = neg(matrix[row][index]) })
    return result
  })
}
export function conicThrough(points: readonly ComplexPoint[]): ComplexCurve {
  const rows = points.map(([x,y,z]) => [mul(x,x),mul(x,y),mul(y,y),mul(x,z),mul(y,z),mul(z,z)])
  return { kind: 'conic', coefficients: kernel(rows,6) as unknown as Extract<ComplexCurve,{kind:'conic'}>['coefficients'] }
}
export function circleThrough(points: readonly ComplexPoint[]): ComplexCurve {
  const rows = points.map(([x,y,z]) => [add(mul(x,x),mul(y,y)),mul(x,z),mul(y,z),mul(z,z)])
  const [a,d,e,f] = kernel(rows,4)
  return { kind: 'conic', coefficients: [a,c(0),a,d,e,f] }
}
export function circleData(curve: ComplexCurve): { center: ComplexPoint; radiusSquared: Complex } {
  if (curve.kind !== 'conic') throw new Error('A circle is required.')
  const [a,b,c0,d,e,f] = curve.coefficients
  if (!abs(a) || abs(b) > 1e-10 || abs(sub(a,c0)) > 1e-10) throw new Error('A circle is required.')
  const x = div(neg(d),mul(2,a)), y = div(neg(e),mul(2,a))
  return { center: homogeneous(x,y), radiusSquared: sub(add(mul(x,x),mul(y,y)),div(f,a)) }
}
export function midpoint(a: ComplexPoint, b: ComplexPoint): ComplexPoint {
  const p = affine(a), q = affine(b)
  return homogeneous(div(add(p[0],q[0]),2),div(add(p[1],q[1]),2))
}
export function direction(line: ComplexCurve): readonly [Complex,Complex] {
  if (line.kind !== 'line') throw new Error('A supporting line is required.')
  const [a,b] = line.coefficients
  if (!abs(a) && !abs(b)) throw new Error('The line at infinity has no affine direction.')
  return [neg(b),a]
}
export function parallelThrough(point: ComplexPoint, line: ComplexCurve, perpendicular = false): ComplexCurve {
  const [x,y] = direction(line)
  return lineThrough(point,homogeneous(perpendicular ? neg(y) : x,perpendicular ? x : y,0))
}
export function foot(point: ComplexPoint, line: ComplexCurve): ComplexPoint {
  if (line.kind !== 'line') throw new Error('A supporting line is required.')
  const [x,y] = affine(point), [a,b,d] = line.coefficients, norm = add(mul(a,a),mul(b,b))
  const t = div(sum([mul(a,x),mul(b,y),d]),norm)
  return homogeneous(sub(x,mul(a,t)),sub(y,mul(b,t)))
}
export function conicCenter(curve: ComplexCurve): ComplexPoint {
  if (curve.kind !== 'conic') throw new Error('A conic is required.')
  const [a,b,c0,d,e] = curve.coefficients
  return homogeneous(...cross([mul(2,a),b,d],[b,mul(2,c0),e]))
}
export function dualConic(curve: ComplexCurve): ComplexCurve {
  if (curve.kind !== 'conic') throw new Error('A conic is required.')
  const [a,b,c0,d,e,f] = curve.coefficients
  const rows: ComplexPoint[] = [[a,div(b,2),div(d,2)],[div(b,2),c0,div(e,2)],[div(d,2),div(e,2),f]]
  const columns = [cross(rows[1],rows[2]),cross(rows[2],rows[0]),cross(rows[0],rows[1])]
  return {kind:'conic',coefficients:[columns[0][0],mul(2,columns[1][0]),columns[1][1],mul(2,columns[2][0]),mul(2,columns[2][1]),columns[2][2]]}
}
export function conicDeterminant(curve:ComplexCurve):Complex {
  if(curve.kind!=='conic')throw new Error('A conic is required.')
  const [a,b,c0,d,e,f]=curve.coefficients
  return dot([a,div(b,2),div(d,2)],cross([div(b,2),c0,div(e,2)],[div(d,2),div(e,2),f]))
}
export function transformPoint(point: ComplexPoint, matrix: readonly ComplexPoint[]): ComplexPoint {
  return homogeneous(...matrix.map(row => dot(row,point)) as unknown as ComplexPoint)
}
export function transformCurve(curve: ComplexCurve, inverse: readonly ComplexPoint[]): ComplexCurve {
  if (curve.kind === 'line') return { kind: 'line', coefficients: homogeneous(...[0,1,2].map(i => dot(curve.coefficients,inverse.map(row => row[i]))) as unknown as ComplexPoint) }
  const [a,b,c0,d,e,f] = curve.coefficients
  const Q = [[a,div(b,2),div(d,2)],[div(b,2),c0,div(e,2)],[div(d,2),div(e,2),f]]
  const M = [0,1,2].map(i => [0,1,2].map(j => sum(Q.flatMap((row,k) => row.map((z,l) => mul(z,mul(inverse[k][i],inverse[l][j])))))))
  return { kind: 'conic', coefficients: [M[0][0],mul(2,M[0][1]),M[1][1],mul(2,M[0][2]),mul(2,M[1][2]),M[2][2]] }
}
export function inverseMatrix(matrix: readonly ComplexPoint[]): ComplexPoint[] {
  const columns = [cross(matrix[1],matrix[2]),cross(matrix[2],matrix[0]),cross(matrix[0],matrix[1])], det = dot(matrix[0],columns[0])
  return [0,1,2].map(i => columns.map(row => div(row[i],det)) as unknown as ComplexPoint)
}
export function invertPoint(point: ComplexPoint, center: ComplexPoint, power: Complex): ComplexPoint {
  const [x,y,z]=point,[u,v]=affine(center),dx=sub(x,mul(u,z)),dy=sub(y,mul(v,z)),norm=add(mul(dx,dx),mul(dy,dy))
  return homogeneous(add(mul(u,norm),mul(power,mul(dx,z))),add(mul(v,norm),mul(power,mul(dy,z))),norm)
}
