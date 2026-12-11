/* Intersections over C, counted with algebraic multiplicity in CP².
 * A singular member of the conic pencil reduces the problem to two binary
 * quadratics. No real classification or affine root filter is involved. */
import { abs, add, c, div, mul, neg, pow, sqrt, sub, sum, type Complex } from './complex'
import { cross, dot, evaluateConic, homogeneous, normalize, type ComplexCurve, type ComplexPoint } from './projective'

type Matrix = readonly (readonly Complex[])[]
const epsilon = 2e-10
const zero = (z: Complex) => abs(z) < epsilon
const det = (m: Matrix): Complex => dot(m[0], cross(m[1] as ComplexPoint, m[2] as ComplexPoint))
const matrix = (q: readonly Complex[]): Matrix => [
  [q[0],div(q[1],2),div(q[3],2)], [div(q[1],2),q[2],div(q[4],2)], [div(q[3],2),div(q[4],2),q[5]],
]
const coefficients = (m: Matrix): Complex[] => [m[0][0],mul(2,m[0][1]),m[1][1],mul(2,m[0][2]),mul(2,m[1][2]),m[2][2]]

export function quadratic(a: Complex, b: Complex, d: Complex): readonly (readonly [Complex, Complex])[] {
  if (zero(a)) {
    if (zero(b)) return zero(d) ? [] : [[c(1),c(0)],[c(1),c(0)]]
    return [[neg(d),b],[c(1),c(0)]]
  }
  const discriminant = sqrt(sub(mul(b,b),mul(4,mul(a,d))))
  // Use the larger numerator and Vieta to avoid catastrophic cancellation.
  const p = sub(neg(b),discriminant), q = add(neg(b),discriminant)
  const numerator = abs(p) > abs(q) ? p : q
  if (!abs(numerator)) return [[c(0),c(1)],[c(0),c(1)]]
  return [[numerator,mul(2,a)],[mul(2,d),numerator]]
}

function cubic(a: Complex, b: Complex, d: Complex, e: Complex): Complex[] {
  if (zero(a)) return quadratic(b,d,e).filter(([,z]) => !zero(z)).map(([x,z]) => div(x,z))
  const B = div(b,a), D = div(d,a), E = div(e,a)
  const p = sub(D,div(mul(B,B),3)), q = add(sub(div(mul(2,pow(B,3)),27),div(mul(B,D),3)),E)
  const delta = sqrt(add(div(mul(q,q),4),div(pow(p,3),27)))
  const r = add(div(neg(q),2),delta), s = sub(div(neg(q),2),delta)
  const u = pow(abs(r) > abs(s) ? r : s,1 / 3)
  if (abs(u) < 1e-14) return [div(neg(B),3)]
  const v = div(neg(p),mul(3,u)), w = c(-0.5,Math.sqrt(3) / 2)
  return [c(1),w,mul(w,w)].map(z => sub(add(mul(u,z),div(v,z)),div(B,3)))
}

function lineBasis(line: ComplexPoint): readonly [ComplexPoint,ComplexPoint] {
  let pivot = 0
  for (let i = 1; i < 3; i++) if (abs(line[i]) > abs(line[pivot])) pivot = i
  if (!abs(line[pivot])) throw new Error('Undefined line.')
  const free = [0,1,2].filter(i => i !== pivot)
  return free.map(index => {
    const p = [c(0),c(0),c(0)]; p[index] = c(1); p[pivot] = div(neg(line[index]),line[pivot])
    return p as unknown as ComplexPoint
  }) as unknown as readonly [ComplexPoint,ComplexPoint]
}

function lineConic(line: ComplexPoint, conic: readonly Complex[]): ComplexPoint[] | null {
  const [u,v] = lineBasis(line), A = evaluateConic(conic,u), C = evaluateConic(conic,v)
  const B = sub(sub(evaluateConic(conic,u.map((z,i) => add(z,v[i])) as unknown as ComplexPoint),A),C)
  const scale = Math.max(abs(A),abs(B),abs(C))
  if (scale < 1e-13) return null // Shared component, not a finite intersection scheme.
  return quadratic(div(A,scale),div(B,scale),div(C,scale)).map(([t,s]) =>
    homogeneous(...u.map((z,i) => add(mul(z,t),mul(v[i],s))) as unknown as ComplexPoint))
}

function factor(q: readonly Complex[]): readonly ComplexPoint[] {
  const m = matrix(q)
  const crosses = [cross(m[0] as ComplexPoint,m[1] as ComplexPoint),cross(m[0] as ComplexPoint,m[2] as ComplexPoint),cross(m[1] as ComplexPoint,m[2] as ComplexPoint)]
  const singular = crosses.reduce((a,b) => Math.hypot(...a.map(abs)) > Math.hypot(...b.map(abs)) ? a : b)
  if (Math.hypot(...singular.map(abs)) < 1e-9) {
    const row = m.reduce((a,b) => Math.hypot(...a.map(abs)) > Math.hypot(...b.map(abs)) ? a : b)
    const line = homogeneous(...row as unknown as ComplexPoint)
    return [line,line]
  }
  let pivot = 0
  for (let i = 1; i < 3; i++) if (abs(singular[i]) > abs(singular[pivot])) pivot = i
  const free = [0,1,2].filter(i => i !== pivot), [i,j] = free
  return quadratic(m[i][i],mul(2,m[i][j]),m[j][j]).map(([t,s]) => {
    const p = [c(0),c(0),c(0)]; p[i] = t; p[j] = s
    return homogeneous(...cross(singular,p as unknown as ComplexPoint))
  })
}

export function projectiveIntersections(first: ComplexCurve, second: ComplexCurve): ComplexPoint[] | null {
  if (first.kind === 'line' && second.kind === 'line') {
    const p = cross(first.coefficients,second.coefficients)
    return Math.max(...p.map(abs)) < 1e-13 ? null : [homogeneous(...p)]
  }
  if (first.kind === 'line' && second.kind === 'conic') return lineConic(first.coefficients,second.coefficients)
  if (second.kind === 'line' && first.kind === 'conic') return lineConic(second.coefficients,first.coefficients)
  if (first.kind !== 'conic' || second.kind !== 'conic') return []
  const Q = normalize(first.coefficients), R = normalize(second.coefficients), q = matrix(Q), r = matrix(R)
  const d0 = det(q), d3 = det(r), d1 = sum([0,1,2].map(i => det(q.map((row,j) => j === i ? r[j] : row))))
  const d2 = sum([0,1,2].map(i => det(r.map((row,j) => j === i ? q[j] : row))))
  const roots = zero(d0) ? [c(0)] : cubic(d3,d2,d1,d0)
  for (const root of roots) {
    const pencil = coefficients(q.map((row,i) => row.map((z,j) => add(z,mul(root,r[i][j])))))
    try {
      const lines = factor(normalize(pencil))
      const points: ComplexPoint[] = []
      for (const line of lines) {
        const found = lineConic(line,Q) ?? lineConic(line,R)
        if (!found) return null
        points.push(...found)
      }
      if (points.length === 4 && points.every(p => abs(evaluateConic(Q,p)) < 1e-6 && abs(evaluateConic(R,p)) < 1e-6)) return points
    } catch { /* A poorly conditioned singular member can be replaced by another. */ }
  }
  if ([d0,d1,d2,d3].every(zero)) return null
  throw new Error('Conic pencil is numerically singular.')
}
