/* Interruptible finite differences for the next coupled restriction correction.
 * Yield before each condition trial; retain only a small numeric matrix.
 */
import { conditionsHold } from './conditions'
import type { ConditionResidual } from './types'
import { jointDimensionLimit, jointResidualLimit, type ProjectionBounds } from './joint-projection'
import { projectionValue } from './projection-metric'

export interface JointDerivatives {
  references: number[]
  columns: number[][]
}

export function* prepareJointDerivatives(dimensions: number,
  test: (x: readonly number[]) => readonly ConditionResidual[] | undefined,
  bounds: readonly ProjectionBounds[]): Generator<void, JointDerivatives | undefined> {
  if (!dimensions || dimensions > jointDimensionLimit) return
  const zero = Array<number>(dimensions).fill(0)
  yield
  const base = test(zero)
  if (!base || base.length > jointResidualLimit || !conditionsHold(base)) return
  const references = base.map(r => r.normalization || 1)
  const normalized = (rows: readonly ConditionResidual[] | undefined): number[] | undefined => {
    if (!rows || rows.length !== base.length) return
    const values = rows.map((r, i) => projectionValue(r) * (r.normalization || 1) / references[i])
    return values.every(Number.isFinite) ? values : undefined
  }
  const columns: number[][] = []
  for (let j = 0; j < dimensions; j++) {
    const domain = bounds[j]
    const left = Math.max(domain?.min ?? -Infinity, -1e-6)
    const right = Math.min(domain?.max ?? Infinity, 1e-6)
    if (left >= right) return
    const x = [...zero]; x[j] = left
    yield
    const before = normalized(test(x))
    x[j] = right
    yield
    const after = normalized(test(x))
    const middle = normalized(base)!
    const column = before && after ? after.map((v, i) => (v - before[i]) / (right - left)) :
      after && right ? after.map((v, i) => (v - middle[i]) / right) :
        before && left ? before.map((v, i) => (middle[i] - v) / -left) : undefined
    if (!column?.every(Number.isFinite)) return
    columns.push(column)
  }
  return { references, columns }
}
