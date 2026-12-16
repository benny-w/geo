/* Interruptible finite differences for the next coupled restriction correction.
 * Yield before each condition trial; retain only a small numeric matrix.
 */
import { conditionsHold } from './conditions'
import { configurationTangent } from './configuration-continuation'
import type { ConditionResidual } from './types'
import { jointDimensionLimit, jointResidualLimit, type ProjectionBounds } from './joint-projection'
import { projectionValue } from './projection-metric'

export interface JointDerivatives {
  references: number[]
  columns: number[][]
  isolated?: true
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
  const smooth = base.map(row => row.relation === 'equal' && !row.validationOnly && !row.discrete)
  const middle = normalized(base)!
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
    const column = before && after ? after.map((v, i) => (v - before[i]) / (right - left)) :
      after && right ? after.map((v, i) => (v - middle[i]) / right) :
        before && left ? before.map((v, i) => (middle[i] - v) / -left) : undefined
    if (!column?.every(Number.isFinite)) return
    columns.push(column)
    for (let i = 0; i < smooth.length; i++) {
      if (!smooth[i]) continue
      if (!before || !after || !left || !right) { smooth[i] = false; continue }
      const forward = (after[i] - middle[i]) / right, backward = (middle[i] - before[i]) / -left
      smooth[i] = Math.abs(forward - backward) <= 1e-8 + 0.01 * Math.max(Math.abs(forward), Math.abs(backward))
    }
  }
  // A full rank set of smooth equalities leaves no local tangent direction.
  // Close agreement on both sides prevents cusps and invalid probes from
  // contributing rank when deciding whether a drag needs more local retries.
  const equalities = smooth.map((valid, i) => valid && Math.hypot(...columns.map(column => column[i])) > 1e-8)
  if (equalities.filter(Boolean).length >= dimensions &&
    !configurationTangent(base.filter((_, i) => equalities[i]), columns.map(column => column.filter((_, i) => equalities[i])))) {
    return { references, columns, isolated: true }
  }
  return { references, columns }
}
