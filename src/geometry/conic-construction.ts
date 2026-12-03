/* Constructs the unique conic through five points using a normalized nullspace solve. */
import { parameterizeEquation } from './parameterization'
import type { Curve, Point } from './types'

// Complete pivoting leaves one free coefficient without assuming f (or any other
// particular coefficient) is nonzero. Rank below five means the conic is ambiguous.
function nullVector(matrix: number[][]): number[] | undefined {
  const columns = [0, 1, 2, 3, 4, 5]
  for (let pivot = 0; pivot < 5; pivot++) {
    let row = pivot, column = pivot
    for (let i = pivot; i < 5; i++) for (let j = pivot; j < 6; j++) {
      if (Math.abs(matrix[i][j]) > Math.abs(matrix[row][column])) { row = i; column = j }
    }
    if (Math.abs(matrix[row][column]) <= 128 * Number.EPSILON) return undefined
    ;[matrix[pivot], matrix[row]] = [matrix[row], matrix[pivot]]
    for (const values of matrix) [values[pivot], values[column]] = [values[column], values[pivot]]
    ;[columns[pivot], columns[column]] = [columns[column], columns[pivot]]
    const divisor = matrix[pivot][pivot]
    for (let j = pivot; j < 6; j++) matrix[pivot][j] /= divisor
    for (let i = pivot + 1; i < 5; i++) {
      const factor = matrix[i][pivot]
      for (let j = pivot; j < 6; j++) matrix[i][j] -= factor * matrix[pivot][j]
    }
  }
  const solution = [0, 0, 0, 0, 0, 1]
  for (let i = 4; i >= 0; i--) {
    for (let j = i + 1; j < 6; j++) solution[i] -= matrix[i][j] * solution[j]
  }
  const coefficients = Array<number>(6)
  for (let i = 0; i < 6; i++) coefficients[columns[i]] = solution[i]
  return coefficients
}

export function conicThroughPoints(points: readonly Point[]): Curve | undefined {
  if (points.length !== 5) return undefined
  const xs = points.map(point => point.x), ys = points.map(point => point.y)
  const ox = Math.min(...xs) / 2 + Math.max(...xs) / 2
  const oy = Math.min(...ys) / 2 + Math.max(...ys) / 2
  const scale = Math.max(...points.flatMap(point => [Math.abs(point.x - ox), Math.abs(point.y - oy)]))
  if (!scale || !Number.isFinite(scale)) return undefined
  const matrix = points.map(point => {
    const x = (point.x - ox) / scale, y = (point.y - oy) / scale
    return [x * x, x * y, y * y, x, y, 1]
  })
  const coefficients = nullVector(matrix)
  if (!coefficients) return undefined
  const [a, b, c, d, e, f] = coefficients
  // Substitute local coordinates ((x-ox)/scale, (y-oy)/scale),
  // multiplying by scale² to avoid division by very small coordinate scales.
  const world = {
    a, b, c,
    d: d * scale - 2 * a * ox - b * oy,
    e: e * scale - b * ox - 2 * c * oy,
    f: (a * ox + b * oy - d * scale) * ox + (c * oy - e * scale) * oy + f * scale * scale,
  }
  const magnitude = Math.max(...Object.values(world).map(Math.abs))
  const equation = { kind: 'conic' as const, conic: {
    a: world.a / magnitude, b: world.b / magnitude, c: world.c / magnitude,
    d: world.d / magnitude, e: world.e / magnitude, f: world.f / magnitude,
  } }
  return { equation, parameterization: parameterizeEquation(equation) }
}
