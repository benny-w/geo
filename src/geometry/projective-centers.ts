/* Analytic ETC X(1)..X(200) in the complex Euclidean projective plane.
 * Polynomial/rational centers use squared sides directly. Other centers live
 * on a cover specified by the side, area, and half-angle square roots.
 * These are the same ETC coordinate formulas as triangle-center-catalog.ts,
 * with real ordering/clamping replaced by algebraic identities.
 */
import { abs, add, c, div, mul, neg, pow, sqrt, sub, sum, type Complex, type Scalar } from './complex'
import { affine, cross, distanceSquared, homogeneous, type ComplexPoint } from './projective'

type Triangle = readonly [ComplexPoint, ComplexPoint, ComplexPoint]
export type CenterRoot = (value: Complex, key: string) => Complex
const medial = new Map([[117, 102], [118, 103], [119, 104], [120, 105], [121, 106],
  [122, 107], [123, 108], [124, 109], [126, 111], [127, 112]])
const reflected = new Map([[149, [20, 104]], [150, [20, 103]], [151, [20, 109]], [152, [20, 101]], [153, [20, 100]]])
const equilateralUndefined = new Set([11,14,16,23,30,36,44,50,59,67,74,80,88,94,98,99,100,
  ...Array.from({ length: 39 }, (_, i) => 101 + i), ...Array.from({ length: 8 }, (_, i) => 146 + i), 162,163,186,187,190])

function barycentric(vertices: Triangle, weights: readonly Scalar[]): ComplexPoint {
  const scale = Math.max(...weights.map(abs))
  if (!scale) throw new Error('Triangle center is indeterminate.')
  const w = weights.map(value => div(value, scale)), points = vertices.map(affine)
  // Do not divide by the total: its zero represents an infinity point.
  let total = sum(w)
  if (abs(total) < 128 * Number.EPSILON * sum(w.map(abs)).re) total = c(0)
  return homogeneous(sum(w.map((weight, i) => mul(weight, points[i][0]))),
    sum(w.map((weight, i) => mul(weight, points[i][1]))), total)
}

function combine(first: ComplexPoint, second: ComplexPoint, a: Scalar, b: Scalar): ComplexPoint {
  return homogeneous(add(mul(a, mul(first[0], second[2])), mul(b, mul(second[0], first[2]))),
    add(mul(a, mul(first[1], second[2])), mul(b, mul(second[1], first[2]))), mul(add(a,b), mul(first[2], second[2])))
}
const middle = (a: ComplexPoint, b: ComplexPoint): ComplexPoint => combine(a,b,1,1)

function circumcenter(vertices: Triangle): ComplexPoint {
  const p = vertices.map(affine)
  const bisector = (a: readonly Complex[], b: readonly Complex[]): ComplexPoint => [
    mul(2,sub(b[0],a[0])), mul(2,sub(b[1],a[1])),
    sub(add(mul(a[0],a[0]),mul(a[1],a[1])),add(mul(b[0],b[0]),mul(b[1],b[1]))),
  ]
  return homogeneous(...cross(bisector(p[0],p[1]),bisector(p[0],p[2])))
}

/* Root-free ETC coordinates: substitute cos A=(b²+c²-a²)/(2bc),
 * sin A=2 area/(bc), reduce the area square by Heron, clear the
 * three denominators together, and cancel their common polynomial factors.
 * Here a,b,c denote squared side lengths. This removes removable isotropic
 * chart singularities before numeric evaluation. */
const polynomialCenterIndices = [
  6, 22, 23, 24, 25, 26, 32, 39, 49, 50, 51, 52, 53, 54, 64, 66, 67, 68, 69, 70, 74, 76, 83, 93, 94, 95, 96, 97, 98, 99, 107, 110, 111, 112, 113, 114, 115, 125, 128, 129, 130, 131, 132, 133, 134, 135, 136, 137, 138, 139, 140, 141, 143, 146, 147, 148, 154, 155, 157, 159, 160, 161, 182, 183, 184, 185, 186, 187, 193, 194, 195
]
export const rationalTriangleCenterIndices: readonly number[] = [
  ...polynomialCenterIndices, 2, 3, 4, 5, 20, 30, 122, 126, 127, 156,
].sort((a,b) => a-b)

function rationalWeights(squared: readonly Complex[], index: number): Complex[] | undefined {
  if (!polynomialCenterIndices.includes(index)) return
  return squared.map((a,i) => {
    const b=squared[(i+1)%3], c=squared[(i+2)%3]
    switch (index) {
      case 6: return a
      case 22: return mul(a, sum([pow(b, 2), pow(c, 2), neg(pow(a, 2))]))
      case 23: return mul(a, sum([pow(b, 2), pow(c, 2), neg(pow(a, 2)), neg(mul(b, c))]))
      case 24: return mul(mul(mul(a, sum([pow(sum([b, c, neg(a)]), 2), mul(mul(-2, b), c)])), sum([a, b, neg(c)])), sum([a, c, neg(b)]))
      case 25: return mul(mul(a, sum([a, b, neg(c)])), sum([a, c, neg(b)]))
      case 26: return neg(mul(a, sum([pow(a, 4), neg(pow(b, 4)), neg(pow(c, 4)), mul(mul(-2, b), pow(a, 3)), mul(mul(-2, c), pow(a, 3)), mul(mul(-2, pow(b, 2)), pow(c, 2)), mul(mul(2, a), pow(b, 3)), mul(mul(2, a), pow(c, 3)), mul(mul(2, b), pow(c, 3)), mul(mul(2, c), pow(b, 3))])))
      case 32: return pow(a, 2)
      case 39: return mul(a, sum([b, c]))
      case 49: return neg(mul(mul(pow(a, 2), sum([a, neg(b), neg(c)])), sum([pow(a, 2), pow(b, 2), pow(c, 2), neg(mul(b, c)), mul(mul(-2, a), b), mul(mul(-2, a), c)])))
      case 50: return mul(pow(a, 2), sum([pow(a, 2), pow(b, 2), pow(c, 2), mul(b, c), mul(mul(-2, a), b), mul(mul(-2, a), c)]))
      case 51: return mul(a, sum([neg(pow(b, 2)), neg(pow(c, 2)), mul(a, b), mul(a, c), mul(mul(2, b), c)]))
      case 52: return mul(mul(a, sum([pow(a, 2), pow(b, 2), pow(c, 2), mul(mul(-2, a), b), mul(mul(-2, a), c)])), sum([neg(pow(b, 2)), neg(pow(c, 2)), mul(a, b), mul(a, c), mul(mul(2, b), c)]))
      case 53: return mul(mul(sum([a, b, neg(c)]), sum([b, neg(a), neg(c)])), sum([neg(pow(b, 2)), neg(pow(c, 2)), mul(a, b), mul(a, c), mul(mul(2, b), c)]))
      case 54: return mul(mul(a, sum([pow(a, 2), pow(b, 2), neg(mul(a, c)), neg(mul(b, c)), mul(mul(-2, a), b)])), sum([pow(a, 2), pow(c, 2), neg(mul(a, b)), neg(mul(b, c)), mul(mul(-2, a), c)]))
      case 64: return neg(mul(mul(a, sum([pow(a, 2), pow(b, 2), mul(-3, pow(c, 2)), mul(mul(-2, a), b), mul(mul(2, a), c), mul(mul(2, b), c)])), sum([pow(a, 2), pow(c, 2), mul(-3, pow(b, 2)), mul(mul(-2, a), c), mul(mul(2, a), b), mul(mul(2, b), c)])))
      case 66: return mul(sum([pow(a, 2), pow(b, 2), neg(pow(c, 2))]), sum([pow(b, 2), neg(pow(a, 2)), neg(pow(c, 2))]))
      case 67: return mul(sum([pow(a, 2), pow(c, 2), neg(pow(b, 2)), neg(mul(a, c))]), sum([pow(c, 2), neg(pow(a, 2)), neg(pow(b, 2)), mul(a, b)]))
      case 68: return mul(mul(sum([b, c, neg(a)]), sum([pow(a, 2), pow(b, 2), pow(c, 2), mul(mul(-2, a), b), mul(mul(-2, b), c)])), sum([pow(a, 2), pow(b, 2), pow(c, 2), mul(mul(-2, a), c), mul(mul(-2, b), c)]))
      case 69: return sum([b, c, neg(a)])
      case 70: return mul(sum([pow(a, 4), pow(c, 4), neg(pow(b, 4)), mul(mul(-2, a), pow(c, 3)), mul(mul(-2, b), pow(a, 3)), mul(mul(-2, b), pow(c, 3)), mul(mul(-2, c), pow(a, 3)), mul(mul(2, a), pow(b, 3)), mul(mul(2, c), pow(b, 3)), mul(mul(2, pow(a, 2)), pow(c, 2))]), sum([pow(c, 4), neg(pow(a, 4)), neg(pow(b, 4)), mul(mul(-2, a), pow(c, 3)), mul(mul(-2, b), pow(c, 3)), mul(mul(-2, pow(a, 2)), pow(b, 2)), mul(mul(2, a), pow(b, 3)), mul(mul(2, b), pow(a, 3)), mul(mul(2, c), pow(a, 3)), mul(mul(2, c), pow(b, 3))]))
      case 74: return neg(mul(mul(a, sum([pow(a, 2), pow(b, 2), mul(-2, pow(c, 2)), mul(a, c), mul(b, c), mul(mul(-2, a), b)])), sum([pow(a, 2), pow(c, 2), mul(-2, pow(b, 2)), mul(a, b), mul(b, c), mul(mul(-2, a), c)])))
      case 76: return mul(b, c)
      case 83: return mul(sum([a, b]), sum([a, c]))
      case 93: return neg(mul(mul(mul(mul(mul(b, c), sum([a, b, neg(c)])), sum([a, c, neg(b)])), sum([pow(a, 2), pow(b, 2), pow(c, 2), neg(mul(a, b)), mul(mul(-2, a), c), mul(mul(-2, b), c)])), sum([pow(a, 2), pow(b, 2), pow(c, 2), neg(mul(a, c)), mul(mul(-2, a), b), mul(mul(-2, b), c)])))
      case 94: return neg(mul(mul(mul(b, c), sum([pow(a, 2), pow(b, 2), pow(c, 2), mul(a, b), mul(mul(-2, a), c), mul(mul(-2, b), c)])), sum([pow(a, 2), pow(b, 2), pow(c, 2), mul(a, c), mul(mul(-2, a), b), mul(mul(-2, b), c)])))
      case 95: return mul(sum([pow(a, 2), pow(b, 2), neg(mul(a, c)), neg(mul(b, c)), mul(mul(-2, a), b)]), sum([pow(a, 2), pow(c, 2), neg(mul(a, b)), neg(mul(b, c)), mul(mul(-2, a), c)]))
      case 96: return mul(mul(mul(sum([pow(a, 2), pow(b, 2), pow(c, 2), mul(mul(-2, a), b), mul(mul(-2, b), c)]), sum([pow(a, 2), pow(b, 2), pow(c, 2), mul(mul(-2, a), c), mul(mul(-2, b), c)])), sum([pow(a, 2), pow(b, 2), neg(mul(a, c)), neg(mul(b, c)), mul(mul(-2, a), b)])), sum([pow(a, 2), pow(c, 2), neg(mul(a, b)), neg(mul(b, c)), mul(mul(-2, a), c)]))
      case 97: return mul(mul(mul(a, sum([a, neg(b), neg(c)])), sum([pow(a, 2), pow(b, 2), neg(mul(a, c)), neg(mul(b, c)), mul(mul(-2, a), b)])), sum([pow(a, 2), pow(c, 2), neg(mul(a, b)), neg(mul(b, c)), mul(mul(-2, a), c)]))
      case 98: return mul(sum([pow(a, 2), pow(b, 2), neg(mul(a, c)), neg(mul(b, c))]), sum([neg(pow(a, 2)), neg(pow(c, 2)), mul(a, b), mul(b, c)]))
      case 99: return mul(sum([a, neg(c)]), sum([b, neg(a)]))
      case 107: return mul(mul(mul(pow(sum([a, b, neg(c)]), 2), pow(sum([a, c, neg(b)]), 2)), sum([a, neg(c)])), sum([b, neg(a)]))
      case 110: return neg(mul(mul(a, sum([a, neg(b)])), sum([a, neg(c)])))
      case 111: return mul(mul(a, sum([a, b, mul(-2, c)])), sum([a, c, mul(-2, b)]))
      case 112: return mul(mul(mul(mul(a, sum([a, neg(b)])), sum([a, neg(c)])), sum([a, b, neg(c)])), sum([a, c, neg(b)]))
      case 113: return mul(sum([pow(b, 2), pow(c, 2), mul(-2, pow(a, 2)), mul(a, b), mul(a, c), mul(mul(-2, b), c)]), sum([pow(b, 3), pow(c, 3), mul(b, pow(a, 2)), mul(c, pow(a, 2)), neg(mul(b, pow(c, 2))), neg(mul(c, pow(b, 2))), mul(mul(-2, a), pow(b, 2)), mul(mul(-2, a), pow(c, 2)), mul(mul(mul(2, a), b), c)]))
      case 114: return mul(sum([pow(b, 2), pow(c, 2), neg(mul(a, b)), neg(mul(a, c))]), sum([pow(b, 2), pow(c, 2), mul(2, pow(a, 2)), neg(mul(a, b)), neg(mul(a, c)), mul(mul(-2, b), c)]))
      case 115: return pow(sum([b, neg(c)]), 2)
      case 125: return neg(mul(pow(sum([b, neg(c)]), 2), sum([a, neg(b), neg(c)])))
      case 128: return mul(mul(sum([pow(b, 2), pow(c, 2), neg(mul(a, b)), neg(mul(a, c)), mul(mul(-2, b), c)]), sum([pow(a, 2), pow(b, 2), pow(c, 2), mul(b, c), mul(mul(-2, a), b), mul(mul(-2, a), c)])), sum([pow(b, 4), pow(c, 4), mul(2, pow(a, 4)), mul(mul(-4, b), pow(a, 3)), mul(mul(-4, b), pow(c, 3)), mul(mul(-4, c), pow(a, 3)), mul(mul(-4, c), pow(b, 3)), mul(mul(-2, a), pow(b, 3)), mul(mul(-2, a), pow(c, 3)), mul(mul(3, pow(a, 2)), pow(b, 2)), mul(mul(3, pow(a, 2)), pow(c, 2)), mul(mul(6, pow(b, 2)), pow(c, 2)), mul(mul(mul(2, a), b), pow(c, 2)), mul(mul(mul(2, a), c), pow(b, 2))]))
      case 129: return mul(mul(mul(a, sum([neg(pow(b, 2)), neg(pow(c, 2)), mul(a, b), mul(a, c), mul(mul(2, b), c)])), sum([pow(a, 4), mul(b, pow(c, 3)), mul(c, pow(b, 3)), mul(pow(a, 2), pow(b, 2)), mul(pow(a, 2), pow(c, 2)), mul(mul(-2, b), pow(a, 3)), mul(mul(-2, c), pow(a, 3)), mul(mul(-2, pow(b, 2)), pow(c, 2)), mul(mul(b, c), pow(a, 2))])), sum([pow(b, 6), pow(c, 6), mul(pow(a, 4), pow(b, 2)), mul(pow(a, 4), pow(c, 2)), mul(pow(b, 2), pow(c, 4)), mul(pow(b, 4), pow(c, 2)), mul(mul(-4, a), pow(b, 5)), mul(mul(-4, a), pow(c, 5)), mul(mul(-4, pow(a, 3)), pow(b, 3)), mul(mul(-4, pow(a, 3)), pow(c, 3)), mul(mul(-2, b), pow(c, 5)), mul(mul(-2, c), pow(b, 5)), mul(mul(6, pow(a, 2)), pow(b, 4)), mul(mul(6, pow(a, 2)), pow(c, 4)), mul(mul(mul(-2, b), pow(a, 2)), pow(c, 3)), mul(mul(mul(-2, c), pow(a, 2)), pow(b, 3)), mul(mul(mul(-2, pow(a, 2)), pow(b, 2)), pow(c, 2)), mul(mul(mul(4, a), b), pow(c, 4)), mul(mul(mul(4, a), c), pow(b, 4))]))
      case 130: return neg(mul(mul(mul(mul(a, pow(sum([b, neg(c)]), 2)), pow(sum([a, neg(b), neg(c)]), 2)), sum([neg(pow(b, 2)), neg(pow(c, 2)), mul(a, b), mul(a, c), mul(mul(2, b), c)])), sum([pow(a, 4), mul(pow(a, 2), pow(b, 2)), mul(pow(a, 2), pow(c, 2)), neg(mul(b, pow(c, 3))), neg(mul(c, pow(b, 3))), mul(mul(-2, b), pow(a, 3)), mul(mul(-2, c), pow(a, 3)), mul(mul(2, pow(b, 2)), pow(c, 2)), mul(mul(mul(3, b), c), pow(a, 2))])))
      case 131: return mul(mul(sum([a, neg(b), neg(c)]), sum([pow(b, 3), pow(c, 3), mul(b, pow(a, 2)), mul(c, pow(a, 2)), neg(mul(b, pow(c, 2))), neg(mul(c, pow(b, 2))), mul(mul(-2, a), pow(b, 2)), mul(mul(-2, a), pow(c, 2)), mul(mul(mul(2, a), b), c)])), sum([pow(b, 4), pow(c, 4), mul(2, pow(a, 4)), mul(pow(a, 2), pow(b, 2)), mul(pow(a, 2), pow(c, 2)), neg(mul(a, pow(b, 3))), neg(mul(a, pow(c, 3))), mul(mul(-4, b), pow(c, 3)), mul(mul(-4, c), pow(b, 3)), mul(mul(-3, b), pow(a, 3)), mul(mul(-3, c), pow(a, 3)), mul(mul(6, pow(b, 2)), pow(c, 2)), mul(mul(a, b), pow(c, 2)), mul(mul(a, c), pow(b, 2)), mul(mul(mul(2, b), c), pow(a, 2))]))
      case 132: return mul(mul(mul(sum([a, b, neg(c)]), sum([b, neg(a), neg(c)])), sum([neg(pow(b, 2)), neg(pow(c, 2)), mul(a, b), mul(a, c)])), sum([neg(pow(b, 3)), neg(pow(c, 3)), mul(2, pow(a, 3)), mul(b, pow(c, 2)), mul(c, pow(b, 2)), neg(mul(b, pow(a, 2))), neg(mul(c, pow(a, 2)))]))
      case 133: return mul(mul(mul(sum([a, b, neg(c)]), sum([a, c, neg(b)])), sum([neg(pow(b, 2)), neg(pow(c, 2)), mul(2, pow(a, 2)), neg(mul(a, b)), neg(mul(a, c)), mul(mul(2, b), c)])), sum([neg(pow(b, 4)), neg(pow(c, 4)), mul(b, pow(a, 3)), mul(c, pow(a, 3)), mul(mul(-3, pow(a, 2)), pow(b, 2)), mul(mul(-3, pow(a, 2)), pow(c, 2)), mul(mul(-2, b), pow(c, 3)), mul(mul(-2, c), pow(b, 3)), mul(mul(3, a), pow(b, 3)), mul(mul(3, a), pow(c, 3)), mul(mul(6, pow(b, 2)), pow(c, 2)), mul(mul(mul(-3, a), b), pow(c, 2)), mul(mul(mul(-3, a), c), pow(b, 2)), mul(mul(mul(4, b), c), pow(a, 2))]))
      case 134: return mul(mul(mul(mul(a, pow(sum([b, neg(c)]), 2)), pow(sum([pow(a, 2), pow(b, 2), pow(c, 2), mul(mul(-2, a), b), mul(mul(-2, a), c)]), 2)), sum([neg(pow(b, 2)), neg(pow(c, 2)), mul(a, b), mul(a, c), mul(mul(2, b), c)])), sum([pow(a, 6), mul(pow(a, 2), pow(b, 4)), mul(pow(a, 2), pow(c, 4)), neg(mul(b, pow(c, 5))), neg(mul(c, pow(b, 5))), mul(mul(-6, pow(b, 3)), pow(c, 3)), mul(mul(-4, b), pow(a, 5)), mul(mul(-4, c), pow(a, 5)), mul(mul(-4, pow(a, 3)), pow(b, 3)), mul(mul(-4, pow(a, 3)), pow(c, 3)), mul(mul(4, pow(b, 2)), pow(c, 4)), mul(mul(4, pow(b, 4)), pow(c, 2)), mul(mul(6, pow(a, 4)), pow(b, 2)), mul(mul(6, pow(a, 4)), pow(c, 2)), mul(mul(mul(-4, b), pow(a, 2)), pow(c, 3)), mul(mul(mul(-4, c), pow(a, 2)), pow(b, 3)), mul(mul(mul(-2, a), pow(b, 2)), pow(c, 3)), mul(mul(mul(-2, a), pow(b, 3)), pow(c, 2)), mul(mul(mul(2, a), b), pow(c, 4)), mul(mul(mul(2, a), c), pow(b, 4)), mul(mul(mul(2, b), pow(a, 3)), pow(c, 2)), mul(mul(mul(2, c), pow(a, 3)), pow(b, 2)), mul(mul(mul(2, pow(a, 2)), pow(b, 2)), pow(c, 2)), mul(mul(mul(5, b), c), pow(a, 4))]))
      case 135: return neg(mul(mul(mul(mul(pow(sum([b, neg(c)]), 2), sum([a, b, neg(c)])), sum([a, c, neg(b)])), sum([pow(a, 2), pow(b, 2), pow(c, 2), mul(mul(-2, a), b), mul(mul(-2, a), c)])), sum([pow(a, 3), neg(pow(b, 3)), neg(pow(c, 3)), mul(b, pow(c, 2)), mul(c, pow(b, 2)), mul(mul(-3, b), pow(a, 2)), mul(mul(-3, c), pow(a, 2)), mul(mul(3, a), pow(b, 2)), mul(mul(3, a), pow(c, 2)), mul(mul(mul(-2, a), b), c)])))
      case 136: return mul(mul(mul(pow(sum([b, neg(c)]), 2), sum([a, b, neg(c)])), sum([a, c, neg(b)])), sum([pow(a, 2), pow(b, 2), pow(c, 2), mul(mul(-2, a), b), mul(mul(-2, a), c)]))
      case 137: return neg(mul(mul(pow(sum([b, neg(c)]), 2), sum([neg(pow(b, 2)), neg(pow(c, 2)), mul(a, b), mul(a, c), mul(mul(2, b), c)])), sum([pow(a, 2), pow(b, 2), pow(c, 2), neg(mul(b, c)), mul(mul(-2, a), b), mul(mul(-2, a), c)])))
      case 138: return mul(mul(mul(mul(sum([a, b, neg(c)]), sum([a, c, neg(b)])), sum([neg(pow(b, 2)), neg(pow(c, 2)), mul(a, b), mul(a, c), mul(mul(2, b), c)])), sum([pow(a, 4), pow(b, 4), pow(c, 4), mul(b, pow(c, 3)), mul(c, pow(b, 3)), mul(mul(-4, pow(b, 2)), pow(c, 2)), mul(mul(-2, a), pow(b, 3)), mul(mul(-2, a), pow(c, 3)), mul(mul(-2, b), pow(a, 3)), mul(mul(-2, c), pow(a, 3)), mul(mul(2, pow(a, 2)), pow(b, 2)), mul(mul(2, pow(a, 2)), pow(c, 2)), neg(mul(mul(b, c), pow(a, 2))), mul(mul(mul(2, a), b), pow(c, 2)), mul(mul(mul(2, a), c), pow(b, 2))])), sum([neg(pow(b, 4)), neg(pow(c, 4)), mul(2, pow(a, 4)), mul(pow(a, 2), pow(b, 2)), mul(pow(a, 2), pow(c, 2)), mul(mul(-4, b), pow(a, 3)), mul(mul(-4, c), pow(a, 3)), mul(mul(-2, pow(b, 2)), pow(c, 2)), mul(mul(2, a), pow(b, 3)), mul(mul(2, a), pow(c, 3)), mul(mul(2, b), pow(c, 3)), mul(mul(2, c), pow(b, 3)), mul(mul(mul(-2, a), b), pow(c, 2)), mul(mul(mul(-2, a), c), pow(b, 2)), mul(mul(mul(4, b), c), pow(a, 2))]))
      case 139: return neg(mul(mul(mul(mul(mul(pow(sum([b, neg(c)]), 2), sum([a, b, neg(c)])), sum([a, c, neg(b)])), sum([pow(a, 2), pow(b, 2), pow(c, 2), mul(mul(-2, a), b), mul(mul(-2, a), c)])), sum([neg(pow(b, 2)), neg(pow(c, 2)), mul(a, b), mul(a, c), mul(mul(2, b), c)])), sum([pow(a, 6), pow(b, 6), pow(c, 6), mul(mul(-8, pow(a, 3)), pow(b, 3)), mul(mul(-8, pow(a, 3)), pow(c, 3)), mul(mul(-4, a), pow(b, 5)), mul(mul(-4, a), pow(c, 5)), mul(mul(-4, b), pow(a, 5)), mul(mul(-4, c), pow(a, 5)), mul(mul(-3, b), pow(c, 5)), mul(mul(-3, c), pow(b, 5)), mul(mul(-2, pow(b, 3)), pow(c, 3)), mul(mul(3, pow(b, 2)), pow(c, 4)), mul(mul(3, pow(b, 4)), pow(c, 2)), mul(mul(7, pow(a, 2)), pow(b, 4)), mul(mul(7, pow(a, 2)), pow(c, 4)), mul(mul(7, pow(a, 4)), pow(b, 2)), mul(mul(7, pow(a, 4)), pow(c, 2)), mul(mul(mul(-10, b), pow(a, 3)), pow(c, 2)), mul(mul(mul(-10, c), pow(a, 3)), pow(b, 2)), mul(mul(mul(-2, a), pow(b, 2)), pow(c, 3)), mul(mul(mul(-2, a), pow(b, 3)), pow(c, 2)), mul(mul(mul(2, pow(a, 2)), pow(b, 2)), pow(c, 2)), mul(mul(mul(6, a), b), pow(c, 4)), mul(mul(mul(6, a), c), pow(b, 4)), mul(mul(mul(11, b), c), pow(a, 4))])))
      case 140: return sum([neg(pow(b, 2)), neg(pow(c, 2)), mul(-2, pow(a, 2)), mul(mul(2, b), c), mul(mul(3, a), b), mul(mul(3, a), c)])
      case 141: return sum([b, c])
      case 143: return neg(mul(mul(a, sum([neg(pow(b, 2)), neg(pow(c, 2)), mul(a, b), mul(a, c), mul(mul(2, b), c)])), sum([pow(a, 2), pow(b, 2), pow(c, 2), neg(mul(b, c)), mul(mul(-2, a), b), mul(mul(-2, a), c)])))
      case 146: return sum([pow(b, 5), pow(c, 5), neg(pow(a, 5)), mul(a, pow(b, 4)), mul(a, pow(c, 4)), neg(mul(b, pow(a, 4))), neg(mul(c, pow(a, 4))), mul(mul(-8, pow(a, 2)), pow(b, 3)), mul(mul(-8, pow(a, 2)), pow(c, 3)), mul(mul(-3, b), pow(c, 4)), mul(mul(-3, c), pow(b, 4)), mul(mul(2, pow(b, 2)), pow(c, 3)), mul(mul(2, pow(b, 3)), pow(c, 2)), mul(mul(8, pow(a, 3)), pow(b, 2)), mul(mul(8, pow(a, 3)), pow(c, 2)), mul(mul(mul(-16, a), pow(b, 2)), pow(c, 2)), mul(mul(mul(-9, b), c), pow(a, 3)), mul(mul(mul(6, b), pow(a, 2)), pow(c, 2)), mul(mul(mul(6, c), pow(a, 2)), pow(b, 2)), mul(mul(mul(7, a), b), pow(c, 3)), mul(mul(mul(7, a), c), pow(b, 3))])
      case 147: return sum([pow(a, 4), neg(pow(b, 4)), neg(pow(c, 4)), mul(a, pow(b, 3)), mul(a, pow(c, 3)), mul(b, pow(a, 3)), mul(b, pow(c, 3)), mul(c, pow(a, 3)), mul(c, pow(b, 3)), mul(mul(-2, pow(a, 2)), pow(b, 2)), mul(mul(-2, pow(a, 2)), pow(c, 2)), mul(mul(a, b), pow(c, 2)), mul(mul(a, c), pow(b, 2)), mul(mul(mul(-3, b), c), pow(a, 2))])
      case 148: return sum([pow(a, 2), neg(pow(b, 2)), neg(pow(c, 2)), neg(mul(a, b)), neg(mul(a, c)), mul(mul(3, b), c)])
      case 154: return neg(mul(a, sum([neg(pow(b, 2)), neg(pow(c, 2)), mul(3, pow(a, 2)), mul(mul(-2, a), b), mul(mul(-2, a), c), mul(mul(2, b), c)])))
      case 155: return mul(mul(a, sum([a, neg(b), neg(c)])), sum([pow(a, 3), neg(pow(b, 3)), neg(pow(c, 3)), mul(b, pow(c, 2)), mul(c, pow(b, 2)), mul(mul(-3, b), pow(a, 2)), mul(mul(-3, c), pow(a, 2)), mul(mul(3, a), pow(b, 2)), mul(mul(3, a), pow(c, 2)), mul(mul(mul(-2, a), b), c)]))
      case 157: return mul(a, sum([pow(a, 3), neg(pow(b, 3)), neg(pow(c, 3)), mul(a, pow(b, 2)), mul(a, pow(c, 2)), mul(b, pow(c, 2)), mul(c, pow(b, 2)), neg(mul(b, pow(a, 2))), neg(mul(c, pow(a, 2)))]))
      case 159: return neg(mul(a, sum([pow(a, 3), neg(pow(b, 3)), neg(pow(c, 3)), mul(b, pow(a, 2)), mul(b, pow(c, 2)), mul(c, pow(a, 2)), mul(c, pow(b, 2)), neg(mul(a, pow(b, 2))), neg(mul(a, pow(c, 2))), mul(mul(mul(-2, a), b), c)])))
      case 160: return neg(mul(pow(a, 2), sum([neg(pow(b, 2)), neg(pow(c, 2)), mul(a, b), mul(a, c), neg(mul(b, c))])))
      case 161: return neg(mul(a, sum([pow(a, 5), neg(pow(b, 5)), neg(pow(c, 5)), mul(a, pow(b, 4)), mul(a, pow(c, 4)), neg(mul(b, pow(a, 4))), neg(mul(c, pow(a, 4))), mul(mul(-2, pow(a, 3)), pow(b, 2)), mul(mul(-2, pow(a, 3)), pow(c, 2)), mul(mul(-2, pow(b, 2)), pow(c, 3)), mul(mul(-2, pow(b, 3)), pow(c, 2)), mul(mul(2, pow(a, 2)), pow(b, 3)), mul(mul(2, pow(a, 2)), pow(c, 3)), mul(mul(3, b), pow(c, 4)), mul(mul(3, c), pow(b, 4)), mul(mul(mul(-2, a), b), pow(c, 3)), mul(mul(mul(-2, a), c), pow(b, 3)), mul(mul(mul(-2, b), c), pow(a, 3)), mul(mul(mul(2, a), pow(b, 2)), pow(c, 2)), mul(mul(mul(2, b), pow(a, 2)), pow(c, 2)), mul(mul(mul(2, c), pow(a, 2)), pow(b, 2))])))
      case 182: return neg(mul(a, sum([pow(a, 2), neg(mul(a, b)), neg(mul(a, c)), mul(mul(-2, b), c)])))
      case 183: return sum([neg(pow(a, 2)), mul(a, b), mul(a, c), mul(mul(2, b), c)])
      case 184: return neg(mul(pow(a, 2), sum([a, neg(b), neg(c)])))
      case 185: return neg(mul(mul(a, sum([a, neg(b), neg(c)])), sum([pow(b, 3), pow(c, 3), mul(b, pow(a, 2)), mul(c, pow(a, 2)), neg(mul(b, pow(c, 2))), neg(mul(c, pow(b, 2))), mul(mul(-2, a), pow(b, 2)), mul(mul(-2, a), pow(c, 2)), mul(mul(mul(4, a), b), c)])))
      case 186: return neg(mul(mul(mul(a, sum([a, b, neg(c)])), sum([a, c, neg(b)])), sum([pow(a, 2), pow(b, 2), pow(c, 2), mul(b, c), mul(mul(-2, a), b), mul(mul(-2, a), c)])))
      case 187: return mul(a, sum([neg(b), neg(c), mul(2, a)]))
      case 193: return sum([neg(b), neg(c), mul(3, a)])
      case 194: return sum([mul(a, b), mul(a, c), neg(mul(b, c))])
      case 195: return neg(mul(a, sum([pow(a, 4), pow(b, 4), pow(c, 4), mul(mul(-4, a), pow(b, 3)), mul(mul(-4, a), pow(c, 3)), mul(mul(-4, b), pow(a, 3)), mul(mul(-4, c), pow(a, 3)), mul(mul(-2, b), pow(c, 3)), mul(mul(-2, c), pow(b, 3)), mul(mul(2, pow(b, 2)), pow(c, 2)), mul(mul(6, pow(a, 2)), pow(b, 2)), mul(mul(6, pow(a, 2)), pow(c, 2)), mul(mul(a, b), pow(c, 2)), mul(mul(a, c), pow(b, 2)), mul(mul(mul(5, b), c), pow(a, 2))])))
      default: throw new Error('Unsupported rational center.')
    }
  })
}

function localCenter(vertices: Triangle, index: number, root: CenterRoot): ComplexPoint {
  const p=vertices.map(affine), squared=vertices.map((_,i) => distanceSquared(vertices[(i+1)%3],vertices[(i+2)%3]))
  const d=squared.map((a,i) => sub(add(squared[(i+1)%3],squared[(i+2)%3]),a))
  const determinant=sub(mul(sub(p[1][0],p[0][0]),sub(p[2][1],p[0][1])),mul(sub(p[1][1],p[0][1]),sub(p[2][0],p[0][0])))
  if (equilateralUndefined.has(index) && abs(sub(squared[0],squared[1]))+abs(sub(squared[1],squared[2])) <= 128*Number.EPSILON*Math.max(...squared.map(abs))) {
    throw new Error('Triangle center is indeterminate for an equilateral triangle.')
  }
  const subIndex=medial.get(index)
  if (subIndex) return localCenter([middle(vertices[1],vertices[2]),middle(vertices[2],vertices[0]),middle(vertices[0],vertices[1])],subIndex,
    (z,key) => root(z,`medial/${key}`))
  const pair=reflected.get(index)
  if (pair) return combine(localCenter(vertices,pair[0],root),localCenter(vertices,pair[1],root),-1,2)
  if (index === 156) return middle(localCenter(vertices,26,root),localCenter(vertices,155,root))
  if (index === 2) return barycentric(vertices,[1,1,1])
  if ([3,4,5,20,30].includes(index)) {
    const o=circumcenter(vertices)
    if (index === 3) return o
    const h=combine(barycentric(vertices,[1,1,1]),o,3,-2)
    if (index === 4) return h
    if (index === 5) return middle(o,h)
    if (index === 20) return combine(h,o,-1,2)
    return homogeneous(sub(mul(h[0],o[2]),mul(o[0],h[2])),sub(mul(h[1],o[2]),mul(o[1],h[2])),0)
  }
  const rational=rationalWeights(squared,index)
  if (rational) return barycentric(vertices,rational)
  const area=areaCenterIndices.includes(index) ? root(mul(determinant,determinant),'area') : c(0)
  if (index === 13 || index === 14 || index === 17 || index === 18) {
    const denominator=d.map(value => index === 13 || index === 14 ?
      add(mul(Math.sqrt(3),value),mul(index===13?2:-2,area)) :
      add(mul(2*Math.sqrt(3),area),index===17?value:neg(value)))
    return barycentric(vertices,denominator.map((_,i) => mul(denominator[(i+1)%3],denominator[(i+2)%3])))
  }
  if (index === 15 || index === 16 || index === 61 || index === 62) {
    return barycentric(vertices,squared.map((value,i) => mul(value,index === 15 || index === 16 ?
      add(mul(2,area),mul(index===15?Math.sqrt(3):-Math.sqrt(3),d[i])) :
      add(mul(2*Math.sqrt(3),area),index===61?d[i]:neg(d[i])))))
  }
  const sides=squared.map((value,i) => root(value,`side${i}`))
  const [a,b,z]=sides, perimeter=sum(sides)
  if (index === 1) return barycentric(vertices,sides)
  if (index === 7) return barycentric(vertices,[mul(sub(add(z,a),b),sub(add(a,b),z)),mul(sub(add(a,b),z),sub(add(b,z),a)),mul(sub(add(b,z),a),sub(add(z,a),b))])
  if (index === 8) return barycentric(vertices,sides.map(value => sub(perimeter,mul(2,value))))
  if (index === 9) return barycentric(vertices,sides.map(value => mul(value,sub(perimeter,mul(2,value)))))
  if (index === 10) return localCenter([middle(vertices[1],vertices[2]),middle(vertices[2],vertices[0]),middle(vertices[0],vertices[1])],1,
    (value,key) => root(value,`medial/${key}`))
  if (index === 40) return combine(localCenter(vertices,1,root),circumcenter(vertices),-1,2)
  if (index === 21) {
    const denominators=sides.map(value => sub(perimeter,value))
    return barycentric(vertices,sides.map((value,i) => mul(mul(value,sub(perimeter,mul(2,value))),mul(denominators[(i+1)%3],denominators[(i+2)%3]))))
  }
  if (index < 26) return barycentric(vertices,earlyWeights(sides,d,index))
  return barycentric(vertices,catalogWeights(sides,area,index,root))
}

function earlyWeights(sides: readonly Complex[], d: readonly Complex[], index: number): Complex[] {
  return sides.map((a,i) => {
    const j=(i+1)%3,k=(i+2)%3,b=sides[j],c=sides[k]
    switch (index) {
      case 11: return mul(sub(add(b,c),a),pow(sub(b,c),2))
      case 12: return mul(mul(pow(add(b,c),2),sub(add(c,a),b)),sub(add(a,b),c))
      case 19: return mul(mul(a,d[j]),d[k])
      default: throw new Error('Unsupported triangle center.')
    }
  })
}

/* Remaining ETC weights are polynomials in the selected side roots,
 * twice-area root, and half-angle cosine roots. Clearing their denominators
 * first extends simple branched constructions to isotropic side lengths. */
const halfAngleCenterIndices = [164, 166, 167, 168, 173, 174, 175, 176, 177, 178, 179, 180, 188]
const areaCenterIndices = [13, 14, 15, 16, 17, 18, 61, 62, 168]
function catalogWeights(sides: readonly Complex[], D: Complex, index: number, root: CenterRoot): Complex[] {
  const halves=halfAngleCenterIndices.includes(index) ? sides.map((a,i) => {
    const b=sides[(i+1)%3], c=sides[(i+2)%3]
    if (!abs(mul(b,c))) throw new Error('Triangle center half-angle chart is undefined for an isotropic side.')
    return root(div(sub(pow(add(b,c),2),mul(a,a)),mul(4,mul(b,c))),`cosHalf${i}`)
  }) : [c(1),c(1),c(1)]
  return sides.map((a,i) => {
    const b=sides[(i+1)%3], c=sides[(i+2)%3], h0=halves[i], h1=halves[(i+1)%3], h2=halves[(i+2)%3]
    switch (index) {
      case 27: return mul(mul(mul(sum([a, c]), sum([neg(a), neg(b)])), sum([pow(a, 2), pow(b, 2), neg(pow(c, 2))])), sum([pow(a, 2), pow(c, 2), neg(pow(b, 2))]))
      case 28: return neg(mul(mul(mul(mul(a, sum([a, b])), sum([a, c])), sum([pow(a, 2), pow(b, 2), neg(pow(c, 2))])), sum([pow(a, 2), pow(c, 2), neg(pow(b, 2))])))
      case 29: return mul(mul(mul(mul(sum([a, c]), sum([neg(a), neg(b)])), sum([a, neg(b), neg(c)])), sum([pow(a, 2), pow(b, 2), neg(pow(c, 2))])), sum([pow(a, 2), pow(c, 2), neg(pow(b, 2))]))
      case 31: return pow(a, 3)
      case 33: return mul(mul(mul(a, sum([a, neg(b), neg(c)])), sum([pow(a, 2), pow(b, 2), neg(pow(c, 2))])), sum([pow(a, 2), pow(c, 2), neg(pow(b, 2))]))
      case 34: return neg(mul(mul(mul(mul(a, sum([a, b, neg(c)])), sum([a, c, neg(b)])), sum([pow(a, 2), pow(b, 2), neg(pow(c, 2))])), sum([pow(a, 2), pow(c, 2), neg(pow(b, 2))])))
      case 35: return neg(mul(pow(a, 2), sum([pow(a, 2), neg(pow(b, 2)), neg(pow(c, 2)), neg(mul(b, c))])))
      case 36: return mul(pow(a, 2), sum([pow(a, 2), neg(pow(b, 2)), neg(pow(c, 2)), mul(b, c)]))
      case 37: return mul(a, sum([b, c]))
      case 38: return mul(a, sum([pow(b, 2), pow(c, 2)]))
      case 41: return neg(mul(pow(a, 3), sum([a, neg(b), neg(c)])))
      case 42: return mul(pow(a, 2), sum([b, c]))
      case 43: return mul(a, sum([mul(a, b), mul(a, c), neg(mul(b, c))]))
      case 44: return neg(mul(a, sum([neg(b), neg(c), mul(2, a)])))
      case 45: return neg(mul(a, sum([a, mul(-2, b), mul(-2, c)])))
      case 46: return mul(a, sum([pow(a, 3), neg(pow(b, 3)), neg(pow(c, 3)), mul(b, pow(a, 2)), mul(b, pow(c, 2)), mul(c, pow(a, 2)), mul(c, pow(b, 2)), neg(mul(a, pow(b, 2))), neg(mul(a, pow(c, 2)))]))
      case 47: return mul(pow(a, 3), sum([pow(a, 4), pow(b, 4), pow(c, 4), mul(mul(-2, pow(a, 2)), pow(b, 2)), mul(mul(-2, pow(a, 2)), pow(c, 2))]))
      case 48: return neg(mul(pow(a, 3), sum([pow(a, 2), neg(pow(b, 2)), neg(pow(c, 2))])))
      case 55: return neg(mul(pow(a, 2), sum([a, neg(b), neg(c)])))
      case 56: return neg(mul(mul(pow(a, 2), sum([a, b, neg(c)])), sum([a, c, neg(b)])))
      case 57: return neg(mul(mul(a, sum([a, b, neg(c)])), sum([a, c, neg(b)])))
      case 58: return mul(mul(pow(a, 2), sum([a, b])), sum([a, c]))
      case 59: return neg(mul(mul(mul(mul(pow(a, 2), pow(sum([a, neg(b)]), 2)), pow(sum([a, neg(c)]), 2)), sum([a, b, neg(c)])), sum([a, c, neg(b)])))
      case 60: return mul(mul(mul(pow(a, 2), pow(sum([a, b]), 2)), pow(sum([a, c]), 2)), sum([a, neg(b), neg(c)]))
      case 63: return neg(mul(a, sum([pow(a, 2), neg(pow(b, 2)), neg(pow(c, 2))])))
      case 65: return mul(mul(mul(a, sum([b, c])), sum([a, b, neg(c)])), sum([a, c, neg(b)]))
      case 71: return neg(mul(mul(pow(a, 2), sum([b, c])), sum([pow(a, 2), neg(pow(b, 2)), neg(pow(c, 2))])))
      case 72: return neg(mul(mul(a, sum([b, c])), sum([pow(a, 2), neg(pow(b, 2)), neg(pow(c, 2))])))
      case 73: return neg(mul(mul(mul(mul(pow(a, 2), sum([b, c])), sum([a, b, neg(c)])), sum([a, c, neg(b)])), sum([pow(a, 2), neg(pow(b, 2)), neg(pow(c, 2))])))
      case 75: return mul(b, c)
      case 77: return mul(mul(mul(a, sum([a, b, neg(c)])), sum([a, c, neg(b)])), sum([pow(a, 2), neg(pow(b, 2)), neg(pow(c, 2))]))
      case 78: return neg(mul(mul(a, sum([a, neg(b), neg(c)])), sum([pow(a, 2), neg(pow(b, 2)), neg(pow(c, 2))])))
      case 79: return mul(sum([pow(a, 2), pow(c, 2), neg(pow(b, 2)), mul(a, c)]), sum([pow(c, 2), neg(pow(a, 2)), neg(pow(b, 2)), neg(mul(a, b))]))
      case 80: return mul(sum([pow(a, 2), pow(b, 2), neg(pow(c, 2)), neg(mul(a, b))]), sum([pow(a, 2), pow(c, 2), neg(pow(b, 2)), neg(mul(a, c))]))
      case 81: return mul(mul(a, sum([a, b])), sum([a, c]))
      case 82: return mul(mul(a, sum([pow(a, 2), pow(b, 2)])), sum([pow(a, 2), pow(c, 2)]))
      case 84: return mul(mul(a, sum([pow(a, 3), pow(b, 3), neg(pow(c, 3)), mul(c, pow(a, 2)), mul(c, pow(b, 2)), neg(mul(a, pow(b, 2))), neg(mul(a, pow(c, 2))), neg(mul(b, pow(a, 2))), neg(mul(b, pow(c, 2))), mul(mul(mul(2, a), b), c)])), sum([pow(a, 3), pow(c, 3), neg(pow(b, 3)), mul(b, pow(a, 2)), mul(b, pow(c, 2)), neg(mul(a, pow(b, 2))), neg(mul(a, pow(c, 2))), neg(mul(c, pow(a, 2))), neg(mul(c, pow(b, 2))), mul(mul(mul(2, a), b), c)]))
      case 85: return neg(mul(mul(mul(b, c), sum([a, b, neg(c)])), sum([a, c, neg(b)])))
      case 86: return mul(sum([a, b]), sum([a, c]))
      case 87: return neg(mul(mul(a, sum([mul(a, b), mul(b, c), neg(mul(a, c))])), sum([mul(a, b), neg(mul(a, c)), neg(mul(b, c))])))
      case 88: return neg(mul(mul(a, sum([a, b, mul(-2, c)])), sum([a, c, mul(-2, b)])))
      case 89: return neg(mul(mul(a, sum([neg(b), mul(2, a), mul(2, c)])), sum([neg(c), mul(2, a), mul(2, b)])))
      case 90: return mul(mul(a, sum([pow(a, 3), pow(b, 3), neg(pow(c, 3)), mul(c, pow(a, 2)), mul(c, pow(b, 2)), neg(mul(a, pow(b, 2))), neg(mul(a, pow(c, 2))), neg(mul(b, pow(a, 2))), neg(mul(b, pow(c, 2)))])), sum([pow(a, 3), pow(c, 3), neg(pow(b, 3)), mul(b, pow(a, 2)), mul(b, pow(c, 2)), neg(mul(a, pow(b, 2))), neg(mul(a, pow(c, 2))), neg(mul(c, pow(a, 2))), neg(mul(c, pow(b, 2)))]))
      case 91: return mul(mul(mul(b, c), sum([pow(a, 4), pow(b, 4), pow(c, 4), mul(mul(-2, pow(a, 2)), pow(b, 2)), mul(mul(-2, pow(b, 2)), pow(c, 2))])), sum([pow(a, 4), pow(b, 4), pow(c, 4), mul(mul(-2, pow(a, 2)), pow(c, 2)), mul(mul(-2, pow(b, 2)), pow(c, 2))]))
      case 92: return neg(mul(mul(mul(b, c), sum([pow(a, 2), pow(b, 2), neg(pow(c, 2))])), sum([pow(a, 2), pow(c, 2), neg(pow(b, 2))])))
      case 100: return mul(mul(a, sum([a, neg(b)])), sum([a, neg(c)]))
      case 101: return mul(mul(pow(a, 2), sum([a, neg(b)])), sum([a, neg(c)]))
      case 102: return mul(mul(pow(a, 2), sum([pow(a, 4), pow(b, 4), mul(-2, pow(c, 4)), mul(a, pow(c, 3)), mul(b, pow(c, 3)), mul(pow(a, 2), pow(c, 2)), mul(pow(b, 2), pow(c, 2)), neg(mul(c, pow(a, 3))), neg(mul(c, pow(b, 3))), mul(mul(-2, pow(a, 2)), pow(b, 2)), mul(mul(a, c), pow(b, 2)), mul(mul(b, c), pow(a, 2)), mul(mul(mul(-2, a), b), pow(c, 2))])), sum([pow(a, 4), pow(c, 4), mul(-2, pow(b, 4)), mul(a, pow(b, 3)), mul(c, pow(b, 3)), mul(pow(a, 2), pow(b, 2)), mul(pow(b, 2), pow(c, 2)), neg(mul(b, pow(a, 3))), neg(mul(b, pow(c, 3))), mul(mul(-2, pow(a, 2)), pow(c, 2)), mul(mul(a, b), pow(c, 2)), mul(mul(b, c), pow(a, 2)), mul(mul(mul(-2, a), c), pow(b, 2))]))
      case 103: return mul(mul(pow(a, 2), sum([pow(a, 3), pow(b, 3), mul(-2, pow(c, 3)), mul(a, pow(c, 2)), mul(b, pow(c, 2)), neg(mul(a, pow(b, 2))), neg(mul(b, pow(a, 2)))])), sum([pow(a, 3), pow(c, 3), mul(-2, pow(b, 3)), mul(a, pow(b, 2)), mul(c, pow(b, 2)), neg(mul(a, pow(c, 2))), neg(mul(c, pow(a, 2)))]))
      case 104: return mul(mul(a, sum([pow(a, 3), pow(b, 3), neg(mul(a, pow(b, 2))), neg(mul(a, pow(c, 2))), neg(mul(b, pow(a, 2))), neg(mul(b, pow(c, 2))), mul(mul(mul(2, a), b), c)])), sum([pow(a, 3), pow(c, 3), neg(mul(a, pow(b, 2))), neg(mul(a, pow(c, 2))), neg(mul(c, pow(a, 2))), neg(mul(c, pow(b, 2))), mul(mul(mul(2, a), b), c)]))
      case 105: return neg(mul(mul(a, sum([pow(a, 2), pow(b, 2), neg(mul(a, c)), neg(mul(b, c))])), sum([pow(a, 2), pow(c, 2), neg(mul(a, b)), neg(mul(b, c))])))
      case 106: return mul(mul(pow(a, 2), sum([a, b, mul(-2, c)])), sum([a, c, mul(-2, b)]))
      case 108: return neg(mul(mul(mul(mul(mul(mul(a, sum([a, neg(b)])), sum([a, neg(c)])), sum([a, b, neg(c)])), sum([a, c, neg(b)])), sum([pow(a, 2), pow(b, 2), neg(pow(c, 2))])), sum([pow(a, 2), pow(c, 2), neg(pow(b, 2))])))
      case 109: return neg(mul(mul(mul(mul(pow(a, 2), sum([a, neg(b)])), sum([a, neg(c)])), sum([a, b, neg(c)])), sum([a, c, neg(b)])))
      case 116: return neg(mul(pow(sum([b, neg(c)]), 2), sum([neg(pow(b, 2)), neg(pow(c, 2)), mul(a, b), mul(a, c), neg(mul(b, c))])))
      case 142: return sum([neg(pow(b, 2)), neg(pow(c, 2)), mul(a, b), mul(a, c), mul(mul(2, b), c)])
      case 144: return sum([neg(pow(b, 2)), neg(pow(c, 2)), mul(3, pow(a, 2)), mul(mul(-2, a), b), mul(mul(-2, a), c), mul(mul(2, b), c)])
      case 145: return sum([neg(b), neg(c), mul(3, a)])
      case 158: return mul(mul(mul(b, c), pow(sum([pow(a, 2), pow(b, 2), neg(pow(c, 2))]), 2)), pow(sum([pow(a, 2), pow(c, 2), neg(pow(b, 2))]), 2))
      case 162: return mul(mul(mul(mul(mul(mul(a, sum([a, b])), sum([a, c])), sum([a, neg(b)])), sum([a, neg(c)])), sum([pow(a, 2), pow(b, 2), neg(pow(c, 2))])), sum([pow(a, 2), pow(c, 2), neg(pow(b, 2))]))
      case 163: return neg(mul(mul(mul(mul(pow(a, 3), sum([a, b])), sum([a, c])), sum([a, neg(b)])), sum([a, neg(c)])))
      case 164: return mul(a, sum([mul(mul(b, h0), h2), mul(mul(c, h0), h1), neg(mul(mul(a, h1), h2))]))
      case 165: return mul(a, sum([neg(pow(b, 2)), neg(pow(c, 2)), mul(3, pow(a, 2)), mul(mul(-2, a), b), mul(mul(-2, a), c), mul(mul(2, b), c)]))
      case 166: return neg(mul(a, sum([mul(pow(a, 2), pow(h0, 2)), mul(pow(a, 2), pow(h1, 2)), mul(pow(a, 2), pow(h2, 2)), mul(pow(b, 2), pow(h0, 2)), mul(pow(b, 2), pow(h1, 2)), mul(pow(c, 2), pow(h0, 2)), mul(pow(c, 2), pow(h2, 2)), mul(mul(-3, pow(b, 2)), pow(h2, 2)), mul(mul(-3, pow(c, 2)), pow(h1, 2)), mul(mul(mul(-2, a), b), pow(h0, 2)), mul(mul(mul(-2, a), b), pow(h1, 2)), mul(mul(mul(-2, a), c), pow(h0, 2)), mul(mul(mul(-2, a), c), pow(h2, 2)), mul(mul(mul(-2, b), c), pow(h0, 2)), mul(mul(mul(-2, h0), h1), pow(a, 2)), mul(mul(mul(-2, h0), h1), pow(b, 2)), mul(mul(mul(-2, h0), h2), pow(a, 2)), mul(mul(mul(-2, h0), h2), pow(c, 2)), mul(mul(mul(-2, h1), h2), pow(a, 2)), mul(mul(mul(2, a), b), pow(h2, 2)), mul(mul(mul(2, a), c), pow(h1, 2)), mul(mul(mul(2, b), c), pow(h1, 2)), mul(mul(mul(2, b), c), pow(h2, 2)), mul(mul(mul(2, h0), h1), pow(c, 2)), mul(mul(mul(2, h0), h2), pow(b, 2)), mul(mul(mul(2, h1), h2), pow(b, 2)), mul(mul(mul(2, h1), h2), pow(c, 2)), mul(mul(mul(mul(-4, b), c), h1), h2), mul(mul(mul(mul(4, a), b), h0), h1), mul(mul(mul(mul(4, a), c), h0), h2)])))
      case 167: return mul(a, sum([mul(h0, pow(a, 2)), mul(h0, pow(b, 2)), mul(h0, pow(c, 2)), mul(h1, pow(a, 2)), mul(h1, pow(b, 2)), mul(h2, pow(a, 2)), mul(h2, pow(c, 2)), mul(mul(-3, h1), pow(c, 2)), mul(mul(-3, h2), pow(b, 2)), mul(mul(mul(-2, a), b), h0), mul(mul(mul(-2, a), b), h1), mul(mul(mul(-2, a), c), h0), mul(mul(mul(-2, a), c), h2), mul(mul(mul(-2, b), c), h0), mul(mul(mul(2, a), b), h2), mul(mul(mul(2, a), c), h1), mul(mul(mul(2, b), c), h1), mul(mul(mul(2, b), c), h2)]))
      case 168: return neg(mul(a, sum([mul(h1, pow(a, 4)), mul(h1, pow(b, 4)), mul(h1, pow(c, 4)), mul(h2, pow(a, 4)), mul(h2, pow(b, 4)), mul(h2, pow(c, 4)), neg(mul(h0, pow(a, 4))), neg(mul(h0, pow(b, 4))), neg(mul(h0, pow(c, 4))), mul(mul(mul(-2, h1), pow(a, 2)), pow(b, 2)), mul(mul(mul(-2, h1), pow(a, 2)), pow(c, 2)), mul(mul(mul(-2, h1), pow(b, 2)), pow(c, 2)), mul(mul(mul(-2, h2), pow(a, 2)), pow(b, 2)), mul(mul(mul(-2, h2), pow(a, 2)), pow(c, 2)), mul(mul(mul(-2, h2), pow(b, 2)), pow(c, 2)), mul(mul(mul(2, h0), pow(a, 2)), pow(b, 2)), mul(mul(mul(2, h0), pow(a, 2)), pow(c, 2)), mul(mul(mul(2, h0), pow(b, 2)), pow(c, 2)), mul(mul(mul(mul(mul(-8, D), a), b), h0), h2), mul(mul(mul(mul(mul(-8, D), a), c), h0), h1), mul(mul(mul(mul(mul(8, D), a), b), h1), h2), mul(mul(mul(mul(mul(8, D), a), c), h1), h2), mul(mul(mul(mul(mul(8, D), b), c), h0), h1), mul(mul(mul(mul(mul(8, D), b), c), h0), h2), mul(mul(mul(mul(mul(mul(-16, a), b), h0), h1), h2), pow(c, 2)), mul(mul(mul(mul(mul(mul(-16, a), c), h0), h1), h2), pow(b, 2)), mul(mul(mul(mul(mul(mul(16, b), c), h0), h1), h2), pow(a, 2))])))
      case 169: return mul(a, sum([pow(a, 3), neg(pow(b, 3)), neg(pow(c, 3)), mul(a, pow(b, 2)), mul(a, pow(c, 2)), mul(b, pow(c, 2)), mul(c, pow(b, 2)), neg(mul(b, pow(a, 2))), neg(mul(c, pow(a, 2)))]))
      case 170: return mul(a, sum([mul(a, pow(b, 5)), mul(a, pow(c, 5)), mul(b, pow(a, 5)), mul(c, pow(a, 5)), neg(mul(b, pow(c, 5))), neg(mul(c, pow(b, 5))), mul(mul(-6, pow(b, 3)), pow(c, 3)), mul(mul(-4, pow(a, 2)), pow(b, 4)), mul(mul(-4, pow(a, 2)), pow(c, 4)), mul(mul(-4, pow(a, 4)), pow(b, 2)), mul(mul(-4, pow(a, 4)), pow(c, 2)), mul(mul(4, pow(b, 2)), pow(c, 4)), mul(mul(4, pow(b, 4)), pow(c, 2)), mul(mul(6, pow(a, 3)), pow(b, 3)), mul(mul(6, pow(a, 3)), pow(c, 3)), mul(mul(a, b), pow(c, 4)), mul(mul(a, c), pow(b, 4)), neg(mul(mul(b, c), pow(a, 4))), mul(mul(mul(-2, a), pow(b, 2)), pow(c, 3)), mul(mul(mul(-2, a), pow(b, 3)), pow(c, 2)), mul(mul(mul(-2, b), pow(a, 3)), pow(c, 2)), mul(mul(mul(-2, c), pow(a, 3)), pow(b, 2)), mul(mul(mul(2, b), pow(a, 2)), pow(c, 3)), mul(mul(mul(2, c), pow(a, 2)), pow(b, 3)), mul(mul(mul(4, pow(a, 2)), pow(b, 2)), pow(c, 2))]))
      case 171: return mul(a, sum([pow(a, 2), mul(b, c)]))
      case 172: return mul(pow(a, 2), sum([pow(a, 2), mul(b, c)]))
      case 173: return neg(mul(a, sum([h0, neg(h1), neg(h2)])))
      case 174: return mul(mul(a, h1), h2)
      case 175: return neg(mul(mul(mul(a, h1), h2), sum([h0, neg(mul(h1, h2))])))
      case 176: return mul(mul(mul(a, h1), h2), sum([h0, mul(h1, h2)]))
      case 177: return mul(mul(mul(a, h1), h2), sum([h1, h2]))
      case 178: return sum([h1, h2])
      case 179: return mul(mul(a, pow(sum([1, h1]), 2)), pow(sum([1, h2]), 2))
      case 180: return neg(mul(mul(mul(a, sum([1, h1])), sum([1, h2])), sum([-4, pow(h0, 3), neg(pow(h1, 2)), neg(pow(h2, 2)), mul(-4, h1), mul(-4, h2), mul(3, pow(h0, 2)), neg(mul(h0, pow(h1, 2))), neg(mul(h0, pow(h2, 2))), mul(mul(-2, h0), h1), mul(mul(-2, h0), h2), mul(mul(-2, h1), h2)])))
      case 181: return mul(mul(mul(pow(a, 2), pow(sum([b, c]), 2)), sum([a, b, neg(c)])), sum([a, c, neg(b)]))
      case 188: return h0
      case 189: return mul(sum([pow(a, 3), pow(b, 3), neg(pow(c, 3)), mul(c, pow(a, 2)), mul(c, pow(b, 2)), neg(mul(a, pow(b, 2))), neg(mul(a, pow(c, 2))), neg(mul(b, pow(a, 2))), neg(mul(b, pow(c, 2))), mul(mul(mul(2, a), b), c)]), sum([pow(a, 3), pow(c, 3), neg(pow(b, 3)), mul(b, pow(a, 2)), mul(b, pow(c, 2)), neg(mul(a, pow(b, 2))), neg(mul(a, pow(c, 2))), neg(mul(c, pow(a, 2))), neg(mul(c, pow(b, 2))), mul(mul(mul(2, a), b), c)]))
      case 190: return mul(sum([a, neg(c)]), sum([b, neg(a)]))
      case 191: return neg(mul(a, sum([pow(a, 3), neg(pow(b, 3)), neg(pow(c, 3)), mul(b, pow(a, 2)), mul(c, pow(a, 2)), neg(mul(a, pow(b, 2))), neg(mul(a, pow(c, 2))), neg(mul(b, pow(c, 2))), neg(mul(c, pow(b, 2))), neg(mul(mul(a, b), c))])))
      case 192: return sum([mul(a, b), mul(a, c), neg(mul(b, c))])
      case 196: return mul(mul(mul(mul(sum([a, b, neg(c)]), sum([a, c, neg(b)])), sum([pow(a, 2), pow(b, 2), neg(pow(c, 2))])), sum([pow(a, 2), pow(c, 2), neg(pow(b, 2))])), sum([pow(a, 3), neg(pow(b, 3)), neg(pow(c, 3)), mul(b, pow(a, 2)), mul(b, pow(c, 2)), mul(c, pow(a, 2)), mul(c, pow(b, 2)), neg(mul(a, pow(b, 2))), neg(mul(a, pow(c, 2))), mul(mul(mul(-2, a), b), c)]))
      case 197: return mul(pow(a, 2), sum([pow(a, 4), neg(pow(b, 4)), neg(pow(c, 4)), mul(mul(2, pow(b, 2)), pow(c, 2)), mul(mul(mul(-2, a), b), pow(c, 2)), mul(mul(mul(-2, a), c), pow(b, 2)), mul(mul(mul(2, b), c), pow(a, 2))]))
      case 198: return mul(pow(a, 2), sum([pow(a, 3), neg(pow(b, 3)), neg(pow(c, 3)), mul(b, pow(a, 2)), mul(b, pow(c, 2)), mul(c, pow(a, 2)), mul(c, pow(b, 2)), neg(mul(a, pow(b, 2))), neg(mul(a, pow(c, 2))), mul(mul(mul(-2, a), b), c)]))
      case 199: return neg(mul(pow(a, 2), sum([pow(a, 4), neg(pow(b, 4)), neg(pow(c, 4)), mul(b, pow(a, 3)), mul(c, pow(a, 3)), neg(mul(a, pow(b, 3))), neg(mul(a, pow(c, 3))), neg(mul(b, pow(c, 3))), neg(mul(c, pow(b, 3))), mul(mul(b, c), pow(a, 2)), neg(mul(mul(a, b), pow(c, 2))), neg(mul(mul(a, c), pow(b, 2)))])))
      case 200: return mul(a, pow(sum([a, neg(b), neg(c)]), 2))
      default: throw new Error('Unsupported triangle center.')
    }
  })
}

export function projectiveTriangleCenter(vertices: Triangle, index: number, root: CenterRoot = value => sqrt(value)): ComplexPoint {
  if (!Number.isInteger(index)||index<1||index>200) throw new Error(`Triangle center X(${index}) is not supported.`)
  const points=vertices.map(affine), origin=points[0]
  const scale=Math.max(...points.flatMap(p => [abs(sub(p[0],origin[0])),abs(sub(p[1],origin[1]))]))
  if (!scale) throw new Error('Triangle center is indeterminate.')
  const local=points.map(p => homogeneous(div(sub(p[0],origin[0]),scale),div(sub(p[1],origin[1]),scale))) as unknown as Triangle
  const result=localCenter(local,index,root)
  return homogeneous(add(mul(scale,result[0]),mul(origin[0],result[2])),add(mul(scale,result[1]),mul(origin[1],result[2])),result[2])
}

export function projectiveExcenter(vertices: Triangle, root: CenterRoot = value => sqrt(value)): ComplexPoint {
  const lengths=vertices.map((_,i) => root(distanceSquared(vertices[(i+1)%3],vertices[(i+2)%3]),`side${i}`))
  return barycentric(vertices,[neg(lengths[0]),lengths[1],lengths[2]])
}

export function projectiveBrocardPoint(vertices: Triangle, index: 1|2): ComplexPoint {
  const [a,b,c]=vertices.map((_,i) => distanceSquared(vertices[(i+1)%3],vertices[(i+2)%3]))
  return barycentric(vertices,index===1?[mul(a,c),mul(a,b),mul(b,c)]:[mul(a,b),mul(b,c),mul(a,c)])
}
