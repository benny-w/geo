/* Tangent directions and inequality step bounds for exploring feasible families. */
import type { ConditionResidual } from './types'

export interface ConfigurationTangent {
  normals: number[][]
  inequalities: { value: number; gradient: number[] }[]
}
const dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, v, i) => sum + v * b[i], 0)

function project(direction: readonly number[], normals: readonly number[][]): number[] {
  const result = [...direction]
  for (const normal of normals) {
    const along = dot(result, normal)
    for (let j = 0; j < result.length; j++) result[j] -= along * normal[j]
  }
  return result
}

export function configurationTangent(residuals: readonly ConditionResidual[], columns: readonly number[][]): ConfigurationTangent | undefined {
  const normals: number[][] = [], inequalities: ConfigurationTangent['inequalities'] = []
  for (let i = 0; i < residuals.length; i++) {
    const gradient = columns.map(column => column[i])
    if (!gradient.every(Number.isFinite)) continue
    if (residuals[i].relation === 'lessEqual') { inequalities.push({ value: residuals[i].value, gradient }); continue }
    const length = Math.hypot(...gradient)
    if (length < 1e-12) continue
    // Reorthogonalization keeps redundant constraints from consuming free directions.
    const normal = project(project(gradient.map(v => v / length), normals), normals)
    const remaining = Math.hypot(...normal)
    if (remaining > 1e-6) normals.push(normal.map(v => v / remaining))
  }
  return normals.length < columns.length ? { normals, inequalities } : undefined
}

export function continuationStep(frame: ConfigurationTangent, desired: readonly number[], radius: number): number[] | undefined {
  let direction = project(desired, frame.normals)
  // Reflect outward directions into active half-spaces, retaining the equality tangent.
  for (let pass = 0; pass < 4; pass++) {
    for (const { value, gradient } of frame.inequalities) {
      if (value < -1e-9) continue
      const normal = project(gradient, frame.normals), squared = dot(normal, normal)
      const outward = dot(direction, normal)
      if (outward > 0 && squared > 1e-24) direction = direction.map((v, i) => v - 2 * outward * normal[i] / squared)
    }
  }
  const length = Math.hypot(...direction)
  if (length < 1e-8) return undefined
  direction = direction.map(v => v / length)
  let step = radius
  for (const { value, gradient } of frame.inequalities) {
    const derivative = dot(direction, gradient)
    if (derivative > 1e-12) step = Math.min(step, 0.8 * Math.max(0, -value) / derivative)
  }
  return step > 1e-8 ? direction.map(v => v * step) : undefined
}
