/* Pivoted elimination for the small damped normal systems used by numerical searches. */
export function solveDampedSystem(matrix: readonly number[][], rhs: readonly number[]): number[] | undefined {
  const n = rhs.length
  const a = matrix.map((row, i) => [...row, rhs[i]])
  for (let i = 0; i < n; i++) {
    let pivot = i
    for (let j = i + 1; j < n; j++) if (Math.abs(a[j][i]) > Math.abs(a[pivot][i])) pivot = j
    if (Math.abs(a[pivot][i]) < 1e-20) return undefined
    ;[a[i], a[pivot]] = [a[pivot], a[i]]
    for (let j = i + 1; j < n; j++) {
      const ratio = a[j][i] / a[i][i]
      for (let k = i; k <= n; k++) a[j][k] -= ratio * a[i][k]
    }
  }
  const x = Array<number>(n).fill(0)
  for (let i = n - 1; i >= 0; i--) {
    x[i] = (a[i][n] - x.slice(i + 1).reduce((sum, value, j) => sum + value * a[i][j + i + 1], 0)) / a[i][i]
  }
  return x.every(Number.isFinite) ? x : undefined
}
