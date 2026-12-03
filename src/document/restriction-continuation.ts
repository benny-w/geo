/* Keeps coupled restricted gestures away from newly collapsed inputs and circles.
 * Baselines belong to the gesture, so repeated pointer events cannot shrink the
 * clearance. Already coincident inputs and zero circles remain permissible.
 */
import { getDependentRows } from '../language/dependencies'
import type { Point } from '../geometry/types'
import type { ProgramResult } from '../language/types'

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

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
  const affected = getDependentRows(initial.dependencyGraph, controlled)
  const inputs = [...new Set(initial.editablePoints.values())].filter(row => relevant.has(row)).flatMap(row => {
    const value = initial.lineValues.get(row)
    return value?.kind === 'point' ? [{ row, point: value.point }] : []
  })
  const scale = Math.max(0, ...inputs.flatMap((a, i) => inputs.slice(i + 1).map(b => distance(a.point, b.point)))) || 1
  const clearance = 1e-5 * scale
  const pairs = controlled.size < 2 ? [] : inputs.flatMap((a, i) => inputs.slice(i + 1).flatMap(b => {
    const separation = distance(a.point, b.point)
    return separation > 1e-7 * scale ? [{ a: a.row, b: b.row, min: Math.min(clearance, separation) }] : []
  }))
  const circles = controlled.size < 2 ? [] : [...initial.lineValues].filter(([row]) => affected.has(row)).flatMap(([row, value]) => {
    const frame = value.kind === 'curve' ? value.parameterization : undefined
    return frame?.kind === 'conic' && frame.eccentricity === 0 && frame.l > 1e-7 * scale
      ? [{ row, min: Math.min(clearance, frame.l) }] : []
  })
  return {
    coupled: controlled.size > 1,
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
    accepts(result: ProgramResult): boolean {
      for (const { a, b, min } of pairs) {
        const first = result.lineValues.get(a), second = result.lineValues.get(b)
        if (first?.kind !== 'point' || second?.kind !== 'point' || distance(first.point, second.point) < min - 1e-10 * scale) return false
      }
      for (const { row, min } of circles) {
        const value = result.lineValues.get(row), frame = value?.kind === 'curve' ? value.parameterization : undefined
        if (!frame || frame.kind === 'empty' || frame.kind === 'conic' && frame.eccentricity === 0 && frame.l < min - 1e-10 * scale) return false
      }
      return true
    },
  }
}
