/*
 * Finds real roots of small polynomials with coefficients in ascending order.
 * realRoots() isolates roots between derivative roots, retaining repeated roots;
 * evaluate() uses Horner's rule; nearZero() bounds floating-point evaluation error.
 */
const epsilon = 128 * Number.EPSILON

function evaluate(coefficients: readonly number[], x: number): number {
  return coefficients.reduceRight((value, coefficient) => value * x + coefficient, 0)
}

function nearZero(coefficients: readonly number[], x: number): boolean {
  const magnitude = coefficients.reduceRight((value, coefficient) => value * Math.abs(x) + Math.abs(coefficient), 0)
  return Math.abs(evaluate(coefficients, x)) <= epsilon * magnitude
}

export function realRoots(coefficients: readonly number[]): number[] {
  const scale = Math.max(...coefficients.map(Math.abs))
  if (!scale) return []
  const p = coefficients.map(value => value / scale)
  while (p.length > 1 && p.at(-1) === 0) p.pop()
  const degree = p.length - 1
  if (degree === 0) return []
  if (degree === 1) return [-p[0] / p[1]]
  if (degree === 2) {
    const [c, b, a] = p
    const discriminant = b * b - 4 * a * c
    const error = epsilon * (b * b + Math.abs(4 * a * c))
    if (discriminant < -error) return []
    if (Math.abs(discriminant) <= error) return [-b / (2 * a)]
    // Avoid cancellation in one root, then recover the other from their product.
    const q = -(b + (b < 0 ? -1 : 1) * Math.sqrt(discriminant)) / 2
    return [q / a, c / q].filter(Number.isFinite).sort((x, y) => x - y)
  }
  const critical = realRoots(p.slice(1).map((value, index) => value * (index + 1)))
  const bound = 1 + Math.max(...p.slice(0, -1).map(value => Math.abs(value / p[degree])))
  const divisions = [-bound, ...critical.filter(x => x > -bound && x < bound), bound]
  const roots = critical.filter(x => nearZero(p, x))
  for (let i = 1; i < divisions.length; i++) {
    let left = divisions[i - 1]
    let right = divisions[i]
    if (nearZero(p, left) || nearZero(p, right)) continue
    let leftValue = evaluate(p, left)
    if (Math.sign(leftValue) === Math.sign(evaluate(p, right))) continue
    for (let step = 0; step < 1100; step++) {
      const middle = left / 2 + right / 2
      if (middle === left || middle === right) break
      const value = evaluate(p, middle)
      if (value === 0) { left = right = middle; break }
      if (Math.sign(value) === Math.sign(leftValue)) { left = middle; leftValue = value }
      else right = middle
    }
    roots.push(left / 2 + right / 2)
  }
  return roots.filter(Number.isFinite).sort((a, b) => a - b)
}
