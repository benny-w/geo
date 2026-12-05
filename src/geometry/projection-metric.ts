/* Balance numerical corrections by each equation's local sensitivity. Boolean
 * filters still govern acceptance, but cannot create artificial derivative walls.
 */
import type { ConditionResidual } from './types'

export const projectionValue = (row: ConditionResidual): number =>
  row.validationOnly || row.discrete && row.satisfied === undefined ? 0 : row.value

export const projectionResidual = (row: ConditionResidual): number =>
  row.relation === 'equal' ? projectionValue(row) : Math.max(0, projectionValue(row))

export function projectionWeights(columns: readonly number[][]): number[] {
  if (!columns.length) return []
  const lengths = columns[0].map((_, i) => Math.hypot(...columns.map(column => column[i])))
  const floor = Math.max(1e-12, 1e-8 * Math.max(...lengths))
  return lengths.map(length => length > floor ? 1 / length : 1)
}

// Compare the loss difference directly: an unsatisfiable constant row must not
// hide progress in the other equations through cancellation of large totals.
export function projectionImproves(before: readonly number[], after: readonly number[], weights: readonly number[]): boolean {
  return before.reduce((sum, value, i) => sum + (value - after[i]) * weights[i] *
    ((value + after[i]) * weights[i]), 0) > 0
}
