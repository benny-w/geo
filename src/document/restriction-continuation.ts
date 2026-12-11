/* Chooses local pointer steps from the gesture's restriction dependencies.
 * Feasibility belongs to the actual conditions, without hidden clearance limits.
 */
import type { Point } from '../geometry/types'
import type { ProgramResult } from '../language/types'
import { lift, projectiveDistance } from '../geometry/projective'

const distance = (a: Point, b: Point) => a.cp||b.cp?projectiveDistance(lift(a),lift(b)):Math.hypot(a.x - b.x, a.y - b.y)

export function restrictionContinuation(initial: ProgramResult, row: number, restrictionRows: readonly number[]) {
  const dependencies = restrictionRows.map(row => {
    const rows = new Set<number>(), pending = [row]
    while (pending.length) {
      const next = pending.pop()!
      if (rows.has(next)) continue
      rows.add(next)
      pending.push(...(initial.dependencyGraph.dependencies.get(next) ?? []))
    }
    return rows
  })
  // Include one-way dependent restrictions as well as simultaneous systems.
  // A single point snapping to a region vertex is a legitimate coincidence.
  const controlled = new Set([row]), relevant = new Set<number>()
  let changed = true
  while (changed) {
    changed = false
    for (const rows of dependencies) {
      if (![...controlled].some(row => rows.has(row))) continue
      for (const row of rows) {
        relevant.add(row)
        if (initial.restrictedPoints.has(row) && !controlled.has(row)) { controlled.add(row); changed = true }
      }
    }
  }
  const inputs = [...new Set(initial.editablePoints.values())].filter(row => relevant.has(row)).flatMap(row => {
    const value = initial.lineValues.get(row)
    return value?.kind === 'point' ? [{ row, point: value.point }] : []
  })
  const scale = Math.max(0, ...inputs.flatMap((a, i) => inputs.slice(i + 1).map(b => distance(a.point, b.point)))) || 1
  const pairs = inputs.flatMap((a, i) => inputs.slice(i + 1).flatMap(b => {
    const separation = distance(a.point, b.point)
    return separation > 1e-7 * scale ? [{ a: a.row, b: b.row, near: Math.min(1e-4 * scale, separation / 100) }] : []
  }))
  return {
    coupled: controlled.size > 1,
    needsRecovery(result: ProgramResult): boolean {
      // Small separations invite a different starting state; they never reject
      // a valid position or impose a minimum distance on the construction.
      return pairs.some(({ a, b, near }) => {
        const first = result.lineValues.get(a), second = result.lineValues.get(b)
        return first?.kind === 'point' && second?.kind === 'point' && distance(first.point, second.point) < near
      })
    },
    step(result: ProgramResult, row: number): number {
      const value = result.lineValues.get(row)
      if (value?.kind !== 'point') return scale / 8
      const neighbors = inputs.filter(input => input.row !== row).flatMap(input => {
        const other = result.lineValues.get(input.row)
        const separation = other?.kind === 'point' ? distance(value.point, other.point) : 0
        return separation > 1e-7 * scale ? [separation] : []
      })
      return Math.min(scale / 8, ...neighbors.map(separation => separation / 2))
    },
  }
}
