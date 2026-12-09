/* Shared damped least-squares steps and pivoted elimination for numerical searches. */
export function dampedLeastSquaresStep(columns: readonly number[][], residuals: readonly number[], damping: number,
  magnitude = 1): number[] | undefined {
  if (!columns.length || !residuals.length || !(magnitude > 0) || !Number.isFinite(magnitude) ||
    columns.some(column => column.length !== residuals.length)) return undefined
  const dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, value, i) => sum + value * b[i], 0)
  // Both forms yield the same step. Work in residual space when it is smaller
  // than the number of movable coordinates, including underdetermined figures.
  const dual = residuals.length < columns.length
  const vectors = dual ? residuals.map((_, i) => columns.map(column => column[i])) : columns
  const matrix = vectors.map((a, i) => vectors.map((b, j) => dot(a, b) / magnitude + (i === j ? damping : 0)))
  const rhs = dual ? residuals.map(value => -value / magnitude) : columns.map(column => -dot(column, residuals) / magnitude)
  const solved = solveDampedSystem(matrix, rhs)
  return dual ? solved && columns.map(column => dot(column, solved)) : solved
}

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
