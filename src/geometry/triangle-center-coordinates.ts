/* ETC homogeneous coordinates for centers without a simpler shared construction.
 * Input vertices are already translated and scaled by triangleFrame.
 * Reference: https://faculty.evansville.edu/ck6/encyclopedia/ETC.html
 */
import type { Point, Triangle } from './types'
import { catalogCenterWeights } from './triangle-center-catalog'

const epsilon = 128 * Number.EPSILON

function barycentricPoint(vertices: Triangle, weights: number[]): Point | undefined {
  const scale = Math.max(...weights.map(Math.abs))
  if (!scale || !Number.isFinite(scale)) return undefined
  const normalized = weights.map(weight => weight / scale)
  const total = normalized.reduce((sum, weight) => sum + weight, 0)
  // Zero homogeneous coordinates are indeterminate; a zero sum is at infinity.
  if (Math.abs(total) <= epsilon * normalized.reduce((sum, weight) => sum + Math.abs(weight), 0)) return undefined
  return {
    x: vertices.reduce((sum, point, i) => sum + normalized[i] * point.x, 0) / total,
    y: vertices.reduce((sum, point, i) => sum + normalized[i] * point.y, 0) / total,
  }
}

export function coordinateTriangleCenter(vertices: Triangle, index: number): Point | undefined {
  if (index >= 26 && index !== 39) {
    const weights = catalogCenterWeights(vertices, index)
    return weights ? barycentricPoint(vertices, weights) : undefined
  }
  const sides = vertices.map((_, i) => {
    const b = vertices[(i + 1) % 3], c = vertices[(i + 2) % 3]
    return Math.hypot(b.x - c.x, b.y - c.y)
  })
  const squared = sides.map(side => side * side)
  const cosNumerators = squared.map((a, i) => squared[(i + 1) % 3] + squared[(i + 2) % 3] - a)
  const [a, b, c] = vertices
  const twiceArea = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x))
  // These formulas vanish in an equilateral triangle. Roundoff must not pick
  // an arbitrary point from the all-zero homogeneous triple.
  if ([11, 16, 23].includes(index) &&
    Math.max(...sides) - Math.min(...sides) <= epsilon * Math.max(...sides)) return undefined

  const napoleonDenominators = cosNumerators.map(value => {
    const areaTerm = 2 * Math.sqrt(3) * twiceArea
    const denominator = areaTerm + (index === 17 ? value : -value)
    return Math.abs(denominator) <= epsilon * (areaTerm + Math.abs(value)) ? 0 : denominator
  })
  const weights = sides.map((a, i) => {
    const j = (i + 1) % 3, k = (i + 2) % 3
    const b = sides[j], c = sides[k], a2 = squared[i], b2 = squared[j], c2 = squared[k]
    const da = cosNumerators[i], db = cosNumerators[j], dc = cosNumerators[k]
    switch (index) {
      case 11: return (b + c - a) * (b - c) ** 2
      // Clear side-gap denominators, which can round to zero in thin triangles.
      case 12: return (b + c) ** 2 * (c + a - b) * (a + b - c)
      case 15: return a2 * (2 * twiceArea + Math.sqrt(3) * da)
      case 16: return a2 * (2 * twiceArea - Math.sqrt(3) * da)
      // Multiply reciprocal trilinears through by all three denominators;
      // this also handles a single zero denominator without dividing by zero.
      case 17:
      case 18: return napoleonDenominators[j] * napoleonDenominators[k]
      case 19: return a * db * dc
      case 21: return a * (b + c - a) / (b + c)
      case 22: return a2 * (b2 * b2 + c2 * c2 - a2 * a2)
      case 23: return a2 * (b2 * b2 + c2 * c2 - a2 * a2 - b2 * c2)
      case 24: return a2 * (da * da - 2 * b2 * c2) * db * dc
      case 25: return a2 * db * dc
      case 39: return a2 * (b2 + c2)
      default: return NaN
    }
  })
  return barycentricPoint(vertices, weights)
}
